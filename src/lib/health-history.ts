import { createHash } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import type { Firestore } from "@google-cloud/firestore";
import type { Metric, initialHistory } from "./health-coverage";

type Window = ReturnType<typeof initialHistory>;
type Observation = { id: string; value: unknown };
type Snapshot = {
  metric: Metric;
  date: string;
  startedAt: Date;
  complete: boolean;
  points: Observation[];
};

const chunkSize = 512 * 1024;
function digest(bytes: Buffer) {
  return createHash("sha256").update(bytes).digest("hex");
}

function dayRef(db: Firestore, metric: Metric, date: string) {
  if (!/^[a-z][a-z0-9-]+$/.test(metric) || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      new Date(date).toISOString().slice(0, 10) !== date) throw Error("Invalid history key");
  return db.collection("health_history").doc(metric).collection("days").doc(date);
}

// Caller supplies a full, paginated day for the single linked Google Health account.
// Never pass a delta, credential, or raw API envelope as an observation.
export async function storeDay(db: Firestore, input: Snapshot, initial?: Window) {
  const { metric, date, startedAt, points } = input;
  const ref = dayRef(db, metric, date);
  if (initial && (date < initial.start || date > initial.through)) throw Error("Outside initial window");
  if (!input.complete || !points.length) return "skipped";
  const byId = new Map<string, Observation>();
  for (const { id, value } of points) {
    if (!id || value == null) throw Error("Invalid observation");
    const prior = byId.get(id);
    if (prior && JSON.stringify(prior.value) !== JSON.stringify(value)) throw Error("Conflicting observations");
    byId.set(id, { id, value });
  }
  const ordered = [...byId.values()].sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const bytes = gzipSync(JSON.stringify(ordered, (_, v) => {
    if (v === undefined || (typeof v === "number" && !Number.isFinite(v))) throw Error("Invalid value");
    return v;
  }));
  const hash = digest(bytes);
  const parts = Math.ceil(bytes.length / chunkSize);
  if (parts > 8) throw Error("Daily payload too large");
  return db.runTransaction(async tx => {
    const previous = (await tx.get(ref)).data();
    if (previous?.startedAt.toMillis() > startedAt.getTime()) return "stale";
    if (previous?.hash === hash) return "unchanged";
    const part = (i: number) => ref.collection("blocks").doc(String(i));
    for (let i = 0; i < parts; i++) {
      tx.set(part(i), { bytes: bytes.subarray(i * chunkSize, (i + 1) * chunkSize) });
    }
    for (let i = parts; i < (previous?.parts ?? 0); i++) tx.delete(part(i));
    tx.set(ref, { date, metric, startedAt, hash, parts, count: ordered.length, version: 1 });
    return "stored";
  });
}

export async function readDay(db: Firestore, metric: Metric, date: string): Promise<Observation[] | null> {
  const ref = dayRef(db, metric, date);
  return db.runTransaction(async tx => {
    const meta = (await tx.get(ref)).data();
    if (!meta) return null;
    const blocks = await tx.getAll(...Array.from({ length: meta.parts },
      (_, i) => ref.collection("blocks").doc(String(i))));
    const bytes = Buffer.concat(blocks.map(b => b.get("bytes")));
    if (digest(bytes) !== meta.hash) throw Error("Invalid history block");
    return JSON.parse(gunzipSync(bytes).toString("utf8"));
  }, { readOnly: true });
}
