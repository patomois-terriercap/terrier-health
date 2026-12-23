"use client";

import {useEffect,useRef,useState} from "react";
import {addDays} from "@/lib/dates";
import {defaultMotionGoal,motionGoals,motionTime,type MotionDaySummary} from "@/lib/motion";
import s from "./motion-overview.module.css";

const shortDate=new Intl.DateTimeFormat("es-CL",{day:"numeric",month:"short",timeZone:"UTC"});
const weekday=new Intl.DateTimeFormat("es-CL",{weekday:"short",timeZone:"UTC"});
const dateAt=(date:string)=>new Date(date+"T12:00:00Z");
const textDate=(date:string)=>shortDate.format(dateAt(date)).replaceAll(".","");
const dateRange=(first:string,last:string)=>{
  const a=dateAt(first),b=dateAt(last);
  return (a.getUTCMonth()===b.getUTCMonth()?a.getUTCDate():textDate(first))+"–"+textDate(last);
};

export function ActivityCalendar({today,send}:{today:string,send:(payload:object)=>Promise<Response>}){
  const [range,setRange]=useState(30);
  const [result,load]=useState<{range:number;activity:MotionDaySummary[]}>();
  const [error,fail]=useState(false);
  const [request,retry]=useState(0);
  const strip=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    let active=true;
    send({op:"activityCalendar",n:range}).then(response=>response.json()).then(data=>{
      if(!Array.isArray(data.activity))throw Error();
      if(active)load({range,activity:data.activity});
    }).catch(()=>{if(active)fail(true);});
    return ()=>{active=false;};
  },[range,request,send,today]);
  useEffect(()=>{
    if(strip.current)strip.current.scrollLeft=strip.current.scrollWidth;
  },[range,result]);

  const dates=Array.from({length:range},(_,i)=>addDays(today,i+1-range));
  const active=result?.range===range?result.activity:undefined;
  const byDate=new Set(active?.map(day=>day.date));
  const totals=active?.reduce(({sessions,seconds},day)=>({sessions:sessions+day.sessions,seconds:seconds+day.seconds}),{sessions:0,seconds:0});
  return <section className={s.calendarPanel} aria-label="Actividad física">
    <header className={s.calendarHeader}>
      <div className={s.heading}><h2>Actividad física</h2>
        {totals&&<small>{byDate.size} {byDate.size===1?"día activo":"días activos"} · {totals.sessions} {totals.sessions===1?"sesión":"sesiones"} · {motionTime(totals.seconds)}</small>}
      </div>
      <div className={s.actions}>
        <select aria-label="Período del calendario" value={range} onChange={e=>{fail(false);setRange(Number(e.target.value));}}>
          {[7,30,60,90].map(n=><option key={n} value={n}>Últimos {n} días</option>)}
        </select>
        <a href="#motion">Ver en Motion ↗</a>
      </div>
    </header>
    {error&&<small role="status">No se pudo cargar la actividad. <button type="button" onClick={()=>{fail(false);retry(n=>n+1);}}>Reintentar</button></small>}
    {!error&&!active&&<small role="status">Cargando actividad…</small>}
    {active&&<div className={s.calendar} ref={strip} aria-label="Calendario de días activos">
      {dates.map((date,i)=>{
        const dt=dateAt(date),day=dt.getUTCDate(),current=date===today?"date":undefined;
        const caption=i===0||day===1?dt.toLocaleDateString("es-CL",{month:"short",timeZone:"UTC"}):weekday.format(dt);
        return <div key={date}>
          <small>{caption.replaceAll(".","")}</small>
          {byDate.has(date)?<a href={"#motion/"+date} aria-current={current}
            aria-label={"Ver sesiones del "+textDate(date)+" en Motion"} title={textDate(date)}>{day}</a>:
            <span aria-current={current} title={textDate(date)}>{day}</span>}
        </div>;
      })}
    </div>}
  </section>;
}

export function MotionWeekly({today,days,goal,save,loading,error}:{
  today:string;days:MotionDaySummary[];goal:number;
  save:(payload:object)=>Promise<boolean>;loading:boolean;error:boolean;
}){
  const end=addDays(today,-1),start=addDays(today,-7);
  const priorEnd=addDays(today,-8),priorStart=addDays(today,-14);
  const sum=(first:string,last:string)=>days.reduce((seconds,day)=>
    day.date>=first&&day.date<=last?seconds+day.seconds:seconds,0);
  const current=sum(start,end),previous=sum(priorStart,priorEnd);
  const periods=[
    {date:dateRange(start,end),total:current,className:s.recent},
    {date:dateRange(priorStart,priorEnd),total:previous,className:s.prior},
  ];
  const target=(motionGoals.includes(goal)?goal:defaultMotionGoal)*3600;
  const highest=Math.ceil(Math.max(current,previous,target+1800)/3600)*3600;
  const position=(seconds:number)=>seconds/highest*100+"%";
  const delta=current-previous;
  const rounded=Math.round(Math.abs(delta)/60);

  return <section className={s.weekly} aria-labelledby="motion-weekly-title">
    <header className={s.weeklyHeader}>
      <h2 id="motion-weekly-title">Tiempo de entrenamiento acumulado</h2>
      <div className={s.actions}>
        {!loading&&!error&&<strong className={s.delta} data-direction={delta<0?"down":delta>0?"up":"neutral"}>
          {rounded===0?"Igual al período anterior":(delta>0?"+":"−")+motionTime(Math.abs(delta))+" vs. período anterior"}
        </strong>}
        <label className={s.goal}>Meta semanal
          <select aria-label="Meta semanal" value={target/3600} onChange={e=>void save({op:"saveMotionGoal",hours:Number(e.target.value)})}>
            {motionGoals.map(hours=><option key={hours} value={hours}>{hours} h</option>)}
          </select>
        </label>
      </div>
    </header>
    {loading||error?<small role="status">{error?"La comparación se mostrará cuando estén disponibles las sesiones de Fitbit.":"Cargando tiempo de entrenamiento…"}</small>:
      <figure className={s.chart} aria-label="Tiempo de entrenamiento de los últimos siete días completos frente a los siete anteriores">
        {periods.map(({date,total,className})=><div key={date} className={s.period}>
          <span className={s.date+" "+className}>{date}</span>
          <div className={s.track+" "+className} data-met={total>=target} aria-hidden="true">
            <span className={s.bar} style={{width:position(total)}}/>
            {total>target&&<span className={s.excess} style={{left:position(target),width:position(total-target)}}/>}
          </div>
          <strong className={s.amount+" "+className}>{motionTime(total)}</strong>
        </div>)}
        <div className={s.targetZone} aria-hidden="true">
          <div className={s.target} style={{left:position(target)}}><span>{target/3600} h</span></div>
        </div>
        <figcaption className={s.axis} aria-hidden="true"><span>0 h</span><span>{highest/3600} h</span></figcaption>
      </figure>}
  </section>;
}
