"use client";
import { useState, useRef } from "react";
import {MoonStars,Heartbeat,Pulse,Sneaker,PersonSimpleRun,PersonSimpleWalk,Barbell,Bicycle,TennisBall,ArrowUpRight,ArrowLeft,CaretRight,X,Sun,CalendarBlank,Clock,Fire} from "@phosphor-icons/react";
import Link from "next/link";
import s from "./view.module.css";

const sports=["Pádel","Fuerza","Caminata","Ciclismo","Running"];
const icons=[TennisBall,Barbell,PersonSimpleWalk,Bicycle,PersonSimpleRun];
const base=[86,54,42,68,36];
const sum=(a:number[])=>a.reduce((x,y)=>x+y,0);
const avg=(a:number[])=>Math.round(sum(a)/a.length);
const format=(n:number)=>n.toLocaleString("es-CL");
const duration=(n:number)=>n<60?n+" min":Math.floor(n/60)+" h "+(n%60?n%60+" min":"");
const date=(d:number)=>new Date(Date.UTC(2026,11,17-d)).toLocaleDateString("es-CL",{day:"numeric",month:"short",timeZone:"UTC"}).replaceAll(".","");
const series=<T,>(n:number,f:(i:number)=>T)=>Array.from({length:n},(_,i)=>f(i));
const noise=(i:number)=>Math.abs(Math.sin(i*481.48+5.1)*377.5)%1;
const sessions=series(105,i=>{
  const day=Math.floor(i*1.74)+1, kind=[0,1,2,4,0,3,1,2,4,0,1,3][i%12], mins=base[kind]+(i?Math.round(18*noise(i)-9):0);
  const hr=series(mins,m=>{
    const t=m/mins, effort=Math.min(1,.22+t*6,.3+(1-t)*7);
    return Math.round(76+effort*([60,46,29,55,65][kind]+(i%5)*2+10*Math.sin(m*.5)+8*Math.sin(m*.23)+24*(noise(m+i*91)-.5)-((m+i)%22<3?18:0)));
  });
  const km=[null,null,5.4,21,10.5][kind];
  return {day,kind,mins,hr,energy:Math.round(mins*[8.2,5.4,4.3,7.1,9.2][kind]),km:km?km*mins/60:null,time:["19:30","07:15","13:05","09:00","18:20"][kind]};
});
type Session=typeof sessions[number];
const metrics=[
 {label:"Pasos",Icon:Sneaker,color:"#189a79",unit:"",values:series(180,i=>Math.round(2850+noise(i+17)*8900))},
 {label:"Sueño",Icon:MoonStars,color:"#8874db",unit:"",values:series(180,i=>Math.round(319+noise(i+65)*166))},
 {label:"Pulso en reposo",Icon:Heartbeat,color:"#df715e",unit:"lpm",values:series(180,i=>Math.round(58+noise(i+25)*11))},
 {label:"Variabilidad (HRV)",Icon:Pulse,color:"#428cd8",unit:"ms",values:series(180,i=>Math.round(22+noise(i+58)*22))},
];
function chartPath(a:number[],lo=Math.min(...a)-1,hi=Math.max(...a)+1){
  return a.map((n,i)=>(i?"L":"M")+(i*600/(a.length-1)).toFixed(1)+" "+(145-140*(n-lo)/(hi-lo)).toFixed(1)).join(" ");
}
function Spark({a,color,id}:{a:number[];color:string;id:string}){
  const path=chartPath(a);
  return <svg className={s.spark} viewBox="0 0 600 150" preserveAspectRatio="none" aria-hidden>
    <defs><linearGradient id={id} x2="0" y2="1"><stop stopColor={color} stopOpacity=".24"/><stop offset="1" stopColor={color} stopOpacity=".01"/></linearGradient></defs>
    <path d={path+"L600 150H0Z"} fill={"url(#"+id+")"}/><path d={path} vectorEffect="non-scaling-stroke" fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round"/>
  </svg>;
}
const zoneLabels=["Suave","Moderada","Intensa","Máxima"];
const zoneColors=["#a7c4c0","#65e4bf","#ffd284","#ff9384"];
function Detail({a}:{a:Session}){
  const [minute,setMinute]=useState<number|null>(null);
  const [compare,setCompare]=useState(false);
  const prev=sessions.find(b=>b.kind===a.kind && b.day>a.day);
  const peak=Math.max(...a.hr);
  const zones=[0,1,2,3].map(z=>a.hr.filter(n=>(n<105?0:n<130?1:n<150?2:3)===z).length);
  const path=chartPath(a.hr,60,190);
  const Icon=icons[a.kind];
  return <article className={s.detail}>
    <div className={s.row}><div className={s.inline}><span className={s.emblem}><Icon size={28}/></span><div><h3>{sports[a.kind]}</h3><p>{date(a.day)} · {a.time} · Fitbit</p></div></div>
    {prev&&<button className={s.compare} aria-pressed={compare} onClick={()=>setCompare(!compare)}>{compare?"Quitar comparación":"Comparar"}</button>}</div>
    <div className={s.stats}>
      {[[duration(a.mins),"Duración"],[a.energy+" kcal","Energía"],[avg(a.hr)+" lpm","Pulso medio"],[peak+" lpm","Pulso máximo"]].map(([n,l])=><div key={l}><small>{l}</small><strong>{n}</strong></div>)}
    </div>
    {a.km&&<p className={s.distance}>{a.km.toFixed(2).replace(".",",")} km · {format(Math.round(a.km/a.mins*600)/10)} km/h</p>}
    <div className={s.row}><b>Frecuencia cardíaca</b><span className={s.readout}>{minute===null?"lpm":"Min "+(minute+1)+" · "+a.hr[minute]+" lpm"}</span></div>
    <div className={s.plot}>
      {[180,140,100,60].map(n=><span key={n} style={{top:(145-140*(n-60)/130)/1.5+"%"}}>{n}</span>)}
      <svg viewBox="0 0 600 150" preserveAspectRatio="none" aria-hidden>
        <defs><linearGradient id="fillPulse" x2="0" y2="1"><stop stopColor="#60f3c4" stopOpacity=".44"/><stop offset="1" stopColor="#60f3c4" stopOpacity=".01"/></linearGradient></defs>
        <path d={path+"L600 150H0Z"} fill="url(#fillPulse)"/>
        {prev&&compare&&<path d={chartPath(prev.hr,60,190)} vectorEffect="non-scaling-stroke" fill="none" stroke="#f8ce88" strokeDasharray="4 3" strokeWidth="1.7"/>}
        <path d={path} vectorEffect="non-scaling-stroke" fill="none" stroke="#67f0c4" strokeWidth="2.3" strokeLinejoin="round"/>
      </svg>
      {minute!==null&&<i style={{left:100*minute/(a.mins-1)+"%"}}/>}
      <input type="range" aria-label="Minuto de la sesión" min={1} max={a.mins} value={(minute??0)+1} onPointerMove={e=>{const rect=e.currentTarget.getBoundingClientRect();setMinute(Math.max(0,Math.min(a.mins-1,Math.round((e.clientX-rect.left)/rect.width*(a.mins-1)))));}} onChange={e=>setMinute(+e.target.value-1)} onFocus={()=>setMinute(minute??0)} onBlur={()=>setMinute(null)} onPointerLeave={()=>setMinute(null)}/>
    </div>
    <div className={s.axis}>{[1,.25*a.mins,.5*a.mins,.75*a.mins,a.mins].map(n=><span key={n}>{Math.round(n)} min</span>)}</div>
    {compare&&prev&&<p className={s.note}>Línea punteada · {date(prev.day)} · {duration(prev.mins)} · {avg(prev.hr)} lpm de media. Ambas curvas se ajustan a la duración de cada sesión.</p>}
    <b>Zonas de esfuerzo</b>
    <div className={s.bar}>{zones.map((n,i)=>n>0&&<i key={i} style={{flex:n,background:zoneColors[i]}}/>)}</div>
    <div className={s.zones}>{zones.map((n,i)=><div key={i}><span><i style={{background:zoneColors[i]}}/>{zoneLabels[i]}</span><strong>{n} min</strong></div>)}</div>
  </article>;
}

