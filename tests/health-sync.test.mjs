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
  const {syncWeek,lastReport} = await import("../src/lib/health-sync.ts");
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
  const report=await syncWeek(db,async()=>{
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
