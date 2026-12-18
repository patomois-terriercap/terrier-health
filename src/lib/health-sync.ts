import { randomUUID } from "node:crypto";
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
} satisfies Partial<Record<Metric,string>>;
type Id = keyof typeof series;
const ids = Object.keys(series) as Id[];
export const metricCount = ids.length;
const totals = new Set<Id>(["steps","distance","total-calories","active-zone-minutes"]);
const zone = "America/Santiago";
const localDay = (d: Date) => new Intl.DateTimeFormat("sv-SE",{timeZone:zone}).format(d);
type Civil = { year?: number; month?: number; day?: number };
type Value = {
  date?: Civil;
  interval?: { civilStartTime?: {date?:Civil}; civilEndTime?: {date?:Civil}; startTime?:string; endTime?:string };
  sampleTime?: { civilTime?: {date?:Civil}; physicalTime?: string };
};
function asCivil(day: string) {
  const [year,month,date] = day.split("-").map(Number);
  return {date:{year,month,day:date}};
}

async function loadSeries(id: Id, token: string, now: Date, signal: AbortSignal, request: typeof fetch) {
  const through = id === "daily-oxygen-saturation" ? now.toISOString().slice(0,10) : localDay(now);
  const start = addDays(through,-6);
  const end = addDays(through,1);
  const total = totals.has(id);
  const suffix = id === "sleep" ? "interval.civil_end_time" : id === "exercise" ?
    "interval.civil_start_time" : id === "weight" ? "sample_time.civil_time" : "date";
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
      url.searchParams.set("filter",field + ' >= "' + start + '" AND ' + field + ' < "' + end + '"');
      url.searchParams.set("pageSize","25");
      if (cursor) url.searchParams.set("pageToken",cursor);
    }
    const response = await request(url,init);
    if (!response.ok) throw new Error(String(response.status));
    const body = await response.json();
    const rows = body[total ? "rollupDataPoints" : "dataPoints"] ?? [];
    if (!Array.isArray(rows)) throw Error("Invalid page");
    for (const row of rows) {
      const value: Value = row[key];
      if (!value || typeof value !== "object") throw Error("Missing metric");
      const stamp = id === "sleep" ? value.interval?.endTime :
        id === "weight" ? value.sampleTime?.physicalTime : value.interval?.startTime;
      const date = civilDate(total ? row.civilStartTime?.date :
        id === "sleep" ? value.interval?.civilEndTime?.date :
        id === "exercise" ? value.interval?.civilStartTime?.date :
        id === "weight" ? value.sampleTime?.civilTime?.date : value.date) ||
        (stamp && localDay(new Date(stamp)));
      if (!date || date < start || date >= end) throw Error("Unexpected date");
      const points = days.get(date) ?? [];
      const pointId = total ? date : row.name || stamp || date;
      points.push({id:pointId,value});
      days.set(date,points);
    }
    cursor = body.nextPageToken;
    if (cursor) {
      if (typeof cursor !== "string" || seen.has(cursor) || seen.size >= 19) throw Error("Incomplete");
      seen.add(cursor);
    }
  } while (cursor);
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

export async function syncWeek(db: Firestore, getToken: () => Promise<string>, now = new Date(), request = fetch) {
  const ref = stateRef(db);
  const owner = randomUUID();
  const previous = await db.runTransaction(async tx => {
    const state = (await tx.get(ref)).data();
    if (state?.until > Date.now()) throw Error("busy");
    tx.set(ref,{owner,until:Date.now()+180000},{merge:true});
    return state?.report?.lastSuccess ?? null;
  });
  try {
    const token = await getToken();
    const signal = AbortSignal.timeout(45000);
    const window = initialHistory(now);
    const report: SyncReport = {
      completed:"", lastSuccess:previous, start:addDays(window.through,-6), through:window.through,
      updated:0, unchanged:0, missing:[], failed:[],
    };
    let stopped = false;
    for (let i=0;i<ids.length;i+=3) {
      await Promise.all(ids.slice(i,i+3).map(async id => {
        try {
          if (stopped || signal.aborted) throw Error("Skipped");
          const days = await loadSeries(id,token,now,signal,request);
          if (!days.size) report.missing.push(series[id]);
          for (const [date,points] of days) {
            if (signal.aborted) throw Error("Timeout");
            const result = await storeDay(db,{date,metric:id,points,startedAt:now,complete:true},
              id === "daily-oxygen-saturation" ? undefined : window);
            if (result === "stored") report.updated++;
            else if (result === "unchanged") report.unchanged++;
            else throw Error("Not committed");
          }
        } catch (error) {
          if (error instanceof Error && ["401","429"].includes(error.message)) stopped = true;
          report.failed.push(series[id]);
        }
      }));
    }
    report.completed = new Date().toISOString();
    if (!report.failed.length && report.updated + report.unchanged > 0) report.lastSuccess = report.completed;
    await db.runTransaction(async tx => {
      if ((await tx.get(ref)).get("owner") !== owner) throw Error("busy");
      tx.update(ref,{report,until:0,owner:null});
    });
    return report;
  } catch (error) {
    await db.runTransaction(async tx => {
      if ((await tx.get(ref)).get("owner") === owner) tx.update(ref,{until:0,owner:null});
    });
    throw error;
  }
}
