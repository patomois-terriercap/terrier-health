"use client";

import { useEffect, useRef, useState } from "react";
import type { Progress, CoverageRow } from "@/lib/health-sync";

const short = (iso:string|null) => iso ? iso.slice(8)+"."+iso.slice(5,7)+"."+iso.slice(2,4) : "—";

async function post(mode:"history"|"coverage") {
  const res=await fetch("/api/health-sync",{method:"POST",headers:{"X-Terrier-Sync":mode}});
  if(res.status===409)throw Error("Hay una sincronización en curso. Espera a que termine antes de reanudar.");
  if(res.status===401)throw Error("Vuelve a iniciar sesión para continuar.");
  if(!res.ok)throw Error("No se pudo completar la consulta. Inténtalo nuevamente.");
  return res.json();
}

export default function HistoryPanel({revision,initial,weekBusy,running,setRunning}:{
  revision:number;
  initial:Progress|null|undefined;weekBusy:boolean;running:boolean;setRunning:(value:boolean)=>void
}) {
  const [progress,setProgress]=useState(initial);
  const [note,setNote]=useState("");
  const [snapshot,setSnapshot]=useState<{revision:number;data:CoverageRow[]}>();
  const rows=snapshot?.revision===revision?snapshot.data:undefined;
  const [loading,setLoading]=useState(false);
  const pause=useRef(false);
  useEffect(()=>()=>{pause.current=true;},[]);
  const percent=progress?Math.floor(progress.done*100/progress.total):0;

  async function showCoverage(){
    setLoading(true);
    try {
      const data=await post("coverage");
      if(!Array.isArray(data))throw Error();
      setSnapshot({data,revision});
    } catch {setNote("No se pudo leer la cobertura. Vuelve a consultarla.");}
    finally { setLoading(false); }
  }

  async function start(){
    pause.current=false;
    setRunning(true);
    setSnapshot(undefined);
    setNote("");
    try {
      while(!pause.current) {
        const data:Progress & {paused?:boolean;quota?:boolean}=await post("history");
        if(!data?.total || !Array.isArray(data.failed))throw Error("Respuesta incompleta. Puedes reanudar la importación.");
        setProgress(data);
        if(data.completed){setNote("");await showCoverage();break;}
        if(data.quota){setNote("Google limitó las consultas. Espera unos minutos antes de reanudar.");break;}
        if(data.paused){setNote("Se pausó la descarga. Puedes reanudar desde el último bloque guardado.");break;}
        if(!data.pending){setNote("Quedan consultas pendientes. Al reintentar se procesan solo esas consultas.");break;}
        if(pause.current)setNote("Importación en pausa. Se guardó el progreso.");
      }
    } catch(error) {
      setNote(error instanceof Error && !(error instanceof TypeError) ? error.message :
        "Se interrumpió la conexión. Puedes reanudar desde el último bloque guardado.");
    } finally { setRunning(false); }
  }
  return <section className="mt-5 rounded-3xl border border-line bg-surface p-5 shadow-sm sm:p-8">
    <h2 className="text-2xl font-semibold tracking-tight">Histórico de 6 meses</h2>
    <p className="mt-2 text-sm text-secondary">{progress ?
      short(progress.start)+" – "+short(progress.through)+" · "+(progress.completed?"Importación completa":"De más reciente a más antiguo") :
      "Incluye los 25 indicadores y las muestras individuales del pulso."}</p>
    {!progress?.completed && <p className="mt-2 text-sm text-secondary">Mantén esta pestaña abierta durante la carga. Si la cierras, podrás reanudarla aquí.</p>}
    {progress && <>
      <div className="mt-5 flex justify-between text-sm font-medium tabular-nums"><span>{progress.done} de {progress.total} tareas</span><span>{percent}%</span></div>
      <progress aria-label="Importación histórica" value={progress.done} max={progress.total} className="mt-2 block h-2 w-full accent-emerald-600"/>
      <p className="mt-3 text-sm">Registros diarios actualizados · {progress.updated}</p>
      {!!progress.failed.length && <p className="mt-2 text-sm text-secondary">Por reintentar · {progress.failed.join(", ")}</p>}
      {!!progress.issues?.length && <details className="mt-3 text-sm">
        <summary className="cursor-pointer">Detalle de pendientes ({progress.issues.length})</summary>
        <ul className="mt-2 space-y-2">{progress.issues.map(t=>
          <li key={t.label+t.start}>{t.label} · {t.dates.length ? t.dates.map(short).join(", ") : short(t.start)+" – "+short(t.through)} · {t.reason}</li>
        )}</ul>
      </details>}
    </>}
    <div className="mt-5 flex flex-wrap gap-3">
      {!progress?.completed && <button disabled={weekBusy||loading} className="w-full cursor-pointer rounded-full bg-ink px-5 py-3 text-sm font-semibold text-ink-contrast disabled:opacity-50 sm:w-auto"
        onClick={()=>{if(running){pause.current=true;setNote("Pausando al terminar este bloque…");}else void start();}}>
        {running?"Pausar importación":progress?"Reanudar importación":"Importar 6 meses"}
      </button>}
      <button disabled={running||loading||weekBusy} className="w-full cursor-pointer rounded-full border border-line px-5 py-3 text-sm font-medium disabled:opacity-50 sm:w-auto" onClick={()=>{setNote("");void showCoverage();}}>
        {loading?"Consultando…":rows?"Actualizar cobertura":"Ver cobertura guardada"}
      </button>
    </div>
    <p role="status" className="mt-3 text-sm">{note}</p>
    {rows && <div className="mt-5">
      <h3 className="font-semibold">Cobertura en Firestore</h3>
      <p className="my-2 text-xs text-secondary">Días con registros por indicador. La SpO₂ diaria usa fechas UTC.</p>
      <table className="w-full table-fixed text-right text-xs tabular-nums sm:text-sm">
        <thead><tr><th className="w-[38%] py-3 text-left">Indicador</th><th>Inicio</th><th>Último</th><th className="w-[13%]">Días</th></tr></thead>
        <tbody>{rows.map(row=><tr key={row.id} className="border-t border-line">
          <th className="break-words py-3 pr-2 text-left font-medium">{row.label}</th>
          <td>{short(row.first)}</td><td>{short(row.last)}</td><td>{row.days}</td>
        </tr>)}</tbody>
      </table>
    </div>}
  </section>;
}
