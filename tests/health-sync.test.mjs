import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Firestore } from "@google-cloud/firestore";
import { randomUUID } from "node:crypto";
import { readDay } from "../src/lib/health-history.ts";

const local = /^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "");
test("manual week, single writer, retry and partial failure", {skip:!local},async t=>{
  const hooks = registerHooks({resolve(name,context,next){
    return next(["./dates","./health-coverage","./health-history"].includes(name) ? name+".ts" : name,context);
  }});
  const {syncWeek,lastReport,syncTelegram} = await import("../src/lib/health-sync.ts");
  hooks.deregister();
  const db = new Firestore({projectId:"demo-sync-"+randomUUID().slice(0,8)});
  t.after(()=>db.terminate());
  const now = new Date("2026-12-18T01:25:00Z");
  const date = {year:2026,month:12,day:17};
  let broken=false;
  const request = async url=>{
    const id=url.pathname.split("/").at(-2);
    if(id==="steps")return Response.json({rollupDataPoints:[{civilStartTime:{date},steps:{countSum:"1200"}}]});
    if(id==="weight")return Response.json({dataPoints:[{name:"test",weight:{sampleTime:{civilTime:{date}},grams:80000}}]});
    if(id==="sleep"){
      if(!url.searchParams.has("pageToken"))return Response.json({nextPageToken:"next"});
      if(broken)return new Response(null,{status:500});
      return Response.json({dataPoints:[{name:"session",sleep:{interval:{civilEndTime:{date}},summary:{minutesAsleep:"420"}}}]});
    }
    return Response.json({});
  };
  const run=()=>syncWeek(db,async()=>"test",now,request);
  const refresh=()=>syncTelegram(db,async()=>"test",now,request);
  const report=await syncWeek(db,async()=>{
    await assert.rejects(refresh(),/busy/);
    await assert.rejects(run(),/busy/);
    return "test";
  },now,request);
  assert.equal(report.start,"2026-12-11");
  assert.equal(report.updated,3);
  assert.equal(report.missing.length,22);
  assert.equal((await run()).unchanged,3);
  const last=(await lastReport(db)).lastSuccess;
  broken=true;
  const partial=await run();
  assert.deepEqual(partial.failed,["Sueño"]);
  assert.equal(partial.lastSuccess,last);
  assert.match(await refresh(),/incompleta.*[\s\S]*Sueño/);
  await assert.rejects(refresh(),/recent/);
  await db.doc("health_sync/manual").update({telegramStarted:Date.now()-61000});
  broken=false;
  assert.match(await syncTelegram(db,async()=>{
    await assert.rejects(run(),/busy/);
    return "test";
  },now,request),/sincronizado.*\n0 registros actualizados · 3 sin cambios/);
  await assert.rejects(refresh(),/recent/);
  assert.equal((await readDay(db,"sleep","2026-12-17"))[0].value.summary.minutesAsleep,"420");
});

test("history resumes across dates, keeps pulse samples and zeroes, retries only failed tasks", {skip:!local},async t=>{
  const hooks=registerHooks({resolve(name,context,next){
    return next(["./dates","./health-coverage","./health-history"].includes(name)?name+".ts":name,context);
  }});
  const {syncHistory,syncStatus,coverage}=await import("../src/lib/health-sync.ts");
  hooks.deregister();
  const db=new Firestore({projectId:"demo-back-"+randomUUID().slice(0,8)});
  t.after(()=>db.terminate());
  let now=new Date("2026-12-18T01:30:00Z");
  let throttle=true, broken=true;
  const queries=[];
  const pulseDays=[];
  const request=async(url,init)=>{
    const id=url.pathname.split("/").at(-2);
    queries.push(id);
    if(id==="distance" && throttle) return new Response(null,{status:429});
    if(id==="weight" && broken){broken=false;return new Response(null,{status:500});}
    if(id==="steps"){
      const start=JSON.parse(init.body).range.start;
      if(start.date.month===12&&start.date.day===11)return Response.json({rollupDataPoints:[
        {civilStartTime:start,steps:{countSum:"0"}},{civilStartTime:{date:{...start.date,day:12}}}
      ]});
    }
    if(id==="heart-rate"){
      const day=url.searchParams.get("filter").split('"')[1];
      const next=url.searchParams.has("pageToken");
      if(!next)pulseDays.push(day);
      if(day==="2026-12-17")return Response.json({
        dataPoints:[{heartRate:{sampleTime:{physicalTime:day+"T12:00:0"+(next?"1":"0")+"Z"},beatsPerMinute:next?"70":"72"}}],
        nextPageToken:next?undefined:"second"
      });
    }
    return Response.json({});
  };
  const run=()=>syncHistory(db,async()=>"token",now,request);
  let status=await run();
  assert.ok(status.quota);
  assert.equal(status.done,2);
  throttle=false;
  now=new Date("2026-12-19T12:00:00Z");
  for(let n=0;n<35 && status.pending;n++)status=await run();
  assert.equal(status.pending,0);
  assert.equal(status.start,"2026-06-17");
  assert.deepEqual(status.failed,["Peso"]);
  assert.equal(status.completed,null);
  assert.equal(pulseDays.length,184);
  assert.equal(new Set(pulseDays).size,184);
  assert.equal(pulseDays.at(-1),"2026-06-17");
  queries.length=0;
  status=await run();
  assert.deepEqual(queries,["weight"]);
  assert.equal(status.total,status.done);
  assert.ok((await syncStatus(db)).progress.completed);
  await run();
  assert.equal(queries.length,1);
  const rows=await coverage(db);
  assert.equal(rows.length,25);
  assert.equal(rows.find(r=>r.id==="steps").days,1);
  assert.equal(rows.find(r=>r.id==="steps").first,"2026-12-11");
  assert.equal(rows.find(r=>r.id==="heart-rate").last,"2026-12-17");
  assert.equal((await readDay(db,"heart-rate","2026-12-17")).length,2);
});

