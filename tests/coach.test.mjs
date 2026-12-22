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
 assert.deepEqual(score(a,p),score(a.map(day=>({...day,water:0})),p));
 assert.equal(score(a,p).coverage,100);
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
import {legPress,exerciseLabel} from "../src/lib/coach.ts";
test("Leg press is independent of leg extension and existing workout keys",()=>{
 const p=workout("09:00",40);
 p.sets["Remo sentado-0"]={kg:20,reps:10};
 assert(expandPlan(p,"addExercise",legPress));
 assert(!expandPlan(p,"addExercise",legPress));
 assert.equal(exerciseLabel(legPress),"LEG PRESS · Prensa de piernas");
 assert.equal(setCount(p,legPress),3);
 assert(!bodyweight(legPress));
 for(let i=0;i<3;i++)p.sets[legPress+"-"+i]={kg:60,reps:12};
 assert.deepEqual(priorSet([p],legPress,2),{kg:60,reps:12});
 assert.equal(priorSet([p],"Extensión de piernas",0).kg,undefined);
 assert.equal(priorSet([p],"Remo sentado",0).kg,20);
});
test("Technogym labels keep the original workout history keys",()=>{
 const p=workout("09:00",40);
 for(const [name,label] of [["Remo sentado","LOW ROW"],["Press de pecho","CHEST PRESS"],["Extensión de piernas","LEG EXTENSION"]]){
   if(!p.list.includes(name))assert(expandPlan(p,"addExercise",name));
   p.sets[name+"-0"]={kg:25,reps:10};
   assert.equal(exerciseLabel(name),label+" · "+name);
   assert(!expandPlan(p,"addExercise",name));
   assert.deepEqual(priorSet([p],name,0),{kg:25,reps:10});
 }
});
import {ropePushdown} from "../src/lib/coach.ts";
test("rope pushdown can be added to an active session without changing logged sets",()=>{
 const p=workout("09:00",40);
 p.sets["Remo sentado-0"]={kg:30,reps:10};
 assert(expandPlan(p,"addExercise",ropePushdown));
 assert(!expandPlan(p,"addExercise",ropePushdown));
 assert(!bodyweight(ropePushdown));
 assert.equal(exerciseLabel(ropePushdown),"TRICEPS ROPE PUSHDOWN · Extensión de tríceps en polea alta con cuerda");
 assert.deepEqual(p.sets,{"Remo sentado-0":{kg:30,reps:10}});
});
import {averageSpeed,validRun} from "../src/lib/coach.ts";
test("treadmill calculates km/h from elapsed minutes independently of incline",()=>{
 const run={id:"test",minutes:15,km:2.5,incline:0};
 assert.equal(averageSpeed(15,2.5),10);
 assert.equal(averageSpeed(7.5,1),8);
 assert(validRun(run));
 assert(validRun({...run,incline:4.5}));
 for(const change of [{minutes:0},{km:-1},{incline:Infinity},{km:"2"},{minutes:null}])assert(!validRun({...run,...change}));
 assert.equal(averageSpeed(0,1),null);
});
test("PULLDOWN keeps the existing exercise identity",()=>{
 assert.equal(exerciseLabel("Jalón al pecho"),"PULLDOWN · Jalón al pecho");
});
import {mealSummary,upsertMeal} from "../src/lib/coach.ts";
test("correct a Telegram meal once, link to completed workout and omit unreadable nutrients",()=>{
 const day={date:"2026-12-18",plan:{status:"done",sets:{a:{}}},meals:[{id:"tg-1",slot:"Desayuno"},{id:"other",nutrition:{protein:5,fat:0}}]};
 const meal={id:"tg-1",slot:"Postentrenamiento",nutrition:{protein:20,kcal:201}};
 const meals=upsertMeal(day,meal);
 assert.equal(meals.length,2);
 assert.equal(meals[1].workoutDate,day.date);
 const summary=mealSummary(meals,day.plan);
 assert.deepEqual(summary.totals,{kcal:201,protein:25,fat:0});
 assert.equal(summary.series,1);
 assert.equal(upsertMeal({date:day.date},{...meal,workoutDate:undefined})[0].workoutDate,undefined);
});
import {trainedToday,openWorkout} from "../src/lib/coach.ts";
test("voice workout persists exact plan and cannot overwrite existing work",()=>{
 const plan=openWorkout(undefined,"09:55",45);
 assert.deepEqual(plan.list,["Sentadilla con mancuerna al pecho","Jalón al pecho","Press inclinado con mancuernas","Puente de glúteos"]);
 assert.equal(plan.targets["Puente de glúteos"],"12–15");
 assert.equal(trainedToday({plan},false),false);
 plan.sets.test={reps:10};
 assert.equal(openWorkout(plan,"10:10",60),plan);
 plan.status="done";
 assert.equal(openWorkout(plan,"10:10",60),plan);
 assert(trainedToday({plan},false));
 assert(trainedToday({runs:[{}]},false));
 assert(trainedToday(undefined,true));
});
import {abductor,ezCurl} from "../src/lib/coach.ts";
test("weighted abductor and EZ curl keep separate histories in an active workout",()=>{
 const plan=openWorkout(undefined,"09:55",45);
 assert.equal(exerciseLabel(abductor),"ABDUCTOR · Abducción de cadera en máquina");
 assert(bodyweight("Abducción de cadera"));
 for(const [name,kg] of [[abductor,25],[ezCurl,15]]){
  assert(expandPlan(plan,"addExercise",name));
  assert(!expandPlan(plan,"addExercise",name));
  assert(!bodyweight(name));
  assert.equal(setCount(plan,name),3);
  plan.sets[name+"-0"]={kg,reps:12};
 }
 assert.equal(priorSet([plan],abductor,0).kg,25);
 assert.equal(priorSet([plan],ezCurl,0).kg,15);
 assert.equal(priorSet([plan],"Abducción de cadera",0).kg,undefined);
 assert.equal(priorSet([plan],"Curl de bíceps",0).kg,undefined);
});
import {removeExercise,savedSeries} from "../src/lib/coach.ts";
test("remove only the confirmed exercise and its saved sets from an open plan",()=>{
 const plan=workout("09:55",45);
 const [name,other]=plan.list;
 expandPlan(plan,"addSet",name);
 plan.sets[other+"-0"]={reps:12};
 const stale=savedSeries(plan,name);
 plan.sets[name+"-3"]={kg:15,reps:10};
 assert(!removeExercise(plan,name,stale));
 const old=savedSeries(plan,name);
 plan.sets[name+"-3"].kg=20;
 assert(!removeExercise(plan,name,old));
 const snapshot=savedSeries(plan,name);
 assert.equal(snapshot.length,1);
 assert(removeExercise(plan,name,snapshot));
 assert.deepEqual(plan.sets,{[other+"-0"]:{reps:12}});
 assert(!plan.list.includes(name));
 assert.equal(plan.targets[name],undefined);
 assert.equal(setCount(plan,name),3);
 assert(!removeExercise(plan,name,[]));
 assert(expandPlan(plan,"addExercise",name));
 assert(removeExercise(plan,name,[]));
 plan.status="done";
 assert(!removeExercise(plan,other,savedSeries(plan,other)));
});
import {coreExercises,plank} from "../src/lib/coach.ts";
test("four core movements use bodyweight and plank stores seconds independently",()=>{
 const plan=workout("09:00",45);
 assert.equal(coreExercises.length,4);
 for(const name of coreExercises){
   assert(bodyweight(name));
   assert(expandPlan(plan,"addExercise",name));
   assert.equal(setCount(plan,name),3);
 }
 plan.sets[plank+"-0"]={seconds:45};
 assert.deepEqual(priorSet([plan],plank,1),{kg:undefined,reps:undefined,seconds:45});
 const expected=savedSeries(plan,plank);
 plan.sets[plank+"-0"].seconds=60;
 assert(!removeExercise(plan,plank,expected));
 assert(removeExercise(plan,plank,savedSeries(plan,plank)));
});
import {shoulderSwirl} from "../src/lib/coach.ts";
test("Shoulder Swirl recalls medicine ball weight and repetitions",()=>{
 const plan=workout("09:00",45);
 assert(expandPlan(plan,"addExercise",shoulderSwirl));
 assert.equal(exerciseLabel(shoulderSwirl),"Shoulder Swirl");
 assert.equal(bodyweight(shoulderSwirl),false);
 plan.sets[shoulderSwirl+"-0"]={kg:4.5,reps:8};
 assert.deepEqual(priorSet([plan],shoulderSwirl,0),{kg:4.5,reps:8});
});

