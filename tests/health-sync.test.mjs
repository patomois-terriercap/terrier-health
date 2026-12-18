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
  assert.equal(report.missing.length,9);
  assert.equal((await run()).unchanged,3);
  const last=(await lastReport(db)).lastSuccess;
  broken=true;
  const partial=await run();
  assert.deepEqual(partial.failed,["Sueño"]);
  assert.equal(partial.lastSuccess,last);
  assert.equal((await readDay(db,"sleep","2026-12-17"))[0].value.summary.minutesAsleep,"420");
});
