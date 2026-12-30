import {goalsOn,nutritionScore,type GoalVersion} from "./nutrition.ts";
export const preferences = {
  morning:true, evening:true, gym:true, weighing:true, meals:true, humor:true,
  breakfast:"10:30", lunch:"15:00", lead:30, steps:6000, sleep:450, water:2000,kcalGoal:0,proteinGoal:0
};
export type Prefs=typeof preferences;
export const slots=["Desayuno","Almuerzo","Cena","Colación","Postentrenamiento"];
export const nutrients=["kcal","protein","carbs","fat","saturatedFat","fiber"] as const;
export type Nutrition=Partial<Record<typeof nutrients[number],number>>;
export type Meal={id:string,slot:string,text:string,estimated:boolean,nutrition?:Nutrition,workoutDate?:string,confidence?:"high"|"medium"|"low",source?:"photo"|"voice"|"text"|"manual",assumption?:string,estimateRevision?:string,estimateStatus?:"pending"|"done"|"partial"|"failed",estimateQuestion?:string};
// A model response may fill missing values, never replace manually supplied ones.
export function mergeMissingNutrition(current:Nutrition,estimated:Nutrition):Nutrition{
 const result={...current};
 for(const k of nutrients){const v=estimated[k];if(result[k]==null&&v!=null&&Number.isFinite(v)&&v>=0&&v<=(k==="kcal"?20000:2000))result[k]=v;}
 if(result.saturatedFat!=null&&result.fat!=null&&result.saturatedFat>result.fat){
  if(current.saturatedFat==null)delete result.saturatedFat;
  else if(current.fat==null)delete result.fat;
 }
 return result;
}
export function mealSummary(meals:Meal[],plan?:Plan){
 const totals:Nutrition={},counts:Nutrition={};
 for(const meal of meals)for(const key of nutrients){
   const value=meal.nutrition?.[key];
   if(value!=null){
     totals[key]=(totals[key]??0)+value;
     counts[key]=(counts[key]??0)+1;
   }
 }
 const completed=plan?.status==="done";
 return {totals,counts,mealCount:meals.length,completed,series:completed?Object.keys(plan.sets).length:0};
}
export function upsertMeal(day:Journal,meal:Meal){
 const others=(day.meals??[]).filter(m=>m.id!==meal.id);
 if(meal.slot==="Postentrenamiento"&&day.plan?.status==="done")meal.workoutDate=day.date;
 return [...others,meal];
}
export type SetLog={kg?:number,reps:number,seconds?:never}|{seconds:number,reps?:never,kg?:never};
export type Plan={fitbitStart?:string,guide?:string,targets?:Record<string,string>,time:string,minutes:number,list:string[],counts?:Record<string,number>,status:"planned"|"done"|"missed"|"rest",sets:Record<string,SetLog>};
export type Run={id:string,minutes:number,km:number,incline:number};
export function averageSpeed(minutes:number,km:number){
 const speed=km*60/minutes;
 return minutes>0&&km>0&&Number.isFinite(speed)&&speed>0?speed:null;
}
export function validRun(run:Run){
 return [run.minutes,run.km,run.incline].every(Number.isFinite)
   &&averageSpeed(run.minutes,run.km)!==null&&run.minutes<=1440&&run.incline>=-100&&run.incline<=100;
}
export type Journal={runs?:Run[],date:string, nutritionClosed?:boolean, meals?:Meal[],water?:number,mood?:number,food?:number,kg?:number,fat?:number,muscle?:number,plan?:Plan};
export type Day=Journal & {steps?:number,sleep?:number,sleepDetail?:string,hrv?:number,pulse?:number,kcal?:number,oxygen?:number,resp?:number,temp?:number,km?:number};
export const heartZones=["light","moderate","vigorous","peak"] as const;
export type ZoneTimes=Partial<Record<(typeof heartZones)[number],number>>;
export type ZoneThresholds=[number,number,number];
export type Session={date:string,name:string,start:string,end:string,seconds?:number,elapsedOnly?:boolean,mins?:number,km?:number,kcal?:number,pulse?:number,steps?:number,zone?:number,zoneTimes?:ZoneTimes};
export const shoulderSwirl="Shoulder Swirl";
export const plank="Plancha en antebrazos";
export const coreExercises=["Toques de talón alternados","Dead Bug",plank,"Flexiones de brazos"];
const [heelTaps,deadBug,,pushups]=coreExercises;
export const abductor="Abducción de cadera en máquina";
export const ezCurl="Curl de bíceps con barra larga (EZ)";
export const legPress="Prensa de piernas";
export const goblet="Sentadilla con mancuerna al pecho";
export const inclinePress="Press inclinado con mancuernas";
export const ropePushdown="Extensión de tríceps en polea alta con cuerda";
const machines=new Map([
 [heelTaps,"HEEL TAPS"],
 [plank,"PLANK"],
 [pushups,"PUSHUPS"],
 [abductor,"ABDUCTOR"],
 [legPress,"LEG PRESS"],
 [ropePushdown,"TRICEPS ROPE PUSHDOWN"],
 ["Remo sentado","LOW ROW"],
 ["Press de pecho","CHEST PRESS"],
 ["Jalón al pecho","PULLDOWN"],
 ["Extensión de piernas","LEG EXTENSION"],
 ["Apertura inversa","REVERSE FLY"]
]);
// Localized keys remain stable for previously recorded sets.
export function exerciseLabel(name:string){
 const machine=machines.get(name);
 return machine?machine+" · "+name:name;
}
export const movements=[
 ["Sentadilla al banco","Piernas","Baja hacia el banco y vuelve a subir con control."],
 ["Remo sentado","Espalda · Technogym","Con el pecho apoyado, acerca las empuñaduras al torso y vuelve con control."],
 ["Press de pecho","Pecho · Technogym","Empuja al frente y regresa lentamente."],
 ["Puente de glúteos","Cadera","Eleva la cadera con los pies apoyados."],
 ["Jalón al pecho","Espalda · Technogym","Baja las empuñaduras hacia los hombros y vuelve con control."],
 ["Elevación de talones","Pantorrillas","Eleva los talones y vuelve al suelo."],
 ["Extensión de piernas","Piernas · Technogym","Extiende las rodillas sin impulso."],
 ["Curl de bíceps","Brazos","Flexiona los codos manteniéndolos junto al torso."],
 ["Flexión en pared","Pecho","Acerca el pecho a la pared y empuja."],
 ["Bisagra de cadera","Cadera","Lleva la cadera atrás con el tronco estable."],
 ["Apertura inversa","Espalda","Abre los brazos sin elevar los hombros."],
 ["Abducción de cadera","Piernas","Con apoyo, separa una pierna lateralmente y vuelve."],
 [legPress,"Piernas · Technogym","Apoya ambos pies en la plataforma y empuja con la espalda apoyada. Vuelve con control."],
 [ropePushdown,"Brazos · Tríceps","Mantén los codos junto al torso, extiende los brazos hacia abajo y vuelve con control."],
 [goblet,"Piernas","Sostén la mancuerna al pecho y baja con los talones apoyados."],
 [inclinePress,"Pecho","Con la espalda apoyada en el banco inclinado, empuja las mancuernas hacia arriba."],
 [abductor,"Cadera · Technogym","Apoya la parte externa de los muslos en las almohadillas. Abre las piernas y vuelve con control."],
 [ezCurl,"Bíceps · Barra Z","Mantén los codos junto al torso y baja la barra con control. Registra el peso total de la barra con los discos."],
 [heelTaps,"Core · Oblicuos","Con las rodillas flexionadas y los pies apoyados, eleva un poco los hombros y toca los talones alternando lados. Cada toque cuenta como una repetición."],
 [deadBug,"Core","Boca arriba, extiende un brazo y la pierna contraria sin arquear la espalda. Alterna los lados y cuenta una repetición por lado."],
 [plank,"Core","Apoya los antebrazos con los codos bajo los hombros y mantén el cuerpo alineado. Registra el tiempo en segundos."],
 [pushups,"Pecho · Tríceps · Core","Con el cuerpo alineado, baja el pecho hacia el suelo y empuja para volver a subir."],
 [shoulderSwirl,"Hombros · Balón medicinal","Empieza con el balón medicinal sobre la cabeza. Haz una rotación completa y vuelve al punto de partida. Cada vuelta cuenta como una repetición."]
];
const unloaded = new Set([...coreExercises,"Sentadilla al banco","Puente de glúteos","Elevación de talones","Flexión en pared","Bisagra de cadera","Abducción de cadera"]);
export const bodyweight=(name:string)=>unloaded.has(name);
export const setCount=(plan:Plan,name:string)=>plan.counts?.[name]??3;

