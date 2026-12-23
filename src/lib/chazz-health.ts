import { createHash, timingSafeEqual } from "node:crypto";
import type { Firestore } from "@google-cloud/firestore";
import { readDay } from "./health-history";
import { addDays } from "./dates";
import type { Metric } from "./health-coverage";

export const binding = (db:Firestore) => db.doc("health_access/chazz");
export async function authorized(db:Firestore, key:string) {
  if (!/^[a-f0-9]{64}$/.test(key)) return false;
  const digest = (await binding(db).get()).data()?.digest;
  return typeof digest === "string" && /^[a-f0-9]{64}$/.test(digest) &&
    timingSafeEqual(Buffer.from(digest,"hex"),createHash("sha256").update(key).digest());
}

const topics = {
  resumen:["sleep","steps","distance","daily-resting-heart-rate","daily-heart-rate-variability","exercise"],
  actividad:["steps","distance","total-calories"],
  recuperacion:["daily-resting-heart-rate","daily-heart-rate-variability","daily-oxygen-saturation"],
  peso:["weight"], entrenamiento:["exercise"], sueno:["sleep"],
} satisfies Record<string,Metric[]>;
type Topic = keyof typeof topics;
const periods = ["hoy","ayer","semana","ultimo"];
export function validQuery(topic:string,period:string):topic is Topic {
  return Object.hasOwn(topics,topic) && periods.includes(period) &&
    (period!=="ultimo" || topic==="peso");
}
type Row = Record<string,unknown>;
function row(v:unknown):Row {
  return v && typeof v==="object" ? v as Row : {};
}
function number(v:unknown) {
  if(typeof v!=="number" && (typeof v!=="string" || !v.trim()))return null;
  return Number.isFinite(Number(v)) && Number(v)>=0 ? Number(v) : null;
}
const pretty=(n:number)=>n.toLocaleString("es-CL",{maximumFractionDigits:2});
function duration(n:number) {
  return n<60 ? n+" min" : Math.floor(n/60)+" h "+n%60+" min";
}
const clock=new Intl.DateTimeFormat("es-CL",{timeZone:"America/Santiago",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
export function sleepGroups(values:Row[]){
  const sessions=values.flatMap(v=>{
    const summary=row(v.summary), interval=row(v.interval), meta=row(v.metadata);
    const asleep=number(summary.minutesAsleep);
    if(asleep===null || asleep===0)return [];
    const start=Date.parse(String(interval.startTime)),end=Date.parse(String(interval.endTime));
    const stages=Array.isArray(summary.stagesSummary)?summary.stagesSummary.map(row):[];
    return [{start,end,timed:end>start,asleep,main:meta.mainSleep===true,nap:meta.nap===true,
      awake:number(summary.minutesAwake),stages,sequence:Array.isArray(v.stages)?v.stages.map(row):[]}];
  });
  // Prefer a consolidated session over its constituent records. Never sum overlaps.
  sessions.sort((a,b)=>Number(b.timed)-Number(a.timed)||b.asleep-a.asleep||Number(b.main)-Number(a.main));
  const unique:typeof sessions=[];
  for(const s of sessions){
    if(!s.timed || unique.some(u=>s.start<u.end && u.start<s.end))continue;
    unique.push(s);
  }
  if(!unique.length){
    const fallback=sessions.find(s=>s.main)||sessions.find(s=>!s.nap);
    if(fallback)unique.push(fallback);
  }
  unique.sort((a,b)=>a.start-b.start);
  const main=unique.find(s=>s.main)??unique.filter(s=>!s.nap).sort((a,b)=>b.asleep-a.asleep)[0];
  const night=unique.filter(s=>{
    if(!main || s===main)return s===main;
    // Morning continuation, even when classified as a nap. Keep daytime naps separate.
    const gap=Math.max(s.start-main.end,main.start-s.end);
    return gap<=4*3600000 && Number(clock.format(Math.max(s.end,main.end)).slice(0,2))<12;
  });
  const naps=unique.filter(s=>!night.includes(s));
  return {night,naps,unique};
}
export type SleepPhase="deep"|"light"|"rem"|"awake";
export type SleepSegment={phase:SleepPhase,start:number,end:number};
export type SleepNight={
  date:string;
  asleep:number;
  naps:number;
  start?:number;
  end?:number;
  phases:Partial<Record<SleepPhase,number>>;
  segments:SleepSegment[];
};
const phaseCodes=[["DEEP","deep"],["REM","rem"],["LIGHT","light"],["AWAKE","awake"]] as const;

export function summarizeSleep(date:string,{night,naps}:ReturnType<typeof sleepGroups>):SleepNight|undefined{
  if(!night.length&&!naps.length)return;
  const timed=night.filter(session=>session.timed);
  const phases:SleepNight["phases"]={};
  const segments:SleepSegment[]=[];
  for(const session of night){
    const sequence=session.sequence.flatMap(value=>{
      const phase=phaseCodes.find(([code])=>code===value.type)?.[1];
      const start=Math.max(session.start,Date.parse(String(value.startTime)));
      const end=Math.min(session.end,Date.parse(String(value.endTime)));
      return phase&&end>start?[{phase,start,end}]:[];
    }).sort((a,b)=>a.start-b.start);
    const elapsed:SleepNight["phases"]={};
    for(const block of sequence){
      const start=Math.max(block.start,segments.at(-1)?.end??block.start);
      if(block.end<=start)continue;
      segments.push({...block,start});
      elapsed[block.phase]=(elapsed[block.phase]??0)+(block.end-start)/60000;
    }
    for(const [code,phase] of phaseCodes){
      const reported=session.stages.filter(value=>value.type===code)
        .map(value=>number(value.minutes)).filter(value=>value!==null);
      const fromSummary=reported.length?reported.reduce((a,b)=>a+b,0):undefined;
      const minutes=(phase==="awake"?session.awake:undefined)??fromSummary??elapsed[phase];
      if(minutes!==undefined)phases[phase]=(phases[phase]??0)+minutes;
    }
  }
  return {
    date,asleep:night.reduce((n,s)=>n+s.asleep,0),naps:naps.reduce((n,s)=>n+s.asleep,0),
    start:timed[0]?.start,end:timed.at(-1)?.end,phases,segments
  };
}

export function sleepLine(values:Row[],detail:boolean,groups=sleepGroups(values)){
  const {night,naps,unique}=groups;
  const total=(list:typeof unique)=>list.reduce((n,s)=>n+s.asleep,0);
  const parts:string[]=[];
  if(night.length){
    parts.push("Sueño "+duration(total(night))+(night.length>1?" ("+night.length+" tramos)":""));
    for(const [code,label] of [["DEEP","profundo"],["LIGHT","ligero"],["REM","REM"]]){
      const times=night.map(s=>number(s.stages.find(t=>t.type===code)?.minutes));
      if(times.every(n=>n!==null))parts.push(label+" "+duration(times.reduce((a,b)=>a+b,0)));
    }
    if(night.every(s=>s.awake!==null)){
      const gaps=night.reduce((n,s,i)=>i?n+s.start-night[i-1].end:n,0);
      const awake=night.reduce((n,s)=>n+Number(s.awake),0);
      parts.push("despierto "+duration(awake+Math.round(gaps/60000)));
    }
  }
  if(naps.length)parts.push("Otros descansos "+duration(total(naps)));
  let result=parts.join(" · ");
  if(detail)for(const s of unique){
    if(s.timed)result+="\n"+clock.format(s.start)+"–"+clock.format(s.end)+" · "+duration(s.asleep)+(naps.includes(s)?" (aparte)":"");
  }
  return result;
}
function line(metric:Metric, values:Row[],detail:boolean) {
  if(!values.length)return "";
  if(metric==="sleep")return sleepLine(values,detail);
  if(metric==="exercise"){
    return values.slice(0,5).map(v=>{
      const name=typeof v.displayName==="string"?v.displayName.replace(/[\p{C}]/gu," ").slice(0,48):"Entrenamiento";
      const seconds=typeof v.activeDuration==="string" && /^\d+(\.\d+)?s$/.test(v.activeDuration)?parseFloat(v.activeDuration):null;
      return name+(seconds===null?"":" · "+duration(Math.round(seconds/60)));
    }).join(", ")+(values.length>5?" y "+(values.length-5)+" más":"");
  }
  if(metric==="weight"){
    const time=(v:Row)=>Date.parse(String(row(v.sampleTime).physicalTime))||0;
    values.sort((a,b)=>time(b)-time(a));
  }
  const fields:Partial<Record<Metric,[string,string,number,string]>>={
    weight:["weightGrams","Peso",1000," kg"],steps:["countSum","Pasos",1,""],
    distance:["millimetersSum","Distancia",1000000," km"],"total-calories":["kcalSum","Energía total",1," kcal"],
    "daily-resting-heart-rate":["beatsPerMinute","Pulso en reposo",1," lpm"],
    "daily-heart-rate-variability":["averageHeartRateVariabilityMilliseconds","HRV",1," ms"],
    "daily-oxygen-saturation":["averagePercentage","SpO₂ (UTC)",1," %"],
  };
  const field=fields[metric];
  if(!field)return "";
  const [key,label,scale,unit]=field;
  const n=number(values[0][key]);
  return n===null?"":label+" "+pretty(n/scale)+unit;
}
export async function answer(db:Firestore,topic:Topic,period:string,now=new Date()){
  if(!validQuery(topic,period))throw Error("Invalid query");
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Santiago"}).format(now);
  let end=period==="ayer"?addDays(today,-1):today;
  if(period==="ultimo"){
    const last=await db.collection("health_history/weight/days").where("date","<=",today).orderBy("date","desc").limit(1).get();
    if(last.empty)return "Aún no hay registros de peso en Terrier.";
    end=last.docs[0].id;
  }
  const count=period==="semana"?(new Date(end+"T12:00Z").getUTCDay()||7):1;
  const lines=["Terrier Health · "+(period==="ultimo"?"Último registro":period==="semana"?"Esta semana":"Datos guardados")];
  for(let i=0;i<count;i++){
    const date=addDays(end,-i);
    const parts=await Promise.all(topics[topic].map(async metric=>{
      const points=await readDay(db,metric,date);
      return line(metric,(points??[]).map(p=>row(p.value)),topic==="sueno" && count===1);
    }));
    const data=parts.filter(Boolean);
    lines.push(date.split("-").reverse().join("/")+" · "+(data.join(count>1?" · ":"\n")||"Sin datos para esta consulta"));
  }
  if(period==="hoy"||period==="semana")lines.push("Hoy puede estar incompleto. Puedes actualizar los datos en Terrier.");
  return lines.join("\n").slice(0,3600);
}
