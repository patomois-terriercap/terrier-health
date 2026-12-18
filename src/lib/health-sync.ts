import { createHash, randomUUID } from "node:crypto";
import type { Firestore } from "@google-cloud/firestore";
import { addDays, civilDate } from "./dates";
import { initialHistory, type Metric } from "./health-coverage";
import { storeDay } from "./health-history";

const series = {
  steps: "Pasos", distance: "Distancia", "total-calories": "Calorías",
  "active-zone-minutes": "Minutos en zona activa", sleep: "Sueño", exercise: "Entrenamientos",
  "daily-resting-heart-rate": "Pulso en reposo", "daily-heart-rate-variability": "Variabilidad cardíaca",
  "daily-respiratory-rate": "Respiración", "daily-oxygen-saturation": "SpO₂",
  "daily-sleep-temperature-derivations": "Temperatura nocturna", weight: "Peso",
  "active-energy-burned":"Energía activa", "active-minutes":"Minutos activos",
  "activity-level":"Nivel de actividad", "calories-in-heart-rate-zone":"Calorías por zona",
  "daily-heart-rate-zones":"Zonas cardíacas", floors:"Pisos", "heart-rate":"Pulso intradía",
  "heart-rate-variability":"HRV intradía", "oxygen-saturation":"SpO₂ intradía",
  "respiratory-rate-sleep-summary":"Respiración durante el sueño",
  "sedentary-period":"Períodos sedentarios", "swim-lengths-data":"Largos de natación",
  "time-in-heart-rate-zone":"Tiempo por zona",
} satisfies Partial<Record<Metric,string>>;
type Id = keyof typeof series;
const ids = Object.keys(series) as Id[];
export const metricCount = ids.length;
const totals = new Set<Id>(["steps","distance","total-calories","active-zone-minutes",
  "active-energy-burned","active-minutes","calories-in-heart-rate-zone","floors","time-in-heart-rate-zone"]);
const samples = new Set<Id>(["weight","heart-rate","heart-rate-variability","oxygen-saturation","respiratory-rate-sleep-summary"]);
const intervals = new Set<Id>(["exercise","activity-level","sedentary-period","swim-lengths-data"]);
const zone = "America/Santiago";
const localDay = (d: Date) => new Intl.DateTimeFormat("sv-SE",{timeZone:zone}).format(d);
type Civil = { year?: number; month?: number; day?: number };
type Value = {
  date?: Civil;
  interval?: { civilStartTime?: {date?:Civil}; civilEndTime?: {date?:Civil}; startTime?:string; endTime?:string; startUtcOffset?:string; endUtcOffset?:string };
  sampleTime?: { civilTime?: {date?:Civil}; physicalTime?: string; utcOffset?:string };
};
function observedDay(stamp:string, offset?:string) {
  const time=Date.parse(stamp);
  if(!Number.isFinite(time))throw Error("Missing date");
  if(offset && /^-?\d+(?:\.\d+)?s$/.test(offset))
    return new Date(time+Number.parseFloat(offset)*1000).toISOString().slice(0,10);
  return localDay(new Date(time));
}
function asCivil(day: string) {
  const [year,month,date] = day.split("-").map(Number);
  return {date:{year,month,day:date}};
}

// A provider ID (or fallback timestamp) can describe more than one measurement.
// Sort object keys recursively, preserving array order. Only disambiguate collisions.
// Each fully fetched day replaces its earlier snapshot, including any corrected values.
function separateVariants(points:{id:string;value:Value}[]) {
  const seen=new Set<string>();
  const collisions=new Set<string>();
  for(const p of points) {
    if(seen.has(p.id))collisions.add(p.id);
    seen.add(p.id);
  }
  const unique=new Map<string,{id:string;value:Value}>();
  for(const p of points){
    if(!collisions.has(p.id)) {unique.set(p.id,p);continue;}
    const canonical=JSON.stringify(p.value,(_,v)=>v && typeof v==="object" && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v);
    const key=p.id+"#"+createHash("sha256").update(canonical).digest("hex");
    unique.set(key,{id:key,value:JSON.parse(canonical)});
  }
  return [...unique.values()];
}

