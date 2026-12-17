import { test } from "node:test";
import assert from "node:assert/strict";
import { checkCoverage } from "../src/lib/health-coverage.ts";

const date = new Date("2026-12-18T01:00:00Z");

test("39 bounded requests, 7 existing, local and UTC dates, no private fields", async () => {
  const urls = new Map();
  let active = 0, peak = 0;
  const report = await checkCoverage("secret", date, async (url, init) => {
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setTimeout(resolve, 1));
    active--;
    const id = url.pathname.split("/").at(-2);
    urls.set(id, url.searchParams);
    const rollup = init.method === "POST";
    if (rollup) assert.equal(JSON.parse(init.body).windowSizeDays, 1);
    else assert.equal(url.searchParams.get("pageSize"), "1");
    const key = id.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    return Response.json({ [rollup ? "rollupDataPoints" : "dataPoints"]: [{[key]: { value: "secret" }}] });
  });
  assert.equal(peak, 3);
  assert.equal(urls.size, 39);
  assert.equal(report.rows.filter(r => r.existing).length, 7);
  assert.equal(report.rows.filter(r => r.status === "present").length, 39);
  assert.equal(report.local.start, "2026-12-03");
  assert.equal(report.oxygenUtc.endExclusive, "2026-12-18");
  assert.match(urls.get("daily-oxygen-saturation").get("filter"), /daily_oxygen_saturation.date < "2026-12-18"/);
  assert.match(urls.get("heart-rate").get("filter"), /heart_rate.sample_time.civil_time/);
  assert.match(urls.get("sleep").get("filter"), /sleep.interval.civil_end_time/);
  assert.ok(!JSON.stringify(report).includes("secret"));
});

test("empty, partial, denied and failed are distinct", async () => {
  let n = 0;
  const result = await checkCoverage("secret", date, async () => {
    switch (++n) {
      case 1: return Response.json({});
      case 2: return Response.json({nextPageToken: "secret"});
      case 3: return new Response("secret", {status: 403});
      default: throw Error("secret");
    }
  });
  assert.deepEqual(result.rows.slice(0,4).map(r => r.status), ["empty","inconclusive","http_403","failed"]);
  assert.ok(!JSON.stringify(result).includes("secret"));
});

for (const status of [401, 429]) {
  test("stops after current batch on " + status, async () => {
    let n = 0;
    const result = await checkCoverage("secret", date, async () => {
      n++;
      return new Response(null, {status});
    });
    assert.equal(n, 3);
    assert.equal(result.rows.filter(r => r.status === "skipped").length, 36);
  });
}
