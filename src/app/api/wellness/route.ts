import {defaultNutritionGoals,validGoals,goalsOn,nutritionScore,energyBalance,rollingBalance,bodyTrend,summarizeNutrition,type GoalVersion,type NutritionGoals} from "@/lib/nutrition";
import {isDeepStrictEqual} from "node:util";
import {randomUUID} from "node:crypto";
import {getPortalSession} from "@/lib/portal-session";
import {getDatabase} from "@/lib/firestore";
import {authorized} from "@/lib/chazz-health";
import {addDays} from "@/lib/dates";
import {gymDays,type Run,withoutWorkout,pendingNutrition,fillNutrition,mergeMissingNutrition,type Meal,plank,trainedToday,openWorkout,nutrients,mealSummary,upsertMeal,type Nutrition,validRun,preferences,score,slots,workout,bodyweight,setCount,expandPlan,removeExercise,type Journal,type Plan,type Prefs,type Day} from "@/lib/coach";
import {gymSessions,tracker,todayCL,pulseSeries,sessionZoneThresholds} from "@/lib/tracker";
import {defaultMotionGoal,motionGoals,motionSummary} from "@/lib/motion";
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
class Invalid extends Error {}
function check(ok:unknown):asserts ok{if(!ok)throw new Invalid();}
function valid(v:unknown,min:number,max:number){return typeof v==="number"&&Number.isFinite(v)&&v>=min&&v<=max;}
const clock=/^([01]\d|2[0-3]):[0-5]\d$/;
const date=/^\d{4}-\d{2}-\d{2}$/;
const uuid=/^[0-9a-f-]{36}$/;
export async function POST(req:Request){
 try{
  const auth=req.headers.get("authorization");
  const bot=auth!==null;
  if(bot){
    if(!/^Bearer [0-9a-f]{64}$/.test(auth)||!await authorized(getDatabase(),auth.slice(7)))return reply({},401);
  }else{
    if(req.headers.get("origin")!=="https://salud.terriercapital.cl"||req.headers.get("sec-fetch-site")!=="same-origin")return reply({},403);
    if(!(await getPortalSession()).loggedIn)return reply({},401);
  }
  const db=getDatabase(),today=todayCL(),tomorrow=addDays(today,1);
  const days=db.collection("wellness_days"),prefs=db.doc("wellness_config/alerts");
  const settings=async():Promise<Prefs>=>{
    const {steps,stepsGoalVersion,...saved}=(await prefs.get()).data()??{};
    // Older saves also stored the default goal along with unrelated settings.
    const stepsGoal=steps===8000&&!stepsGoalVersion?preferences.steps:steps??preferences.steps;
    return {...preferences,...saved,steps:stepsGoal};
  };
  const goalDoc=db.doc("wellness_config/nutrition");
  const versions=async():Promise<GoalVersion[]>=>db.runTransaction(async tx=>{
    const snapshot=await tx.get(goalDoc);
    if(snapshot.exists)return snapshot.get("versions") as GoalVersion[];
    const initial:GoalVersion[]=[{effectiveFrom:today,goals:defaultNutritionGoals,formulaVersion:1}];
    tx.set(goalDoc,{versions:initial});return initial;
  });
  const nutritionDay=(day:Day,v:GoalVersion[])=>{
    const version=goalsOn(day.date,v),closed=!!day.nutritionClosed;
    return {date:day.date,version:version??null,closed,...summarizeNutrition(day.meals??[]),score:nutritionScore(day.meals??[],version,closed),balance:energyBalance(day.meals??[],day.kcal,closed&&day.date<today)};
  };
  const exams=db.collection("wellness_exams"),jobs=db.collection("wellness_nutrition_jobs");
  if(!bot&&req.headers.get("content-type")==="application/pdf"){
    check(Number(req.headers.get("content-length"))<=3800000);
    const bytes=Buffer.from(await req.arrayBuffer());
    check(bytes.length<=3800000&&bytes.subarray(0,5).toString()==="%PDF-");
    const name=decodeURIComponent(req.headers.get("x-name")??"").slice(0,120);
    check(name&&date.test(req.headers.get("x-date")??""));
    const ref=exams.doc(randomUUID()),batch=db.batch(),parts=Math.ceil(bytes.length/700000);
    batch.set(ref,{name,date:req.headers.get("x-date"),parts});
    for(let i=0;i<parts;i++)batch.set(ref.collection("parts").doc(String(i)),{bytes:bytes.subarray(i*700000,(i+1)*700000)});
    await batch.commit();return reply({ok:true});
  }
  check(req.headers.get("content-type")==="application/json");
  const raw=await req.text();check(raw.length<8000);
  const b=JSON.parse(raw),op=b.op;
  if(bot&&!["config","brief","meal","fillNutrition","water","openWorkout","plan","status","check","closeNutrition","claimNutritionJob","finishNutritionJob"].includes(op))return reply({},403);
  if(op==="config"){
    const day=(await days.doc(today).get()).data() as Journal|undefined;
    return reply({nutritionVersion:2,nutritionQueueVersion:1,prefs:await settings(),plan:day?.plan,...(bot?{today,pendingNutrition:pendingNutrition(day)}:{})});
  }
  // A single local Cortex worker claims jobs. Expired leases allow one recovery attempt.
  if(op==="claimNutritionJob"){
    check(bot);
    const now=Date.now(),token=randomUUID();
    const job=await db.runTransaction(async tx=>{
      const found=await tx.get(jobs.where("availableAt","<=",now).orderBy("availableAt").limit(1));
      const entry=found.docs[0];if(!entry)return null;
      const j=entry.data();
      const dayRef=days.doc(j.date),day=(await tx.get(dayRef)).data() as Journal|undefined;
      const meal=day?.meals?.find(m=>m.id===j.mealId&&m.estimateRevision===j.revision&&m.estimateStatus==="pending");
      if(!meal){tx.delete(entry.ref);return null;}
      if(j.attempts>=2){
        tx.update(dayRef,{meals:day!.meals!.map(m=>m.id===meal.id?{...m,estimateStatus:"failed"}:m)});
        tx.delete(entry.ref);return null;
      }
      tx.update(entry.ref,{availableAt:now+180000,attempts:j.attempts+1,token});
      return {jobId:entry.id,token,text:meal.text,nutrition:meal.nutrition??{}};
    });
    return reply({job});
  }
  if(op==="finishNutritionJob"){
    check(bot&&typeof b.jobId==="string"&&/^\d{4}-\d{2}-\d{2}_(?:tg-\d+|[0-9a-f-]{36})$/.test(b.jobId)&&typeof b.token==="string"&&uuid.test(b.token)&&typeof b.failed==="boolean");
    const result=await db.runTransaction(async tx=>{
      const jobRef=jobs.doc(b.jobId),job=(await tx.get(jobRef)).data();
      if(!job||job.token!==b.token)return {updated:false};
      const dayRef=days.doc(job.date),day=(await tx.get(dayRef)).data() as Journal|undefined;
      const meal=day?.meals?.find(m=>m.id===job.mealId&&m.estimateRevision===job.revision&&m.estimateStatus==="pending");
      if(!meal){tx.delete(jobRef);return {updated:false};}
      const values:Nutrition={};
      for(const k of nutrients){const v=b.nutrition?.[k];if(valid(v,0,k==="kcal"?20000:2000))values[k]=v;}
      const nutrition=b.failed?(meal.nutrition??{}):mergeMissingNutrition(meal.nutrition??{},values);
      const added=nutrients.some(k=>meal.nutrition?.[k]==null&&nutrition[k]!=null);
      const confidence=["high","medium","low"].includes(b.confidence)?b.confidence as Meal["confidence"]:undefined;
      const question=typeof b.question==="string"?b.question.trim().slice(0,160):"";
      const assumption=typeof b.assumption==="string"?b.assumption.trim().slice(0,200):"";
      const updated:Meal={...meal,nutrition,estimated:meal.estimated||added,estimateStatus:b.failed?"failed":nutrients.every(k=>nutrition[k]!=null)&&!question?"done":"partial",...(confidence&&!b.failed?{confidence}:{}),...(question?{estimateQuestion:question}:{}),...(assumption&&!b.failed?{assumption}:{})};
      tx.update(dayRef,{meals:day!.meals!.map(m=>m.id===meal.id?updated:m)});
      tx.delete(jobRef);return {updated:true};
    });
    return reply(result);
  }
  if(op==="nutritionGoals"){
    const v=await versions();return reply({today,tomorrow,versions:v,active:goalsOn(today,v),next:goalsOn(tomorrow,v)});
  }
  if(op==="saveNutritionGoals"){
    const g=b.goals as NutritionGoals;
    check(g&&typeof g==="object"&&Object.keys(g).length===Object.keys(defaultNutritionGoals).length&&validGoals(g));
    await versions();
    await db.runTransaction(async tx=>{
      const v=(await tx.get(goalDoc)).get("versions") as GoalVersion[];
      const kept=v.filter(x=>x.effectiveFrom!==tomorrow);
      tx.set(goalDoc,{versions:[...kept,{effectiveFrom:tomorrow,goals:g,formulaVersion:1}]});
    });
    return reply({ok:true,effectiveFrom:tomorrow});
  }
  if(op==="food"){
    const selected=b.date??today;
    check(typeof selected==="string"&&date.test(selected)&&selected<=today&&selected>=addDays(today,-179));
    const [data,config,v]=await Promise.all([tracker(db,29,today,true),settings(),versions()]);
    const day=data.days.find(d=>d.date===selected)??(await tracker(db,1,selected,true)).days.find(d=>d.date===selected)??{date:selected};
    const all=data.days.filter(d=>d.date>=addDays(today,-28)).map(d=>nutritionDay(d,v));
    const history=all.filter(d=>d.date>=addDays(today,-27));
    const balances=all.flatMap(d=>d.balance?[{date:d.date,...d.balance}]:[]);
    const end=addDays(today,-1);
    return reply({today,day,prefs:config,nutrition:nutritionDay(day,v),nutritionHistory:history,rolling7:rollingBalance(balances,end,7),rolling28:rollingBalance(balances,end,28),bodyReview:bodyTrend(data.days,end)});
  }
  if(op==="settings"){
    const p={kcalGoal:0,proteinGoal:0,...b.p};
    for(const k of Object.keys(preferences) as (keyof Prefs)[])check(typeof p[k]===typeof preferences[k]);
    check(Object.keys(p).length===Object.keys(preferences).length&&clock.test(p.breakfast)&&clock.test(p.lunch)&&[15,30,45,60].includes(p.lead)&&valid(p.kcalGoal,0,20000)&&valid(p.proteinGoal,0,2000)&&valid(p.water,250,6000)&&valid(p.sleep,240,720)&&valid(p.steps,500,50000));
    await prefs.set({...p,stepsGoalVersion:1});return reply({ok:true});
  }
  if(op==="exams")return reply({files:(await exams.orderBy("date","desc").get()).docs.map(d=>({id:d.id,...d.data()}))});
  if(op==="download"||op==="remove"){
    check(uuid.test(b.id));const ref=exams.doc(b.id);
    const parts=(await ref.collection("parts").get()).docs;
    if(op==="remove"){
      const batch=db.batch();parts.forEach(d=>batch.delete(d.ref));batch.delete(ref);await batch.commit();return reply({ok:true});
    }
    check(parts.length);
    return new Response(Buffer.concat(parts.map(d=>d.get("bytes"))),{headers:{"Content-Type":"application/pdf","Content-Disposition":"attachment; filename=examen.pdf","X-Content-Type-Options":"nosniff","Cache-Control":"private, no-store"}});
  }
  if(op==="pulse"){
    check(date.test(b.date));
    const [pulse,thresholds]=await Promise.all([
      pulseSeries(db,b.date,b.start,b.end),
      sessionZoneThresholds(db,b.date).catch(()=>undefined),
    ]);
    return reply({pulse,thresholds});
  }
  if(op==="tracker"){
    check([1,7,30,60,90,180].includes(b.n));return reply(await tracker(db,b.n,today));
  }
  if(op==="brief"||op==="home"){
    const [data,p,next,v]=await Promise.all([tracker(db,29,today,true),settings(),days.doc(tomorrow).get(),versions()]);
    const runs=data.days.flatMap(day=>(day.runs??[]).map(run=>({...run,date:day.date})));
    const activity=motionSummary(gymDays([],runs,data.sessions,today));
    const workoutSeconds=new Map(activity.map(({date,seconds})=>[date,seconds]));
    const report=score(data.days,p,v,today,workoutSeconds.get(today)),day=data.days.at(-1)!;
    const last=[...data.days].reverse().find(d=>d.kg)?.date;
    const result={today,day,report,prefs:p,last,next:next.data()?.plan,trained:trainedToday(day,data.sessions.some(s=>s.date===today))};
    if(bot)return reply({...result,nutrition:nutritionDay(day,v),nutritionYesterday:nutritionDay(data.days.find(d=>d.date===addDays(today,-1))??{date:addDays(today,-1)},v),nutritionWeek:data.days.filter(d=>d.date>=addDays(today,-7)&&d.date<today).map(d=>nutritionDay(d,v)),day:{steps:day?.steps,sleep:day?.sleep,water:day?.water,slots:day?.meals?.map(m=>m.slot),status:day?.plan?.status}});
    return reply({...result,trend:data.days.slice(-7).map(d=>({date:d.date,value:score(data.days.filter(a=>a.date<=d.date),p,v,today,workoutSeconds.get(d.date)).total}))});
  }
  if(op==="gymSessions")return reply({sessions:await gymSessions(db,addDays(today,-89),today)});
  if(op==="saveMotionGoal"){
    check(motionGoals.includes(b.hours));
    await db.doc("wellness_config/motion").set({hours:b.hours},{merge:true});
    return reply({ok:true});
  }
  if(op==="gym"||op==="activityCalendar"){
    const calendar=op==="activityCalendar";
    if(calendar)check([7,30,60,90].includes(b.n));
    const start=addDays(today,calendar?1-b.n:-89);
    const query=days.where("gymDate","<=",calendar?today:tomorrow).orderBy("gymDate","desc");
    const log=calendar?query.where("gymDate",">=",start):query.limit(91);
    const [history,activity,goal]=await Promise.all([
      log.get(),
      calendar?gymSessions(db,start,today):Promise.resolve([]),
      calendar?Promise.resolve(undefined):db.doc("wellness_config/motion").get(),
    ]);
    const entries=history.docs.map(d=>({date:d.id,plan:d.get("plan") as Plan|undefined,runs:d.get("runs") as Run[]|undefined}));
    const plans=entries.flatMap(({date,plan})=>plan?[{date,plan}]:[]);
    const runs=entries.flatMap(r=>(r.runs??[]).map(run=>({...run,date:r.date})));
    if(calendar)return reply({today,activity:motionSummary(gymDays(plans,runs,activity,today))});
    const hours=goal?.get("hours");
    return reply({plans,runs,today,tomorrow,motionGoal:motionGoals.includes(hours)?hours:defaultMotionGoal});
  }
  if(op==="check"){
    const [d,next,activity]=await Promise.all([days.doc(today).get(),days.doc(tomorrow).get(),db.doc("health_history/exercise/days/"+today).get()]);
    return reply({slots:(d.data() as Journal)?.meals?.map(m=>m.slot)??[],plan:d.data()?.plan,next:next.data()?.plan,trained:trainedToday(d.data() as Journal|undefined,activity.exists)});
  }
  if(op==="linkFitbit"){
    check(typeof b.date==="string"&&date.test(b.date)&&b.date<=today&&b.date>=addDays(today,-89));
    const sessions=await gymSessions(db,b.date,b.date);
    check(sessions.some(s=>s.start===b.start));
    const ref=days.doc(b.date);
    await db.runTransaction(async tx=>{
      const plan=(await tx.get(ref)).get("plan") as Plan|undefined;
      check(plan?.status==="done");
      tx.update(ref,{"plan.fitbitStart":b.start});
    });
    return reply({ok:true});
  }
  const historical=!bot&&b.workoutDate!==undefined;
  if(historical){
    check(["deleteWorkout","set","addSet","addExercise","removeExercise","treadmill"].includes(op));
    check(typeof b.workoutDate==="string"&&date.test(b.workoutDate)&&b.workoutDate>=addDays(today,-89)&&b.workoutDate<=today);
  }
  const foodEdit=["meal","deleteMeal","closeNutrition"].includes(op);
  if(foodEdit&&b.date!==undefined)check(typeof b.date==="string"&&date.test(b.date)&&b.date<=today&&b.date>=addDays(today,-179)&&(!bot||b.date>=addDays(today,-1)));
  const key=foodEdit?(b.date??today):historical?b.workoutDate:b.tomorrow===true?tomorrow:today;
  check(foodEdit||historical||key===today||["openWorkout","plan","status","addExercise","addSet","removeExercise"].includes(op));
  const ref=days.doc(key);
  const last=(op==="plan"||op==="openWorkout")?(await days.where("gymDate","<",key).orderBy("gymDate","desc").limit(30).get()).docs.map(d=>d.get("plan") as Plan).find(p=>p?.status==="done"):undefined;
  const goals=op==="meal"&&bot?goalsOn(key,await versions())?.goals:undefined;
  const result=await db.runTransaction(async tx=>{
    const d=(await tx.get(ref)).data() as Journal|undefined;
    const changes:Partial<Journal>&{bodyDate?:string,gymDate?:string}={date:key};
    if(op==="deleteWorkout"){
      check(historical&&d&&(d.plan||d.runs?.length));
      check(isDeepStrictEqual(d.plan??null,b.plan)&&isDeepStrictEqual(d.runs??[],b.runs));
      tx.set(ref,withoutWorkout(d));
      return {deleted:true};
    }
    if(historical)check(d&&(d.plan||d.runs?.length));
    // Reuse normal series validation while keeping completed days closed between edits.
    const editingDone=historical&&d?.plan?.status==="done";
    if(editingDone&&d?.plan)d.plan.status="planned";
    if(op==="fillNutrition"){
      check(bot&&b.date===today&&d&&b.nutrition);
      const values:Nutrition={};
      for(const k of nutrients)if(b.nutrition[k]!=null){
        check(valid(b.nutrition[k],0,k==="kcal"?20000:2000));
        values[k]=b.nutrition[k];
      }
      if(!fillNutrition(d,b.id,b.text,values))return {updated:false};
      tx.update(ref,{meals:d.meals!,nutritionClosed:false});
      return {updated:true};
    }
    if(op==="meal"){
      check(slots.includes(b.slot)&&typeof b.text==="string"&&b.text.trim()&&b.text.length<=500);
      const old=d?.meals?.find(m=>m.id===b.id);
      const telegram=bot&&typeof b.id==="string"&&/^tg-[0-9]+$/.test(b.id);
      check(!bot||telegram);
      check(bot||!b.id||old);
      check(!b.date||b.date===key);
      const nutrition:Nutrition={};
      if(b.nutrition!=null){
        check(typeof b.nutrition==="object"&&!Array.isArray(b.nutrition));
        for(const k of nutrients)if(b.nutrition[k]!=null){
          check(valid(b.nutrition[k],0,k==="kcal"?20000:2000));
          nutrition[k]=b.nutrition[k];
        }
      }
      check(nutrition.saturatedFat===undefined||nutrition.fat===undefined||nutrition.saturatedFat<=nutrition.fat);
      const confidence=b.confidence??old?.confidence,source=b.source??old?.source??(bot?"text":"manual"),assumption=b.assumption??old?.assumption;
      check(confidence===undefined||["high","medium","low"].includes(confidence));
      check(["photo","voice","text","manual"].includes(source));
      check(assumption===undefined||(typeof assumption==="string"&&assumption.length<=200));
      const mealId=old?.id??(telegram?b.id:randomUUID());
      // Only explicit website saves enqueue new work; historical records are never scanned or backfilled.
      const needsEstimate=!bot&&b.autoEstimate!==false&&nutrients.some(k=>nutrition[k]==null);
      const unchanged=old?.estimateStatus==="pending"&&old.text===b.text.trim()&&isDeepStrictEqual(old.nutrition??{},nutrition);
      const revision=needsEstimate?(unchanged&&old?.estimateRevision?old.estimateRevision:randomUUID()):undefined;
      const meal:Meal={id:mealId,slot:b.slot,text:b.text.trim(),estimated:b.estimated===true,nutrition,source,...(confidence?{confidence}:{}),...(assumption?{assumption}:{}),...(revision?{estimateRevision:revision,estimateStatus:"pending"}:{})};
      changes.meals=upsertMeal({...d,date:key},meal);
      const jobRef=jobs.doc(key+"_"+mealId);
      if(revision&&!unchanged)tx.set(jobRef,{date:key,mealId,revision,availableAt:Date.now(),attempts:0});
      else if(!revision&&old?.estimateRevision)tx.delete(jobRef);
      changes.nutritionClosed=old?!!d?.nutritionClosed:false;
      check(changes.meals.length<=40);
      if(goals){
        tx.set(ref,{...d,...changes});
        return {...mealSummary(changes.meals,d?.plan),kcalGoal:goals.kcal,proteinGoal:goals.protein,fatGoal:goals.fat,saturatedFatGoal:goals.saturatedFat,fiberGoal:goals.fiber,carbsGoal:goals.carbs,
          estimated:changes.meals.some(m=>m.estimated),date:key};
      }
    }else if(op==="deleteMeal"){const old=d?.meals?.find(m=>m.id===b.id);if(old?.estimateRevision)tx.delete(jobs.doc(key+"_"+old.id));changes.meals=(d?.meals??[]).filter(m=>m.id!==b.id);changes.nutritionClosed=false;}
    else if(op==="closeNutrition"){check(d?.meals?.length&&typeof b.closed==="boolean");changes.nutritionClosed=b.closed;}
    else if(op==="water"){check(valid(b.ml,-1000,2000));changes.water=Math.max(0,(d?.water??0)+b.ml);}
    else if(op==="rating"){check(["mood","food"].includes(b.key)&&Number.isInteger(b.value)&&valid(b.value,1,5));Object.assign(changes,{[b.key]:b.value});}
    else if(op==="body"){
      for(const k of ["kg","muscle","fat"] as const)if(b[k]!=null){check(valid(b[k],0.1,k==="fat"?100:400));changes[k]=b[k];}
      check(Object.keys(changes).length>1);changes.bodyDate=key;
    }else if(op==="treadmill"){
      check(b.date===key&&typeof b.id==="string"&&uuid.test(b.id));
      const run={id:b.id,minutes:b.minutes,km:b.km,incline:b.incline};
      check(validRun(run));
      const runs=d?.runs??[];
      changes.runs=runs.some(r=>r.id===run.id)?runs.map(r=>r.id===run.id?run:r):[...runs,run];
      changes.gymDate=key;
    }else if(op==="plan"||op==="openWorkout"){
      check(typeof b.time==="string"&&clock.test(b.time)&&[30,40,45,50,60].includes(b.minutes));
      if(op==="openWorkout"){
        check(bot&&b.date===key);
        changes.plan=openWorkout(d?.plan,b.time,b.minutes,last);
        if(changes.plan===d?.plan)return {plan:d.plan,reused:true};
      }else{
        check(d?.plan?.status!=="done"&&!Object.keys(d?.plan?.sets??{}).length);
        changes.plan=workout(b.time,b.minutes,last);
      }
      changes.gymDate=key;
    }else if(op==="status"){
      check(["done","missed","rest","planned"].includes(b.status));
      check(d?.plan||b.status==="rest");
      changes.plan={...(d?.plan??workout("08:00",60)),status:b.status};changes.gymDate=key;
    }else if(op==="removeExercise"){
      check(b.date===key&&d?.plan&&removeExercise(d.plan,b.name,b.expected));
      changes.plan=d.plan;
    }else if(op==="addSet"||op==="addExercise"){
      check(d?.plan&&expandPlan(d.plan,op,b.name));
      changes.plan=d.plan;
    }else if(op==="set"){
      const plan=d?.plan;check(plan&&plan.status==="planned"&&plan.list.includes(b.name)&&Number.isInteger(b.index)&&b.index>=0&&b.index<setCount(plan,b.name));
      const id=b.name+"-"+b.index;
      if(b.undo)delete plan.sets[id];
      else if(b.name===plank){
        check(Number.isInteger(b.seconds)&&valid(b.seconds,1,86400));
        plan.sets[id]={seconds:b.seconds};
      }
      else{
        check(Number.isInteger(b.reps)&&valid(b.reps,1,200));
        const entry={reps:b.reps};
        if(bodyweight(b.name)||b.kg==null)plan.sets[id]=entry;
        else{check(valid(b.kg,0,500));plan.sets[id]={...entry,kg:b.kg};}
      }
      changes.plan=plan;
    }else throw new Invalid();
    if(editingDone&&d?.plan)d.plan.status="done";
    tx.set(ref,{...d,...changes});return changes;
  });
  return reply(result);
 }catch(e){return reply({},e instanceof Invalid||e instanceof SyntaxError?400:503);}
}