test("legacy retry isolates one bad date and respects the observation offset", {skip:!local},async t=>{
  const hooks=registerHooks({resolve(name,context,next){
    return next(["./dates","./health-coverage","./health-history"].includes(name)?name+".ts":name,context);
  }});
  const {syncHistory}=await import("../src/lib/health-sync.ts");
  hooks.deregister();
  const db=new Firestore({projectId:"demo-fix-"+randomUUID().slice(0,8)});
  t.after(()=>db.terminate());
  const now=new Date("2026-12-18T01:30:00Z");
  const id="respiratory-rate-sleep-summary";
  const window={start:"2026-12-11",through:"2026-12-17"};
  await db.collection("health_sync").doc("manual").set({plan:{window,utcThrough:window.through,
    remaining:[],total:832,updated:3872,unchanged:0,completed:null,skipped:[{id,...window}]}});
  const calls=[];
  const run=()=>syncHistory(db,async()=>"token",now,async url=>{
    const date=url.searchParams.get("filter").split('"')[1];
    calls.push(date);
    if(date==="2026-12-14" && calls.length<8)return new Response("private",{status:503});
    return Response.json({dataPoints:[{respiratoryRateSleepSummary:{
      sampleTime:{physicalTime:date+"T01:00:00Z",utcOffset:"3600s"}}}]});
  });
  const partial=await run();
  assert.equal(partial.done,831);
  assert.equal(partial.updated,3878);
  assert.deepEqual(partial.issues[0].dates,["2026-12-14"]);
  assert.equal(partial.issues[0].reason,"Google HTTP 503");
  const final=await run();
  assert.equal(final.done,832);
  assert.equal(calls.length,8);
  assert.equal(calls.at(-1),"2026-12-14");
  assert.ok(final.completed);
});

test("same provider IDs preserve distinct values, collapse duplicates and clip neighboring HRV days", {skip:!local},async t=>{
  const hooks=registerHooks({resolve(name,context,next){
    return next(["./dates","./health-coverage","./health-history"].includes(name)?name+".ts":name,context);
  }});
  const {syncHistory}=await import("../src/lib/health-sync.ts");
  hooks.deregister();
  const db=new Firestore({projectId:"demo-variant-"+randomUUID().slice(0,8)});
  t.after(()=>db.terminate());
  const id="daily-heart-rate-variability";
  const date="2026-07-19";
  const window={start:date,through:date};
  const reset=()=>db.collection("health_sync").doc("manual").set({plan:{window,utcThrough:date,
    remaining:[],total:832,updated:3936,unchanged:0,completed:null,skipped:[{id,...window,retry:[date]}]}});
  const rows=[{day:18,v:44},{day:19,v:33},{day:19,v:35},{v:33,day:19},{day:20,v:50}];
  const run=()=>syncHistory(db,async()=>"token",new Date("2026-12-17T17:00Z"),async url=>{
    assert.match(url.searchParams.get("filter"),/2026-07-17.*2026-07-22/);
    return Response.json({dataPoints:rows.map(r=>({name:"same",dailyHeartRateVariability:{
      date:{year:2026,month:7,day:r.day},v:r.v}}))});
  });
  await reset();
  assert.equal((await run()).done,832);
  const data=await readDay(db,id,date);
  assert.deepEqual(data.map(p=>p.value.v).sort(),[33,35]);
  assert.equal(await readDay(db,id,"2026-07-18"),null);
  rows.reverse();
  await reset();
  assert.equal((await run()).unchanged,1);
});
