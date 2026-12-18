import Dashboard from "./dashboard";
import ChazzPanel from "./chazz-panel";
import TerrierNavigation from "@/components/terrier-navigation";
import { requirePortalSession } from "@/lib/portal-session";
import { getDatabase } from "@/lib/firestore";
import { syncStatus, metricCount } from "@/lib/health-sync";
import Coverage from "../diagnostico/coverage";
import SyncPanel from "./sync-panel";

export default async function HealthPage() {
  await requirePortalSession();
  return <>
    <TerrierNavigation area="health" currentPath="/health" />
    <Dashboard><Configuration /></Dashboard>
  </>;
}
async function Configuration(){
  const state = await Promise.resolve().then(() => syncStatus(getDatabase())).catch(() => undefined);
  return <>
    <div className="mx-auto max-w-4xl">
        <SyncPanel initial={state?.report} progress={state?.progress} count={metricCount} />
        <ChazzPanel />
        <details className="mt-5 rounded-3xl border border-line bg-surface p-6">
          <summary className="cursor-pointer font-medium">Diagnóstico de Google Health</summary>
          <Coverage embedded />
        </details>
      </div>

  </>;
}
