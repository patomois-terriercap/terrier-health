import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { Firestore } from "@google-cloud/firestore";
import { initialHistory } from "../src/lib/health-coverage.ts";
import { readDay, storeDay } from "../src/lib/health-history.ts";

const local = /^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? "");
test("Firestore emulator: bounds, retries, corrections, missing days and blocks", {skip: !local}, async t => {
  const db = new Firestore({projectId:"demo-health-" + randomBytes(4).toString("hex")});
  t.after(() => db.terminate());
  const startedAt = new Date("2026-12-17T15:00Z");
  const range = initialHistory(startedAt);
  const day = {metric:"weight", date:range.start, startedAt, complete:true,
    points:[{id:"a",value:80},{id:"a",value:80}]};
  for (const metric of ["weight","sleep","heart-rate","daily-oxygen-saturation"]) {
    await assert.rejects(storeDay(db,{...day,metric,date:"2026-06-16"},range),/Outside/);
  }
  assert.equal(await storeDay(db,day,range),"stored");
  assert.equal(await storeDay(db,day,range),"unchanged");
  assert.equal(await storeDay(db,{...day,points:[]}),"skipped");
  assert.equal(await storeDay(db,{...day,complete:false}),"skipped");
  assert.deepEqual(await readDay(db,"weight",day.date),[day.points[0]]);
  assert.equal(await readDay(db,"weight","2026-06-18"),null);
  const newer = {...day,startedAt:new Date("2026-12-17T19:00Z"),points:[{id:"a",value:79}]};
  assert.equal(await storeDay(db,newer),"stored");
  assert.equal(await storeDay(db,day),"stale");
  assert.deepEqual(await readDay(db,"weight",day.date),newer.points);
  const large = {...day,metric:"heart-rate",points:[{id:"b",value:randomBytes(600000).toString("base64")}]};
  assert.equal(await storeDay(db,large,range),"stored");
  assert.deepEqual(await readDay(db,large.metric,large.date),large.points);
  const blocks = db.collection("health_history").doc(large.metric).collection("days").doc(day.date).collection("blocks");
  assert.equal((await blocks.get()).size,2);
  await storeDay(db,{...newer,metric:large.metric});
  assert.equal((await blocks.get()).size,1);
});
