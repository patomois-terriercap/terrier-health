import test from "node:test";
import assert from "node:assert/strict";
import {score,preferences as p,workout} from "../src/lib/coach.ts";
import {registerHooks} from "node:module";
const hooks=registerHooks({resolve(n,c,next){return next(["./dates","./health-history","./chazz-health"].includes(n)?n+".ts":n,c);}});
const {project}=await import("../src/lib/tracker.ts");
hooks.deregister();
test("missing vs zero and coverage",()=>{
 assert.equal(score([{}],p).total,null);
 assert.equal(score([{steps:0}],p).total,0);
 assert.equal(score([{sleep:450}],p).coverage,25);
 assert.equal(score([{sleep:450}],p).total,100);
 const a=Array(6).fill({sleep:450,pulse:65,hrv:25,steps:8000,food:5,mood:5,water:2000});
 assert.equal(score(a,p).total,97);
});
test("rotation and duration",()=>{
 const a=workout("07:00",60);assert.equal(a.list.length,6);
 const b=workout("08:00",30,a);assert.equal(b.list.length,3);assert(!a.list.includes(b.list[0]));
});
test("split sleep and exercise units",()=>{
 const d={},s=[];
 const block=(start,end,m)=>({interval:{startTime:"2026-12-17T"+start+"Z",endTime:"2026-12-17T"+end+"Z"},summary:{minutesAsleep:m}});
 project(d,"sleep",[block("03:00","07:00",231),block("09:00","11:00",117)],s);
 assert.equal(d.sleep,348);
 project(d,"exercise",[{...block("12:00","13:00",0),activeDuration:"3000s",metricsSummary:{distanceMillimeters:1200000,caloriesKcal:200}}],s);
 assert.equal(s[0].km,1.2);assert.equal(s[0].mins,50);
});