async function loadSeries(id: Id, token: string, start: string, through: string, signal: AbortSignal, request: typeof fetch) {
  const end = addDays(through,1);
  // Widen HRV reads at calendar boundaries, then select by the returned daily date.
  const hrv=id==="daily-heart-rate-variability";
  const queryStart=hrv?addDays(start,-2):start;
  const queryEnd=hrv?addDays(end,2):end;
  const total = totals.has(id);
  const suffix = id === "sleep" ? "interval.civil_end_time" : intervals.has(id) ?
    "interval.civil_start_time" : samples.has(id) ? "sample_time.civil_time" : "date";
  const field = id.replaceAll("-","_") + "." + suffix;
  const key = id.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());
  const days = new Map<string,{id:string; value:Value}[]>();
  const seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const url = new URL("https://health.googleapis.com/v4/users/me/dataTypes/" + id + "/dataPoints");
    const init: RequestInit = {
      cache:"no-store", redirect:"error", signal,
      headers:{Authorization:"Bearer " + token,"Content-Type":"application/json"},
    };
    if (total) {
      url.pathname += ":dailyRollUp";
      init.method = "POST";
      init.body = JSON.stringify({range:{start:asCivil(start),end:asCivil(end)},windowSizeDays:1,pageToken:cursor});
    } else {
      url.searchParams.set("filter",field + ' >= "' + queryStart + '" AND ' + field + ' < "' + queryEnd + '"');
      url.searchParams.set("pageSize",id === "sleep" || id === "exercise" ? "25" : "5000");
      if (cursor) url.searchParams.set("pageToken",cursor);
    }
    const response = await request(url,init);
    if (!response.ok) throw new Error(String(response.status));
    const body = await response.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) throw Error("Invalid body");
    const rows = body[total ? "rollupDataPoints" : "dataPoints"] ?? [];
    if (!Array.isArray(rows)) throw Error("Invalid page");
    for (const row of rows) {
      const value: Value = row[key];
      if (total && value == null && row.civilStartTime?.date) continue;
      if (!value || typeof value !== "object") throw Error("Missing metric");
      const stamp = id === "sleep" ? value.interval?.endTime :
        samples.has(id) ? value.sampleTime?.physicalTime : value.interval?.startTime;
      const offset = samples.has(id) ? value.sampleTime?.utcOffset :
        id === "sleep" ? value.interval?.endUtcOffset : value.interval?.startUtcOffset;
      const date = civilDate(total ? row.civilStartTime?.date :
        id === "sleep" ? value.interval?.civilEndTime?.date :
        intervals.has(id) ? value.interval?.civilStartTime?.date :
        samples.has(id) ? value.sampleTime?.civilTime?.date : value.date) ||
        (stamp && observedDay(stamp,offset));
      if (!date) throw Error("Missing date");
      if (date < start || date >= end) {
        if(hrv && date>=queryStart && date<queryEnd)continue;
        throw Error("Unexpected date");
      }
      const points = days.get(date) ?? [];
      const pointId = total ? date : row.name || stamp || (samples.has(id) || intervals.has(id) || id==="sleep" ? null : date);
      if (!pointId || typeof pointId !== "string") throw Error("Missing point ID");
      points.push({id:pointId,value});
      days.set(date,points);
    }
    cursor = body.nextPageToken;
    if (cursor) {
      if (typeof cursor !== "string" || seen.has(cursor) || seen.size >= 49) throw Error("Incomplete");
      seen.add(cursor);
    }
  } while (cursor);
  for (const [date,points] of days) {
    if(isolated.has(id) && points.length>1)days.set(date,separateVariants(points));
  }
  return days;
}

export type SyncReport = {
  completed: string; lastSuccess: string | null; start: string; through: string;
  updated: number; unchanged: number; missing: string[]; failed: string[];
};
const stateRef = (db: Firestore) => db.collection("health_sync").doc("manual");
export async function lastReport(db: Firestore): Promise<SyncReport | null> {
  return (await stateRef(db).get()).get("report") ?? null;
}

