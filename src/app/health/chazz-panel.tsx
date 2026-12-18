"use client";
import { useState } from "react";

export default function ChazzPanel(){
  const [sleep,setSleep]=useState("");
  const [code,setCode]=useState("");
  const [linked,setLinked]=useState<boolean>();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  async function run(action:"link"|"remove"|"status"|"sleep"){
    setBusy(true);
    setError(false);
    try{
      const r=await fetch("/api/chazz-health",{method:"POST",headers:{
        "x-terrier-binding":action,...(action==="link"?{"x-chazz-digest":code.trim()}:{})
      }});
      if(!r.ok)throw Error();
      if(action==="sleep"){setSleep((await r.json()).answer);return;}
      setLinked((await r.json()).linked);
      setCode("");
    }catch{setError(true);}
    finally{setBusy(false);}
  }
  return <details className="mt-5 rounded-3xl border border-line bg-surface p-6"
    onToggle={e=>{if(e.currentTarget.open)void run("status");}}>
    <summary className="cursor-pointer font-medium">Chazz · Telegram</summary>
    <p className="my-4 text-sm text-muted">Consulta tus resúmenes con /salud. Usa /salud actualizar para sincronizar los últimos 7 días desde Google Health.</p>
    {linked===true?<><p className="mb-3">Chazz vinculado</p>
      <button className="underline" disabled={busy} onClick={()=>run("remove")}>Revocar acceso</button></>:
    linked===false?<><p>Envía /salud vincular a tu bot privado. Pega aquí solo el código que te entregue tu propio Chazz.</p>
      <input aria-label="Código de Chazz" className="my-4 w-full rounded-xl border border-line bg-transparent p-3" autoComplete="off" autoCapitalize="none" spellCheck={false}
        value={code} placeholder="Código de vinculación" onChange={e=>setCode(e.target.value)}/>
      <button className="rounded-full bg-white px-5 py-3 text-black disabled:opacity-50" disabled={busy||!/^[a-f0-9]{64}$/.test(code.trim())} onClick={()=>run("link")}>Vincular Chazz</button></>:null}
    <div className="mt-5 border-t border-line pt-4">
      <button className="font-medium underline" disabled={busy} onClick={()=>run("sleep")}>Ver sueño de hoy en Firestore</button>
      {sleep && <p className="mt-3 whitespace-pre-line text-sm leading-6">{sleep}</p>}
    </div>
    <p role="status">{busy?"Consultando…":error?"No se pudo confirmar el estado. Recarga la página.":""}</p>
  </details>;
}