export function savedSeries(plan:Plan,name:string){
  return Object.keys(plan.sets).filter(id=>id.slice(0,id.lastIndexOf("-"))===name).sort()
    .map(id=>[id,plan.sets[id].seconds??plan.sets[id].reps,plan.sets[id].kg??null] as const);
}

export function removeExercise(plan:Plan,name:string,expected:unknown){
  if(plan.status!=="planned"||!plan.list.includes(name))return false;
  // Reject a stale confirmation if another tab saved or edited a set.
  const rows=savedSeries(plan,name);
  if(JSON.stringify(rows)!==JSON.stringify(expected))return false;
  plan.list=plan.list.filter(item=>item!==name);
  for(const [id] of rows)delete plan.sets[id];
  if(plan.counts)delete plan.counts[name];
  if(plan.targets)delete plan.targets[name];
  return true;
}

export function expandPlan(plan:Plan,op:"addSet"|"addExercise",name:string){
  if(plan.status!=="planned"||!movements.some(m=>m[0]===name))return false;
  if(op==="addExercise"){
    if(plan.list.includes(name))return false;
    plan.list.push(name);
  }else{
    if(!plan.list.includes(name))return false;
    plan.counts={...plan.counts,[name]:setCount(plan,name)+1};
  }
  return true;
}

