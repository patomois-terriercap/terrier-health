"use client";

import { useState } from "react";
import HistoryPanel from "./history-panel";
import type { SyncReport, Progress } from "@/lib/health-sync";

function format(iso:string) {
  return new Intl.DateTimeFormat("es-CL",{timeZone:"America/Santiago",day:"numeric",month:"short",
    year:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(iso));
}

export default function SyncPanel({initial,count,progress}:{progress:Progress|null|undefined;initial:SyncReport|null|undefined;count:number}) {
  const [report,setReport] = useState(initial);
  const [importing,setImporting] = useState(false);
  const [revision,setRevision] = useState(0);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  async function sync() {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/health-sync",{method:"POST",headers:{"X-Terrier-Sync":"week"}});
      if (res.status === 401) return setError("Vuelve a iniciar sesión en Terrier.");
      if (res.status === 409) return setError("Ya hay una sincronización en curso. Actualiza la página en unos minutos.");
      if (!res.ok) throw Error();
      const data = await res.json();
      if (!data.completed || !Array.isArray(data.failed)) throw Error();
      setReport(data);
      setRevision(n=>n+1);
    } catch {
      setError("No se pudo confirmar la sincronización. Revisa la conexión de Google Health en Salud.");
    } finally { setBusy(false); }
  }
  return <>
  <section className="overflow-hidden rounded-3xl border border-line bg-surface shadow-sm">
    <div className="flex flex-wrap items-center justify-between gap-6 p-6 sm:p-8">
      <div>
        <div className="mb-4 flex items-center gap-2 text-sm font-medium text-secondary">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-good" aria-hidden><path d="M2 12h5l3-9 4 18 3-9h5"/></svg>
          Fitbit · Google Health
        </div>
        <h2 className="text-2xl font-semibold tracking-tight">Últimos 7 días</h2>
        <p className="mt-1 text-sm text-secondary">{count} indicadores de sueño, actividad, recuperación y peso.</p>
      </div>
      <button onClick={sync} disabled={busy || importing} className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-ink px-6 text-sm font-semibold text-ink-contrast disabled:opacity-60 sm:w-auto">
        <svg aria-hidden className={busy?"animate-spin":""} width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M20 10a8 8 0 0 0-14-4L3 9m0-5v5h5M4 14a8 8 0 0 0 14 4l3-3m0 5v-5h-5"/></svg>
        {busy?"Sincronizando…":"Sincronizar ahora"}
      </button>
    </div>
    <div role="status" className="space-y-2 border-t border-line bg-[var(--surface-2)] px-6 py-5 text-sm sm:px-8">
      {error && <p>{error}</p>}
      {report === undefined ? <p>No se pudo leer el estado de Firestore.</p> :
        !report ? <p className="text-secondary">La primera sincronización guardará los datos disponibles en Firestore.</p> :
        <>
          <p className="font-semibold">{report.failed.length ? "Sincronización incompleta" :
            report.updated + report.unchanged ? "Sincronización completada" : "Sin registros disponibles"}</p>
          <p className="text-secondary">{format(report.completed)}</p>
          <dl className="grid grid-cols-2 gap-2 py-2">
            <div><dt className="text-secondary">Actualizados</dt><dd className="text-2xl font-semibold tabular-nums">{report.updated}</dd></div>
            <div><dt className="text-secondary">Sin cambios</dt><dd className="text-2xl font-semibold tabular-nums">{report.unchanged}</dd></div>
          </dl>
          {!!report.missing.length && <p className="text-secondary">Sin datos en el período · {report.missing.join(", ")}</p>}
          {!!report.failed.length && <p>Por reintentar · {report.failed.join(", ")}</p>}
          {report.lastSuccess && report.lastSuccess !== report.completed && <p>Última sincronización completa · {format(report.lastSuccess)}</p>}
        </>}
    </div>
  </section>
  <HistoryPanel revision={revision} initial={progress} weekBusy={busy} running={importing} setRunning={setImporting}/>
  </>;
}
