import {gunzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import type {Firestore} from "@google-cloud/firestore";
import {addDays} from "./dates";
import {sleepLine,sleepGroups,summarizeSleep,type SleepNight} from "./chazz-health";
import {readDay} from "./health-history";
import {heartZones,type Day,type Session,type ZoneThresholds,type ZoneTimes} from "./coach";
import type {Metric} from "./health-coverage";
export const todayCL=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Santiago"}).format(new Date());
type Row=Record<string,unknown>;
const row=(v:unknown):Row=>v&&typeof v==="object"?v as Row:{};
const num=(v:unknown,scale=1)=>((typeof v==="string"&&v.trim())||typeof v==="number")&&Number.isFinite(Number(v))?Number(v)/scale:undefined;
const zoneSeconds=(v:unknown)=>typeof v==="string"&&/^\d+(?:\.\d+)?s$/.test(v)?num(v.slice(0,-1)):undefined;
const fields={
 steps:["steps","countSum",1],distance:["km","millimetersSum",1e6],"total-calories":["kcal","kcalSum",1],
 "daily-resting-heart-rate":["pulse","beatsPerMinute",1],"daily-heart-rate-variability":["hrv","averageHeartRateVariabilityMilliseconds",1],
 "daily-oxygen-saturation":["oxygen","averagePercentage",1],"daily-respiratory-rate":["resp","breathsPerMinute",1],
 "daily-sleep-temperature-derivations":["temp","nightlyRelativeTemperatureCelsius",1],
 weight:["kg","weightGrams",1000],"body-fat":["fat","percentage",1]
} as const;
export function project(day:Day,metric:Metric,items:Row[],sessions:Session[],sleepNights?:Map<string,SleepNight>){
  if(metric==="sleep"){
    const groups=sleepGroups(items);
    const {night}=groups;
    if(night.length)day.sleep=night.reduce((s,v)=>s+v.asleep,0);
    day.sleepDetail=sleepLine(items,true,groups);
    if(sleepNights){
      const details=summarizeSleep(day.date,groups);
      if(details)sleepNights.set(day.date,details);
    }
  }else if(metric==="exercise"){
    for(const v of items){
      const interval=row(v.interval),m=row(v.metricsSummary);
      const start=String(interval.startTime),end=String(interval.endTime);
      if(!(Date.parse(end)>Date.parse(start)))continue;
      const active=num(String(v.activeDuration).replace(/s$/,""));
      const seconds=active!=null&&active>0?active:(Date.parse(end)-Date.parse(start))/1000;
      const zones=row(m.heartRateZoneDurations),zoneTimes:ZoneTimes={};
      for(const key of heartZones){
        const time=zoneSeconds(zones[key+"Time"]);
        if(time!==undefined)zoneTimes[key]=time;
      }
      sessions.push({date:day.date,name:String(v.displayName||v.exerciseType||"Entrenamiento").slice(0,80),start,end,seconds:Math.round(seconds),elapsedOnly:!active||active<0,mins:Math.round(seconds/60),km:num(m.distanceMillimeters,1e6),kcal:num(m.caloriesKcal),pulse:num(m.averageHeartRateBeatsPerMinute),steps:num(m.steps),zone:num(m.activeZoneMinutes),zoneTimes:Object.keys(zoneTimes).length?zoneTimes:undefined});
    }
  }else if(Object.hasOwn(fields,metric)){
    const [key,field,scale]=fields[metric as keyof typeof fields];
    const latest=items.sort((a,b)=>String(row(b.sampleTime).physicalTime).localeCompare(String(row(a.sampleTime).physicalTime)))[0];
    const value=num(latest?.[field],scale);
    if(value!==undefined)day[key]=value;
  }
}
// Batch small daily blocks. Fetch high-frequency heart samples only when a session is opened.
export async function tracker(db:Firestore,n:number,today:string,compact=false){
  const start=addDays(today,1-n);
  const sleepWindow=compact?undefined:{start:addDays(today,-36),nights:new Map<string,SleepNight>()};
  const days=new Map<string,Day>(),sessions:Session[]=[];
  for(let i=0;i<n;i++){const date=addDays(start,i);days.set(date,{date});}
  const metrics=(compact?["steps","total-calories","body-fat","sleep","daily-resting-heart-rate","daily-heart-rate-variability","weight","exercise"]:[...Object.keys(fields),"exercise","sleep"]) as Metric[];
  await Promise.all(metrics.map(async metric=>{
    await loadMetric(db,metric,start,today,days,sessions,metric==="sleep"?sleepWindow:undefined);
  }));
  const journal=db.collection("wellness_days");
  const [entries,body]=await Promise.all([journal.where("date",">=",start).where("date","<=",today).get(),journal.where("bodyDate","<",start).orderBy("bodyDate","desc").limit(12).get()]);
  for(const d of [...entries.docs,...body.docs])days.set(d.id,{...days.get(d.id),...d.data(),date:d.id});
  return {days:Array.from(days.values()).sort((a,b)=>a.date.localeCompare(b.date)),
    sessions:sessions.sort((a,b)=>Date.parse(b.start)-Date.parse(a.start)),
    sleepHistory:sleepWindow&&Array.from(sleepWindow.nights.values()).sort((a,b)=>a.date.localeCompare(b.date))};
}
export async function pulseSeries(db:Firestore,date:string,start:string,end:string){
  const t=Date.parse(start),span=Date.parse(end)-t;
  if(!(span>0&&span<=86400000))throw Error();
  const groups=Array.from({length:Math.ceil(span/60000)},()=>[] as number[]);
  for(const key of [date,addDays(date,1)]){
    for(const p of await readDay(db,"heart-rate",key)??[]){
      const v=row(p.value),dt=Date.parse(String(row(v.sampleTime).physicalTime))-t;
      const bpm=num(v.beatsPerMinute);
      if(dt>=0&&dt<span&&bpm)groups[Math.floor(dt/60000)].push(bpm);
    }
  }
  return groups.map(a=>a.length?Math.round(a.reduce((s,n)=>s+n)/a.length):null);
}


export async function sessionZoneThresholds(db:Firestore,date:string):Promise<ZoneThresholds|undefined>{
  const points=await readDay(db,"daily-heart-rate-zones",date);
  const limits=new Map<string,ZoneThresholds>();
  for(const point of points??[]){
    const zones=row(point.value).heartRateZones;
    if(!Array.isArray(zones))continue;
    const [moderate,vigorous,peak]=["MODERATE","VIGOROUS","PEAK"].map(type=>
      num(row(zones.find(zone=>row(zone).heartRateZoneType===type)).minBeatsPerMinute));
    if(moderate!=null&&vigorous!=null&&peak!=null&&moderate>0&&moderate<vigorous&&vigorous<peak){
      limits.set([moderate,vigorous,peak].join(","),[moderate,vigorous,peak]);
    }
  }
  if(limits.size===1)return limits.values().next().value;
}

async function loadMetric(db:Firestore,metric:Metric,start:string,today:string,days:Map<string,Day>,sessions:Session[],
  sleepWindow?:{start:string;nights:Map<string,SleepNight>}){
    const col=db.collection("health_history/"+metric+"/days");
    const first=sleepWindow&&sleepWindow.start<start?sleepWindow.start:start;
    const result=await col.where("date",">=",first).where("date","<=",today).get();
    const docs=[...result.docs];
    if(metric==="weight"||metric==="body-fat"){
      if(docs.length<4)docs.push(...(await col.where("date","<",start).orderBy("date","desc").limit(4-docs.length).get()).docs);
    }
    for(let i=0;i<docs.length;i+=40){
      const chunk=docs.slice(i,i+40);
      const refs=chunk.map(d=>d.ref.collection("blocks").doc("0"));
      const blocks=await db.getAll(...refs);
      await Promise.all(chunk.map(async (d,j)=>{
        const bytes=blocks[j].data()?.bytes;
        const points:{value:unknown}[]=d.get("parts")===1&&bytes&&createHash("sha256").update(bytes).digest("hex")===d.get("hash")?JSON.parse(gunzipSync(bytes).toString()):await readDay(db,metric,d.id)??[];
        const day=days.get(d.id)??{date:d.id};
        project(day,metric,points.map(p=>row(p.value)),sessions,
          sleepWindow&&d.id>=sleepWindow.start?sleepWindow.nights:undefined);
        if(!sleepWindow||d.id>=start)days.set(d.id,day);
      }));
    }
}

export async function gymSessions(db:Firestore,start:string,today:string){
  const sessions:Session[]=[];
  await loadMetric(db,"exercise",start,today,new Map(),sessions);
  return sessions.sort((a,b)=>Date.parse(b.start)-Date.parse(a.start));
}