// History arrives newest first. Ignore days where this exercise was skipped.
export function priorSet(plans:Plan[],name:string,index:number){
  let reps:number|undefined,kg:number|undefined,seconds:number|undefined;
  for(const plan of plans){
    if(!plan.list.includes(name))continue;
    const rows=Array.from({length:setCount(plan,name)},(_,i)=>plan.sets[name+"-"+i]);
    const same=rows[index];
    if(name===plank){
      seconds=same?.seconds??rows.findLast(row=>row)?.seconds;
      if(seconds!=null)break;
      continue;
    }
    reps??=same?.reps??rows.findLast(row=>row)?.reps;
    if(!bodyweight(name))kg??=same?.kg??rows.findLast(row=>row?.kg!=null)?.kg;
    if(reps!=null&&(bodyweight(name)||kg!=null))break;
  }
  return {kg,reps,...(seconds!=null?{seconds}:{})};
}
export function workout(time:string,minutes:number,last?:Plan):Plan{
  if(minutes===45){
    const list=[goblet,"Jalón al pecho",inclinePress,"Puente de glúteos"];
    return {time,minutes,list,status:"planned",sets:{},
      targets:Object.fromEntries(list.map((name,i)=>[name,["10","10–12","8–12","12–15"][i]])),
      guide:"6 min de caminata rápida o bici suave · 30 min de fuerza, 3 series por ejercicio con 60–90 s de descanso · 6 min de bici o elíptica · 3 min de caminata suave."};
  }
  const rotation=last?.list[0]===movements[0][0]?6:0;
  return {time,minutes,status:"planned",sets:{},list:movements.slice(rotation,rotation+minutes/10).map(x=>x[0])};
}
const cap=(n:number)=>Math.max(0,Math.min(100,Math.round(n)));
function relative(n:number|undefined,baseline:(number|undefined)[],sign:number){
  const a=baseline.filter((v):v is number=>v!==undefined&&v>0).sort((a,b)=>a-b);
  if(n===undefined||a.length<5)return;
  const median=a[Math.floor(a.length/2)];
  return cap(85+sign*100*(n/median-1));
}
export function score(history:Day[],p:Prefs,versions:GoalVersion[]=[],today?:string,workoutSeconds=0){
  const day=history.at(-1)!,prior=history.slice(-29,-1);
  const recovery=[relative(day.hrv,prior.map(d=>d.hrv),1),relative(day.pulse,prior.map(d=>d.pulse),-1)].filter((v):v is number=>v!==undefined);
  const ratio=(n:number|undefined,target:number)=>n===undefined?undefined:cap(n/target*100);
  const version=goalsOn(day.date,versions);
  const foodValue=version?(day.nutritionClosed||day.date===today?nutritionScore(day.meals??[],version,!!day.nutritionClosed)?.total:undefined):ratio(day.food,5);
  const workoutHours=workoutSeconds/3600;
  const workoutPoints=workoutHours<=1?80*workoutHours:Math.min(100,80+20*(workoutHours-1));
  const stepProgress=Math.max(0,Math.min(1,(day.steps??0)/p.steps));
  const activityValue=day.steps===undefined&&workoutSeconds===0?undefined:
    cap(workoutPoints+(100-workoutPoints)*stepProgress);
  const values=[ratio(day.sleep,p.sleep),recovery.length?cap(recovery.reduce((a,b)=>a+b)/recovery.length):undefined,activityValue,foodValue,ratio(day.mood,5)];
  const parts=["Sueño","Recuperación","Actividad","Alimentación","Bienestar"].map((label,i)=>({label,weight:[25,20,20,25,10][i],value:values[i]}));
  const coverage=parts.reduce((s,x)=>s+(x.value===undefined?0:x.weight),0);
  return {parts,coverage,workoutSeconds,total:coverage?cap(parts.reduce((s,x)=>s+x.weight*(x.value??0),0)/coverage):null};
}