test("gym history joins treadmill segments to the workout by local date, including cardio-only days",()=>{
 const today="2026-12-20",plan=workout("09:00",45);
 plan.sets["Jalón al pecho-0"]={reps:12,kg:30};
 const runs=[today,"2026-12-18",today,"2026-12-19"].map((date,i)=>({date,id:String(i),minutes:10,km:1,incline:2}));
 const plans=[{date:today,plan},{date:"2026-12-18",plan:{...plan,status:"done"}},{date:"2026-12-17",plan:{...plan,status:"done"}}];
 assert.equal(gymDays(plans,runs,[],today).length,4);
 plan.status="done";
 const history=gymDays(plans,runs,[],today);
 assert.deepEqual(history.map(d=>d.date),[today,"2026-12-19","2026-12-18","2026-12-17"]);
 assert.deepEqual(history.map(d=>d.runs.length),[2,1,1,0]);
 assert.equal(history[0].plan,plan);
 assert.equal(history[1].plan,undefined);
});
import {pendingNutrition,fillNutrition} from "../src/lib/coach.ts";
test("estimate only unchanged empty Telegram meals once, preserving label and manual values",()=>{
 const m={slot:"Desayuno",text:"2 huevos sunny side up",estimated:false,id:"tg-12"};
 const day={meals:[m,{...m,id:"manual"},{...m,id:"tg-13",nutrition:{fat:0}}]};
 const values={protein:12.5,kcal:180,fat:13.7};
 assert.deepEqual(pendingNutrition(day),[{id:m.id,text:m.text}]);
 assert(!fillNutrition(day,m.id,"otra comida",values));
 assert(!fillNutrition(day,m.id,m.text,{protein:12}));
 assert(fillNutrition(day,m.id,m.text,values));
 assert(!fillNutrition(day,m.id,m.text,values));
 assert.equal(day.meals[0].estimated,true);
 assert.equal(day.meals.length,3);
 assert.deepEqual(mealSummary(day.meals).totals,values);
});
import {gymDays,fitbitMatch,exerciseGroups} from "../src/lib/coach.ts";
test("gym calendar joins dates without duplicate markers or future and unstarted plans",()=>{
 const plan=workout("10:15",60),date="2026-12-20";
 const plans=[{date,plan},{date:"2026-12-19",plan:workout("10:15",30)}];
 assert.deepEqual(gymDays(plans,[],[],date),[]);
 plan.sets["Remo sentado-1"]={kg:25,reps:8};
 plan.sets["Remo sentado-0"]={kg:20,reps:10};
 plan.sets["Sentadilla al banco-0"]={reps:10};
 const days=gymDays(plans,[{date}],[{date},{date:"2026-12-17"},{date:"2026-12-21"}],date);
 assert.deepEqual(days.map(d=>d.date),[date,"2026-12-17"]);
 assert.deepEqual(exerciseGroups(plan)[1].rows.map(r=>r.entry.kg),[20,25]);
});
test("Fitbit preserves seconds, distinguishes elapsed time and matches Santiago local hours",()=>{
 const day={date:"2026-12-20"},sessions=[],plan=workout("10:15",60);
 plan.status="done";
 const point=(hour,activeDuration)=>({interval:{startTime:"2026-12-20T"+hour+":00:00Z",endTime:"2026-12-20T"+(hour+1)+":00:00Z"},activeDuration});
 project(day,"exercise",[point(13,"3157s"),point(20),point(14,"1500s")],sessions);
 assert.equal(sessions[0].seconds,3157);
 assert.equal(sessions[1].elapsedOnly,true);
 assert.equal(fitbitMatch(plan,[sessions[1]]),undefined);
 assert.equal(fitbitMatch(plan,sessions.slice(0,2)),sessions[0]);
 assert.equal(fitbitMatch(plan,sessions),undefined);
 plan.fitbitStart=sessions[2].start;
 assert.equal(fitbitMatch(plan,sessions),sessions[2]);
});
import {withoutWorkout} from "../src/lib/coach.ts";
test("deleting a workout keeps the journal and detaches only meals linked to that date",()=>{
 const date="2026-12-20";
 const day={date,gymDate:date,plan:workout("10:00",45),runs:[{minutes:20}],water:800,meals:[{id:"1",workoutDate:date},{id:"2",workoutDate:"2026-12-19"}]};
 assert.deepEqual(withoutWorkout(day),{date,water:800,meals:[{id:"1"},{id:"2",workoutDate:"2026-12-19"}]});
 assert.equal(day.meals[0].workoutDate,date);
 assert.equal(day.plan.minutes,45);
});
import {estimateEmptyMeal,servingEstimate} from "../src/lib/coach.ts";
test("food tab fills missing portions once and includes the result in totals",()=>{
 const m={slot:"Desayuno",text:"2 huevos sunny side up",estimated:false,id:"old"};
 for(const id of ["old","tg-12"]){
   const result=estimateEmptyMeal({...m,id,nutrition:{}});
   assert.equal(result.estimated,true);
   assert.equal(result.id,id);
   assert.deepEqual(result.nutrition,{kcal:180,protein:12.5,carbs:0.8,fat:13.7});
   assert.equal(estimateEmptyMeal(result),result);
   assert.deepEqual(mealSummary([result]).totals,result.nutrition);
 }
 assert.equal(servingEstimate("Dos huevos fritos y un plátano.").kcal,285);
 assert.equal(servingEstimate("2 huevos fritos con pan"),undefined);
 assert.equal(servingEstimate("2 huevos fritos + café"),undefined);
 assert.equal(servingEstimate("2 huevos fritos sin aceite"),undefined);
 const manual={...m,nutrition:{fat:0}};
 assert.equal(estimateEmptyMeal(manual),manual);
});
