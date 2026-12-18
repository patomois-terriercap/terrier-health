import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { Firestore } from "@google-cloud/firestore";
import { createHash,randomBytes } from "node:crypto";
import { storeDay } from "../src/lib/health-history.ts";

const hooks=registerHooks({resolve(n,c,next){
  return next(["./dates","./health-history"].includes(n)?n+".ts":n,c);
}});
const {authorized,binding,answer,validQuery}=await import("../src/lib/chazz-health.ts");
hooks.deregister();
test("allowlist",()=>{
  assert(!validQuery("__proto__","hoy"));
  assert(!validQuery("resumen","ultimo"));
  assert(!validQuery("peso","todo"));
});
test("paired summaries from compressed days", {skip:!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST??"")},async t=>{
  const key=randomBytes(32).toString("hex");
  const db=new Firestore({projectId:"demo-chazz-"+key.slice(0,8)});
  t.after(()=>db.terminate());
  const digest=createHash("sha256").update(key).digest("hex");
  assert(!await authorized(db,key));
  await binding(db).set({digest});
  assert(await authorized(db,key));
  assert(!await authorized(db,digest));
  await binding(db).delete();
  assert(!await authorized(db,key));
  const query=(topic,period)=>answer(db,topic,period,new Date("2026-12-18T01:00Z"));
  const save=(metric,date,...values)=>storeDay(db,{metric,date,startedAt:new Date(),complete:true,
    points:values.map((value,i)=>({id:String(i),value}))});
  assert.match(await query("peso","ultimo"),/Aún no/);
  await save("weight","2026-10-05",{weightGrams:80100});
  assert.match(await query("peso","ultimo"),/05\/10\/2026 · Peso 80,1 kg/);
  assert.match(await query("peso","hoy"),/Sin datos/);
  await save("sleep","2026-12-17",{metadata:{nap:true},summary:{minutesAsleep:900}},
    {metadata:{mainSleep:true},summary:{minutesAsleep:"401",stagesSummary:[{type:"REM",minutes:"70"}]}});
  await save("steps","2026-12-17",{countSum:"0"});
  await save("distance","2026-12-17",{millimetersSum:"3450000"});
  assert.match(await query("resumen","hoy"),/6 h 41 min · REM 1 h 10 min\nPasos 0\nDistancia 3,45 km/);
  await save("exercise","2026-12-16",{displayName:"Pádel",activeDuration:"3600s",notes:"private"});
  assert.match(await query("entrenamiento","ayer"),/Pádel · 1 h 0 min/);
  assert.doesNotMatch(await query("entrenamiento","semana"),/private|13\/12/);
});