function Sleep({days}:{days:number}){
  const [day,setDay]=useState(0);
  const asleep=metrics[1].values[day];
  const deep=Math.round(asleep*.16),rem=Math.round(asleep*.23);
  const wake=day%4===0?92:23;
  const light=asleep-rem-deep;
  const labels=["Vigilia","REM","Ligero","Profundo"];
  const colors=["#ee946f","#b99df4","#9382e2","#584bb8"];
  const amounts=[wake,rem,light,deep];
  const blocks=[[2,20],[3,Math.floor(deep*.6)],[2,46],[1,22],[0,8],[2,38],[3,deep-Math.floor(deep*.6)],[2,24],[1,18],[0,wake-12],[2,light-153],[1,rem-40],[2,25],[0,4]];
  const stamp=(m:number)=>String(Math.floor((m+1440)/60)%24).padStart(2,"0")+":"+String((m+1440)%60).padStart(2,"0");
  const end=420+day%7*9,start=end-wake-asleep;
  return <section>
    <div className={s.section}><div><h2>Sueño y recuperación</h2><p className={s.summary}>Noche que terminó el {date(day)}</p></div>
    <select aria-label="Elegir noche" value={day} onChange={e=>setDay(Number(e.target.value))}>{series(days,i=>i).map(i=><option key={i} value={i}>{date(i)}</option>)}</select></div>
    <div className={s.night}>
      <div className={s.rest}>
        <div className={s.row}><h3>{duration(asleep)}</h3><span>{duration(wake+asleep)} en cama</span></div>
        <div className={s.hypno}>
          <div>{labels.map((l,i)=><div key={l}>{l} <b>{duration(amounts[i])}</b></div>)}</div>
          <div className={s.track}>{blocks.map(([phase,len],i)=><div key={i} style={{flex:len}}><i style={{top:(phase*25+5)+"%",background:colors[phase]}}/>{i>0&&<em style={{top:(Math.min(phase,blocks[i-1][0])*25+12)+"%",height:Math.abs(phase-blocks[i-1][0])*25+"%"}}/>}</div>)}</div>
        </div>
        <div className={s.hours}><span>{stamp(start)}</span><span>{stamp(start+Math.round((end-start)/2))}</span><span>{stamp(end)}</span></div>
      </div>
      <div className={s.vitals}>
        <h3>Durante la noche</h3>
        {[["Variabilidad cardíaca",metrics[3].values[day]+" ms"],["Oxígeno en sangre",96+day%3+" %"],["Respiración",13+day%4+" resp/min"],["Temperatura de piel",day%2?"−0,2 °C":"+0,1 °C"]].map(([label,v])=><div key={label} className={s.row}><span>{label}</span><b>{v}</b></div>)}
        <small>Temperatura relativa a la referencia personal.</small>
      </div>
    </div>
  </section>;
}

