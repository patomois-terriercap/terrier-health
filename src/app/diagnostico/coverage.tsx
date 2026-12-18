"use client";

import Link from "next/link";
import { useState } from "react";
import type { checkCoverage } from "@/lib/health-coverage";

type Report = Awaited<ReturnType<typeof checkCoverage>>;

export default function Coverage({ embedded = false }: { embedded?: boolean } = {}) {
  const [report, setReport] = useState<Report>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function run() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/health-coverage", {
        method: "POST", headers: { "X-Terrier-Check": "coverage" },
      });
      if (!response.ok) {
        setMessage(response.status === 401 ? "Vuelve a iniciar sesión en Terrier." :
          "No pudimos consultar Google Health. Revisa la conexión en Salud. Código " + response.status);
        return;
      }
      const result: Report = await response.json();
      if (!Array.isArray(result?.rows)) throw new Error();
      setReport(result);
    } catch {
      setMessage("No se recibió el informe. Revisa tu conexión e intenta nuevamente.");
    } finally {
      setBusy(false);
    }
  }

  const groups = report && [
    { label: "Con registros", rows: report.rows.filter(r => r.status === "present") },
    { label: "Sin registros en el período", rows: report.rows.filter(r => r.status === "empty") },
    { label: "Por verificar", rows: report.rows.filter(r => !["present","empty"].includes(r.status)) },
  ];
  const summary = report && groups && [
    "Google Health · 14 días completos desde " + report.local.start + " (SpO₂ diaria desde " + report.oxygenUtc.start + " UTC)",
    "Peso · 6 meses calendario desde " + report.weight.start,
    report.sleepFields.length ? "Sueño · Campos observados en la muestra: " + report.sleepFields.join(", ") : "",
    ...groups.map(g => g.label + " (" + g.rows.length + ")\n" +
      g.rows.map(r => r.id + (g === groups[2] ? " [" + r.status + "]" : "")).join(", ")),
  ].join("\n\n");

  return <div lang="es" className={embedded ? "" : "mx-auto max-w-3xl px-5 py-12"}>
    {!embedded && <Link href="/" className="text-sm underline">← Volver a Salud</Link>}
    <section className="mt-8 rounded-3xl bg-[var(--surface)] p-6 shadow-sm">
      <p className="text-xs font-semibold tracking-widest text-[var(--good)]">TERRIER HEALTH</p>
      <h2 className="my-3 text-3xl font-semibold">Cobertura de Google Health</h2>
      <p className="mb-5 text-[var(--text-secondary)]">Revisa 39 tipos de datos de los últimos 14 días completos, salvo el peso, que se revisa en los últimos 6 meses calendario hasta ayer. El informe solo muestra disponibilidad. Una categoría vacía puede tener datos más antiguos.</p>
      {!report && <button disabled={busy} onClick={run} className="rounded-full bg-[var(--ink)] px-5 py-3 text-[var(--ink-contrast)] disabled:opacity-60">
        {busy ? "Consultando Google Health…" : "Comprobar cobertura"}
      </button>}
      {report && groups && summary && <>
        <div className="grid gap-2 sm:grid-cols-3">{groups.map(g =>
          <div key={g.label} className="rounded-xl bg-[var(--surface-2)] p-4">
            <strong className="block text-3xl">{g.rows.length}</strong>{g.label}
          </div>)}</div>
        <button className="my-5 rounded-full bg-[var(--ink)] px-5 py-3 text-[var(--ink-contrast)]" onClick={async () => {
          try { await navigator.clipboard.writeText(summary); setMessage("Informe copiado."); }
          catch { setMessage("Selecciona y copia el informe del recuadro."); }
        }}>Copiar informe</button>
        <textarea aria-label="Informe de cobertura" className="w-full rounded-xl border border-[var(--line)] p-3 text-sm" readOnly rows={12} value={summary} onFocus={e => e.target.select()} />
      </>}
      <p role="status" className="mt-3 text-sm">{message}</p>
    </section>
  </div>;
}