type Window = ReturnType<typeof initialHistory>;
type Task = { id:Id; start:string; through:string; retry?:string[]; reason?:string };
const isolated = new Set<Id>(["respiratory-rate-sleep-summary","daily-heart-rate-zones","daily-heart-rate-variability","sedentary-period"]);
function fault(code:string) {
  if (/^[45]\d\d$/.test(code)) return "Google HTTP "+code;
  const messages:Record<string,string>={
    "Missing date":"sin fecha","Unexpected date":"fecha fuera del intervalo",
    "Missing metric":"falta el indicador","Missing point ID":"falta identificador",
    "Conflicting observations":"identificador repetido con valores distintos",
    "Incomplete":"paginación incompleta","Invalid page":"página inválida",
    "Not committed":"escritura pendiente","Daily payload too large":"bloque demasiado grande",
    "Invalid value":"valor inválido","Invalid observation":"registro inválido",
    "Invalid history key":"fecha inválida","Outside initial window":"fuera de rango"
  };
  return Object.hasOwn(messages,code)?messages[code]:"error de lectura o escritura";
}
type Plan = {
  window:Window; utcThrough:string; remaining:Task[]; total:number;
  skipped:Task[]; updated:number; unchanged:number; completed:string|null;
};
function tasks(range:Window,utcThrough:string) {
  const jobs:Task[] = [];
  for (let end=range.through;end>=range.start;end=addDays(end,-7)) {
    const start = addDays(end,-6) < range.start ? range.start : addDays(end,-6);
    for (const id of ids) {
      // Keep the size of a raw heart-rate response in memory to one day.
      if (id==="heart-rate") {
        for (let d=end;d>=start;d=addDays(d,-1)) jobs.push({id,start:d,through:d});
      } else {
        const through = id==="daily-oxygen-saturation" && end===range.through ? utcThrough : end;
        jobs.push({id,start,through});
      }
    }
  }
  return jobs;
}
function begin(now:Date): Plan {
  const window=initialHistory(now);
  const utcThrough=now.toISOString().slice(0,10);
  const remaining=tasks(window,utcThrough);
  return {window,utcThrough,remaining,total:remaining.length,skipped:[],updated:0,unchanged:0,completed:null};
}
function progress(p:Plan) {
  return {...p.window,total:p.total,done:p.total-p.remaining.length-p.skipped.length,
    issues:p.skipped.map(t=>({label:series[t.id],start:t.start,through:t.through,dates:t.retry??[],reason:t.reason??"sin detalle previo"})),
    pending:p.remaining.length,failed:[...new Set(p.skipped.map(job=>series[job.id]))],
    updated:p.updated,unchanged:p.unchanged,completed:p.completed};
}
export type Progress = ReturnType<typeof progress>;
export async function syncStatus(db:Firestore) {
  const doc=await stateRef(db).get();
  const plan=doc.get("plan") as Plan|undefined;
  return {report:(doc.get("report") as SyncReport|undefined) ?? null, progress:plan ? progress(plan) : null};
}

// Read counts and boundary dates only. Never download compressed samples to display coverage.
export async function coverage(db:Firestore) {
  const result = [];
  for (let i=0;i<ids.length;i+=4) {
    result.push(...await Promise.all(ids.slice(i,i+4).map(async id=>{
      const days=db.collection("health_history").doc(id).collection("days");
      const edge=async (dir:"asc"|"desc")=>(await days.orderBy("date",dir).limit(1).select("date").get()).docs[0]?.get("date") ?? null;
      const [first,last,count]=await Promise.all([edge("asc"),edge("desc"),days.count().get()]);
      return {id,label:series[id],first,last,days:count.data().count};
    })));
  }
  return result;
}
export type CoverageRow = Awaited<ReturnType<typeof coverage>>[number];