export default function Preview(){
  const [days,setDays]=useState(7),[filter,setFilter]=useState(-1),[chosen,select]=useState(0),[metric,setMetric]=useState(0),[dark,setDark]=useState(false);
  const modal=useRef<HTMLDialogElement>(null);
  const panel=useRef<HTMLDivElement>(null);
  const shown=sessions.filter(a=>a.day<days&&(filter<0||a.kind===filter));
  const active=shown[chosen]??shown[0];
  const selected=metrics[metric], values=selected.values.slice(0,days);
  const display=(n:number,i:number)=>i===1?duration(n):format(n);
  return <main lang="es" className={s.page} data-dark={dark}>
    <div className={s.wrap}>
      <header className={s.row}><Link className={s.back} href="/health"><ArrowLeft/>Health</Link>
      <div className={s.inline}><span className={s.demo}>Vista previa · Datos simulados</span><button aria-label="Cambiar tema" className={s.theme} onClick={()=>setDark(!dark)}>{dark?<Sun/>:<MoonStars/>}</button></div></header>
      <div className={s.heading}><div><h1>{days===7?"Tu semana":"Resumen de salud"}</h1><p className={s.inline}><CalendarBlank size={16}/>{date(days-1)} – {date(0)} 2026</p></div>
      <div className={s.switch}>{[7,30,90,180].map(n=><button key={n} aria-pressed={days===n} onClick={()=>{setDays(n);select(0);setFilter(-1);}}>{n===180?"6 meses":n+" días"}</button>)}</div></div>
      <div className={s.cards}>{metrics.map(({label,Icon,color,values,unit},i)=>{
        const a=values.slice(0,days).reverse();
        return <button key={label} className={s.metric} onClick={()=>{setMetric(i);modal.current?.showModal();}}>
          <span className={s.inline}><Icon color={color} weight="duotone" size={20}/>{label}<ArrowUpRight className={s.arrow}/></span>
          <strong>{display(avg(a),i)} <small>{unit}</small></strong><span className={s.sub}>Promedio diario</span>
          <Spark a={a} color={color} id={"mini"+i}/>
        </button>})}</div>
      <div className={s.section}><div><h2>Actividad física</h2>
      <p className={s.summary}><span>{shown.length} sesiones</span><span><Clock/>{duration(sum(shown.map(a=>a.mins)))}</span><span><Fire/>{format(sum(shown.map(a=>a.energy)))} kcal</span></p></div>
      <select aria-label="Filtrar actividades" value={filter} onChange={e=>{setFilter(+e.target.value);select(0);}}><option value="-1">Todas las actividades</option>{sports.map((n,i)=><option key={n} value={i}>{n}</option>)}</select></div>
      <div className={s.work}>
      <div className={s.list} key={days+"-"+filter}>
        {shown.map((a,i)=>{const Icon=icons[a.kind];return <button key={a.day} aria-pressed={i===chosen} onClick={()=>{select(i);if(window.innerWidth<1040)panel.current?.scrollIntoView({block:"start"});}}>
          <span className={s.symbol}><Icon size={24}/></span><span><b>{sports[a.kind]}</b><small>{date(a.day)} · {a.time}</small></span><span className={s.tail}><b>{duration(a.mins)}</b><small>{a.energy} kcal</small></span><CaretRight/>
        </button>})}
        {!active&&<p>No hay sesiones en este período. Prueba con 30 días.</p>}
      </div>
      <div className={s.anchor} ref={panel}>{active&&<Detail key={active.day} a={active}/>}</div>
      </div>
      <Sleep days={days} key={days}/>
      <footer>Fitbit · Google Health &nbsp; / &nbsp; Prototipo de Cortex con datos de ejemplo</footer>
    </div>
    <dialog className={s.dialog} ref={modal}><div className={s.row}><h2>{selected.label}</h2><button aria-label="Cerrar" onClick={()=>modal.current?.close()}><X size={22}/></button></div>
      <p>{date(days-1)} – {date(0)} · Promedio {display(avg(values),metric)} {selected.unit}</p>
      <Spark a={[...values].reverse()} color={selected.color} id="trend"/>
      <div className={s.history}>{values.map((v,i)=><div key={i} className={s.row}><span>{date(i)}</span><b>{display(v,metric)} {selected.unit}</b></div>)}</div>
    </dialog>
  </main>;
}
