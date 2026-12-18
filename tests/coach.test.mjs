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
import {expandPlan,priorSet,bodyweight,setCount} from "../src/lib/coach.ts";
test("extend an existing workout without losing sets",()=>{
 const plan=workout("09:00",40),name="Remo sentado";
 plan.sets[name+"-0"]={kg:30,reps:8};
 assert.equal(setCount(plan,name),3);
 assert(expandPlan(plan,"addSet",name));
 assert.equal(setCount(plan,name),4);
 assert(expandPlan(plan,"addExercise","Curl de bíceps"));
 assert(!expandPlan(plan,"addExercise","Curl de bíceps"));
 assert(!expandPlan(plan,"addExercise","unknown"));
 assert.equal(plan.sets[name+"-0"].kg,30);
 plan.status="done";
 assert(!expandPlan(plan,"addSet",name));
});
test("weight defaults follow actual sets, skipping empty days and missing loads",()=>{
 const plan=workout("09:00",40),name="Press de pecho";
 plan.sets[name+"-0"]={kg:30,reps:8};
 plan.sets[name+"-1"]={kg:32.5,reps:6};
 const history=[workout("09:00",40),plan];
 assert.deepEqual(priorSet(history,name,0),{kg:30,reps:8});
 assert.deepEqual(priorSet(history,name,3),{kg:32.5,reps:6});
 history[0].sets[name+"-0"]={reps:12};
 assert.deepEqual(priorSet(history,name,0),{kg:30,reps:12});
 assert(bodyweight("Sentadilla al banco"));
 assert(!bodyweight(name));
 plan.sets["Puente de glúteos-0"]={kg:0,reps:9};
 assert.deepEqual(priorSet(history,"Puente de glúteos",0),{kg:undefined,reps:9});
});