async function run(db:Firestore,getToken:()=>Promise<string>,now:Date,request:typeof fetch,history:boolean,telegram=false) {
  const ref=stateRef(db);
  const owner=randomUUID();
  const state=await db.runTransaction(async tx=>{
    const doc=(await tx.get(ref)).data();
    if(doc?.until>Date.now())throw Error("busy");
    const started=Date.now();
    if(telegram && started-(doc?.telegramStarted??0)<60000)throw Error("recent");
    tx.set(ref,{owner,until:started+180000,...(telegram?{telegramStarted:started}:{})},{merge:true});
    return doc;
  });
  const finish=async (patch:Record<string,unknown>)=>db.runTransaction(async tx=>{
    if((await tx.get(ref)).get("owner")!==owner)throw Error("busy");
    tx.update(ref,{...patch,owner:null,until:0});
  });
  try {
    const window=initialHistory(now);
    const report:SyncReport={completed:"",lastSuccess:state?.report?.lastSuccess??null,
      start:addDays(window.through,-6),through:window.through,updated:0,unchanged:0,missing:[],failed:[]};
    const plan:Plan=state?.plan??begin(now);
    if(history && plan.completed) {
      await finish({});
      return {report,progress:progress(plan)};
    }
    if(history && !plan.remaining.length){
      plan.remaining=plan.skipped.splice(0).map(task=>{
        if(!isolated.has(task.id)||task.retry||task.start===task.through)return task;
        const retry:string[]=[];
        for(let d=task.start;d<=task.through;d=addDays(d,1))retry.push(d);
        return {...task,retry};
      });
    }
    const queue=history?plan.remaining:tasks(report,now.toISOString().slice(0,10));
    const token=await getToken();
    const signal=AbortSignal.timeout(45000);
    const withData=new Set<Id>();
    const failures=new Set<Id>();
    let stop=false;
    let quota=false;
    // At most one week of work per authenticated request.
    let budget=queue.some(job=>job.retry)?6:ids.length+6;
    while(queue.length && budget>0 && !stop && !signal.aborted) {
      const batch=queue.splice(0,queue[0].id==="heart-rate"?1:Math.min(3,budget));
      budget-=batch.length;
      await Promise.all(batch.map(async task=>{
        const {id}=task;
        const retry=task.retry;
        const dates=retry ?? [task.start];
        const pending:string[]=[];
        let reason="";
        for(const start of dates){
          const through=retry ? start : task.through;
          if(stop || signal.aborted){
            pending.push(start);
            failures.add(id);
            continue;
          }
          try {
            const days=await loadSeries(id,token,start,through,signal,request);
            for(const [date,points] of days){
              if(signal.aborted)throw Error("Timeout");
              const result=await storeDay(db,{date,metric:id,points,startedAt:now,complete:true},{start,through});
              if(result==="stored")report.updated++;
              else if(result==="unchanged")report.unchanged++;
              else throw Error("Not committed");
              withData.add(id);
            }
          } catch(error) {
            const code=error instanceof Error?error.message:"";
            if(code==="429" || code==="401" || signal.aborted){
              stop=true;
              quota ||= code==="429";
            }
            pending.push(start);
            reason=fault(code);
            failures.add(id);
          }
        }
        if(history && pending.length){
          const failed={...task,reason,...(retry?{retry:pending}:{})};
          if(stop || signal.aborted)queue.unshift(failed);
          else plan.skipped.push(failed);
        }
      }));
    }
    if(history){
      plan.updated+=report.updated;
      plan.unchanged+=report.unchanged;
      if(!queue.length && !plan.skipped.length)plan.completed=new Date().toISOString();
      await finish({plan});
      return {report,progress:{...progress(plan),paused:stop||signal.aborted,quota}};
    }
    queue.forEach(job=>failures.add(job.id));
    report.missing=ids.filter(id=>!withData.has(id)&&!failures.has(id)).map(id=>series[id]);
    report.failed=[...failures].map(id=>series[id]);
    report.completed=new Date().toISOString();
    if(!report.failed.length && report.updated+report.unchanged>0)report.lastSuccess=report.completed;
    await finish({report});
    return {report,progress:null};
  } catch(error) {
    await finish({});
    throw error;
  }
}
export async function syncWeek(db:Firestore,getToken:()=>Promise<string>,now=new Date(),request=fetch){
  return (await run(db,getToken,now,request,false)).report;
}
export async function syncHistory(db:Firestore,getToken:()=>Promise<string>,now=new Date(),request=fetch){
  return (await run(db,getToken,now,request,true)).progress;
}

export async function syncTelegram(db:Firestore,getToken:()=>Promise<string>,now=new Date(),request=fetch){
  const {report}=await run(db,getToken,now,request,false,true);
  const time=new Intl.DateTimeFormat("es-CL",{timeZone:zone,hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(report.completed));
  const counts=report.updated+" registros actualizados · "+report.unchanged+" sin cambios";
  if(report.failed.length)return "Sincronización incompleta · "+time+"\n"+counts+"\nPendientes: "+report.failed.join(", ")+".";
  if(!report.updated && !report.unchanged)return "Google Health no devolvió registros para los últimos 7 días.";
  return "Terrier Health sincronizado · "+time+" (Santiago)\n"+counts+"\nUsa /salud para ver el resumen.";
}
