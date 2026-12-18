import Link from "next/link";
import ChazzPanel from "./chazz-panel";
import TerrierNavigation from "@/components/terrier-navigation";
import { requirePortalSession } from "@/lib/portal-session";
import { getDatabase } from "@/lib/firestore";
import { syncStatus, metricCount } from "@/lib/health-sync";
import Coverage from "../diagnostico/coverage";
import SyncPanel from "./sync-panel";

export default async function HealthPage() {
  await requirePortalSession();
  const state = await Promise.resolve().then(() => syncStatus(getDatabase())).catch(() => undefined);
  return <>
    <TerrierNavigation area="health" currentPath="/health" />
    <main lang="es" className="px-4 pt-24 pb-12 md:ml-[240px] md:px-10 md:pt-12">
      <div className="mx-auto max-w-4xl">
        <p className="text-xs font-semibold tracking-[0.18em] text-muted">CORTEX</p>
        <h1 className="mb-7 mt-1 text-4xl font-semibold tracking-tight">Health</h1>
        <Link className="mb-5 inline-flex items-center gap-2 rounded-full border border-line px-5 py-3 text-sm font-medium" href="/health/preview">Ver nuevo dashboard · Demo ↗</Link>
        <SyncPanel initial={state?.report} progress={state?.progress} count={metricCount} />
        <ChazzPanel />
        <details className="mt-5 rounded-3xl border border-line bg-surface p-6">
          <summary className="cursor-pointer font-medium">Diagnóstico de Google Health</summary>
          <Coverage embedded />
        </details>
      </div>
    </main>
  </>;
}