export function trainedToday(day:Journal|undefined,synced:boolean){
 return synced||day?.plan?.status==="done"||!!day?.runs?.length;
}
export function openWorkout(existing:Plan|undefined,time:string,minutes:number,last?:Plan){
 if(existing&&(existing.status==="planned"||existing.status==="done"||Object.keys(existing.sets).length))return existing;
 return workout(time,minutes,last);
}

// Only unfilled Telegram entries are eligible. Manual edits take precedence.
export function pendingNutrition(day?:Journal){
 return (day?.meals??[]).filter(m=>/^tg-[0-9]+$/.test(m.id)&&!m.source&&!m.estimated&&
   !nutrients.some(k=>m.nutrition?.[k]!=null)).map(({id,text})=>({id,text}));
}
export function fillNutrition(day:Journal,id:string,text:string,values:Nutrition){
 if(!pendingNutrition(day).some(m=>m.id===id&&m.text===text))return false;
 if(!["kcal","protein","fat"].every(k=>values[k as keyof Nutrition]!=null))return false;
 day.meals=day.meals!.map(m=>m.id===id?{...m,nutrition:values,estimated:true}:m);
 return true;
}

export function fitbitMatch(plan:Plan|undefined,sessions:Session[]){
 if(plan?.status!=="done")return;
 if(plan.fitbitStart)return sessions.find(s=>s.start===plan.fitbitStart);
 // Avoid merging unrelated workouts on the same day. Ambiguities need a selection.
 const [h,m]=plan.time.split(":").map(Number);
 const clock=new Intl.DateTimeFormat("en-GB",{timeZone:"America/Santiago",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
 const candidates=sessions.filter(s=>{
   const [hour,minute]=clock.format(new Date(s.start)).split(":").map(Number);
   return Math.abs(hour*60+minute-h*60-m)<=90;
 });
 return candidates.length===1?candidates[0]:undefined;
}

export function gymDays(plans:{date:string,plan:Plan}[],runs:(Run&{date:string})[],sessions:Session[],today:string){
 const days=new Map<string,{date:string,plan?:Plan,runs:Run[],sessions:Session[]}>();
 function day(date:string){
   if(!days.has(date))days.set(date,{date,runs:[],sessions:[]});
   return days.get(date)!;
 }
 for(const item of plans)if(item.date<=today)day(item.date).plan=item.plan;
 for(const run of runs)if(run.date<=today)day(run.date).runs.push(run);
 for(const session of sessions)if(session.date<=today)day(session.date).sessions.push(session);
 return [...days.values()].filter(d=>d.runs.length||d.sessions.length||Object.keys(d.plan?.sets??{}).length||d.plan?.status==="done")
   .sort((a,b)=>b.date.localeCompare(a.date));
}

export function exerciseGroups(plan?:Plan){
 const groups=new Map<string,{index:number,entry:SetLog}[]>();
 for(const [id,entry] of Object.entries(plan?.sets??{})){
   const split=id.lastIndexOf("-"),name=id.slice(0,split);
   if(!groups.has(name))groups.set(name,[]);
   groups.get(name)!.push({index:Number(id.slice(split+1)),entry});
 }
 return [...groups].map(([name,rows])=>({name,rows:rows.sort((a,b)=>a.index-b.index)}))
   .sort((a,b)=>(plan?.list.indexOf(a.name)??0)-(plan?.list.indexOf(b.name)??0));
}

export function withoutWorkout(day:Journal & {gymDate?:string}){
 const next={...day};
 delete next.plan;
 delete next.runs;
 delete next.gymDate;
 if(day.meals)next.meals=day.meals.map(meal=>{
   if(meal.workoutDate!==day.date)return meal;
   const copy={...meal};
   delete copy.workoutDate;
   return copy;
 });
 return next;
}

// USDA Standard Reference per large egg / medium fruit. Values are for the
// prepared food (including typical frying fat), not additional ingredients.
const portions:[RegExp,number,number,number,number][]=[
 [/^(?:huevos? (?:fritos?|estrellados?|sunny side up)|sunny side up eggs?|fried eggs?)$/,90,6.26,0.38,6.83],
 [/^(?:huevos? (?:duros?|cocidos?|hervidos?)|(?:hard )?boiled eggs?)$/,78,6.29,0.56,5.3],
 [/^(?:platanos?|bananas?)$/,105,1.29,26.95,0.39],
 [/^(?:manzanas?|apples?)$/,95,0.47,25.13,0.31]
];
export function servingEstimate(text:string):Nutrition|undefined{
 const words:Record<string,number>={un:1,una:1,uno:1,dos:2,tres:3,cuatro:4,cinco:5,seis:6};
 const normalized=text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"")
   .replace(/-/g," ").replace(/\s+/g," ").trim().replace(/[.!]+$/,"");
 const legacyNutrients=["kcal","protein","carbs","fat"] as const;
 const total={kcal:0,protein:0,carbs:0,fat:0};
 for(const item of normalized.split(/\s*(?:,|\+|\by\b|\band\b)\s*/)){
   const match=/^(\d{1,2}|un|una|uno|dos|tres|cuatro|cinco|seis) (.+)$/.exec(item);
   if(!match)return;
   const qty=words[match[1]]??Number(match[1]);
   const portion=portions.find(([pattern])=>pattern.test(match[2]));
   // Never present a partial plate as a whole meal.
   if(!portion||qty<1||qty>12)return;
   legacyNutrients.forEach((key,i)=>{total[key]+=qty*Number(portion[i+1]);});
 }
 for(const key of legacyNutrients)total[key]=Math.round(total[key]*10)/10;
 return total;
}

export function estimateEmptyMeal(meal:Meal):Meal{
 if(nutrients.some(k=>meal.nutrition?.[k]!=null))return meal;
 const nutrition=servingEstimate(meal.text);
 return nutrition?{...meal,estimated:true,nutrition}:meal;
}
