// https://developers.google.com/health/data-types
// Only the read scopes already requested by Terrier. No patient values leave this module.
const kinds = {
  "active-energy-burned": "interval",
  "active-minutes": "interval",
  "active-zone-minutes": "interval",
  "activity-level": "interval",
  "altitude": "interval",
  "blood-glucose": "sample",
  "body-fat": "sample",
  "calories-in-heart-rate-zone": "rollup",
  "core-body-temperature": "sample",
  "daily-heart-rate-variability": "daily",
  "daily-heart-rate-zones": "daily",
  "daily-oxygen-saturation": "daily",
  "daily-respiratory-rate": "daily",
  "daily-resting-heart-rate": "daily",
  "daily-sleep-temperature-derivations": "daily",
  "daily-vo2-max": "daily",
  "distance": "interval",
  "exercise": "session",
  "floors": "rollup",
  "heart-rate": "sample",
  "heart-rate-notification": "interval",
  "heart-rate-variability": "sample",
  "height": "sample",
  "oxygen-saturation": "sample",
  "respiratory-rate-sleep-summary": "sample",
  "run-vo2-max": "sample",
  "running-vertical-oscillation": "sample",
  "sedentary-period": "interval",
  "skin-temperature-sensors": "sample",
  "sleep": "session",
  "speed": "sample",
  "step-cadence": "sample",
  "steps": "interval",
  "stride-length": "sample",
  "swim-lengths-data": "interval",
  "time-in-heart-rate-zone": "interval",
  "total-calories": "rollup",
  "vo2-max": "sample",
  "weight": "sample",
} as const;

export type Metric = keyof typeof kinds;
// https://developers.google.com/health/reference/rest/v4beta/users.dataTypes.dataPoints
const beta = new Set<Metric>([
  "heart-rate-notification", "running-vertical-oscillation", "skin-temperature-sensors",
  "speed", "step-cadence", "stride-length",
]);

type SleepRecord = {
  interval?: { startTime?: string; endTime?: string };
  metadata?: { nap?: boolean };
  stages?: { type?: string }[];
  summary?: { minutesAsleep?: string; minutesAwake?: string; stagesSummary?: { type?: string }[] };
};

function inspectSleep(s: SleepRecord, fields: Set<string>) {
  if (s.interval?.startTime && s.interval.endTime) fields.add("horarios");
  if (s.summary?.minutesAsleep != null) fields.add("duración");
  if (s.summary?.minutesAwake != null) fields.add("tiempo despierto");
  if (s.metadata?.nap) fields.add("siestas");
  const stages = [...(s.stages ?? []), ...(s.summary?.stagesSummary ?? [])];
  for (const [key, label] of Object.entries({ DEEP: "profundo", LIGHT: "ligero", REM: "REM", AWAKE: "vigilia" })) {
    if (stages.some(stage => stage.type === key)) fields.add(label);
  }
}

const existing = new Set(["steps", "distance", "total-calories", "active-zone-minutes",
  "daily-resting-heart-rate", "sleep", "exercise"]);

function civil(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return { date: { year, month, day } };
}

function windowDates(now: Date, timeZone: string, days = 14) {
  const end = new Intl.DateTimeFormat("sv-SE", {
    year: "numeric", month: "2-digit", day: "2-digit", timeZone,
  }).format(now);
  const start = new Date(Date.parse(end + "T00:00:00Z") - days * 86400000);
  return { start: start.toISOString().slice(0, 10), endExclusive: end };
}

// A single inclusive calendar range for the initial import, including today.
// Days without observations are never synthesized. This is not a retention policy.
export function initialHistory(now = new Date()) {
  const today = windowDates(now, "America/Santiago").endExclusive;
  const [year, month, day] = today.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month - 6, 0)).getUTCDate();
  const start = new Date(Date.UTC(year, month - 7, Math.min(day, lastDay)));
  return { start: start.toISOString().slice(0, 10), through: today };
}

export async function checkCoverage(token: string, now = new Date(), request = fetch) {
  const local = windowDates(now, "America/Santiago");
  const utc = windowDates(now, "UTC");
  const weight = { start: initialHistory(now).start, endExclusive: local.endExclusive };
  const sleepFields = new Set<string>();
  const deadline = AbortSignal.timeout(25000);
  let stop = false;

  async function probe(id: Metric) {
    if (stop || deadline.aborted) return "skipped";
    const { start, endExclusive } = id === "daily-oxygen-saturation" ? utc : id === "weight" ? weight : local;
    const kind = kinds[id];
    const version = beta.has(id) ? "v4beta" : "v4";
    const url = new URL(`https://health.googleapis.com/${version}/users/me/dataTypes/${id}/dataPoints`);
    const init: RequestInit = {
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      cache: "no-store", redirect: "error",
      signal: AbortSignal.any([deadline, AbortSignal.timeout(5000)]),
    };
    if (kind === "rollup") {
      url.pathname += ":dailyRollUp";
      init.method = "POST";
      init.body = JSON.stringify({
        range: { start: civil(start), end: civil(endExclusive) }, windowSizeDays: 1,
      });
    } else {
      const key = kind === "daily" ? "date" : kind === "sample" ? "sample_time.civil_time"
        : id === "sleep" ? "interval.civil_end_time" : "interval.civil_start_time";
      const field = id.replaceAll("-", "_") + "." + key;
      url.searchParams.set("filter", `${field} >= "${start}" AND ${field} < "${endExclusive}"`);
      url.searchParams.set("pageSize", id === "heart-rate" ? "100" : "25");
    }
    try {
      const seen = new Set<string>();
      let unexpected = false;
      const key = id.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());
      for (let page = 0; page < 4; page++) {
        if (stop || deadline.aborted) return "skipped";
        const res = await request(new URL(url), init);
        if (res.status === 401 || res.status === 429) stop = true;
        if (!res.ok) return "http_" + res.status;
        const body = await res.json();
        if (!body || typeof body !== "object" || Array.isArray(body)) return "invalid";
        const rows = body[kind === "rollup" ? "rollupDataPoints" : "dataPoints"] ?? [];
        if (!Array.isArray(rows)) return "invalid";
        if (rows.some(row => row?.[key] != null)) {
          if (id === "sleep") {
            for (const row of rows) if (row?.sleep) inspectSleep(row.sleep, sleepFields);
          }
          return "present";
        }
        unexpected ||= rows.length > 0;
        const next = body.nextPageToken;
        if (!next) return unexpected ? "inconclusive" : "empty";
        if (typeof next !== "string" || seen.has(next) || kind === "rollup") return "inconclusive";
        seen.add(next);
        url.searchParams.set("pageToken", next);
      }
      return "inconclusive";
    } catch {
      return init.signal?.aborted ? "timeout" : "failed";
    }
  }

  const ids = Object.keys(kinds) as Metric[];
  const rows = [];
  for (let i = 0; i < ids.length; i += 3) {
    rows.push(...await Promise.all(ids.slice(i, i + 3).map(async id => ({
      id, existing: existing.has(id), status: await probe(id),
    }))));
  }
  return { local, oxygenUtc: utc, weight, sleepFields: [...sleepFields], rows };
}
