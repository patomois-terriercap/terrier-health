"use client";

import {useState} from "react";
import {addDays} from "@/lib/dates";
import type {Day} from "@/lib/coach";
import type {SleepNight, SleepPhase} from "@/lib/chazz-health";
import s from "./sleep-dashboard.module.css";

const phases=["deep","rem","light","awake"] as const;
const lanes=["awake","rem","light","deep"] as const;
const labels={deep:"Profundo",rem:"REM",light:"Ligero",awake:"Despierto",unclassified:"Sin fase"};
const shortDate=new Intl.DateTimeFormat("es-CL",{day:"numeric",month:"short",timeZone:"UTC"});
const fullDate=new Intl.DateTimeFormat("es-CL",{weekday:"short",day:"numeric",month:"short",timeZone:"UTC"});
const clock=new Intl.DateTimeFormat("es-CL",{hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:"America/Santiago"});
const format=new Intl.NumberFormat("es-CL",{maximumFractionDigits:1});
const dateAt=(date:string)=>new Date(date+"T12:00:00Z");
const duration=(minutes:number)=>{
  const n=Math.round(minutes);
  return n<60?n+" min":Math.floor(n/60)+" h "+n%60+" min";
};
const average=(values:SleepNight[])=>values.reduce((total,night)=>total+night.asleep,0)/values.length;

export function SleepDashboard({today,nights,recovery}:{today:string,nights:SleepNight[],recovery:Day[]}){
  const [period,setPeriod]=useState(7);
  const [chosen,setChosen]=useState("");
  const byDate=new Map(nights.map(night=>[night.date,night]));
  const dates=Array.from({length:period},(_,i)=>addDays(today,i+1-period));
  const visible=nights.filter(night=>night.date>=dates[0]&&night.date<=today);
  const latest=visible.findLast(night=>night.asleep>0)??visible.at(-1);
  const date=dates.includes(chosen)?chosen:latest?.date??today;
  const night=byDate.get(date);
  const previous=nights.filter(value=>value.date<date&&value.asleep>0).slice(-7);
  const rest=recovery.find(day=>day.date===date);
  const score=rest&&[
    ["HRV",rest.hrv," ms"],["SpO₂ (UTC)",rest.oxygen," %"],["Pulso en reposo",rest.pulse," lpm"],["Respiración",rest.resp," rpm"],
  ] as const;

  return <>
    <section className={s.panel} aria-labelledby="sleep-night-title">
      <header className={s.header}>
        <h2 id="sleep-night-title">Sueño y recuperación</h2>
        <select aria-label="Elegir noche" value={date} onChange={event=>setChosen(event.target.value)}>
          {dates.slice().reverse().map(value=><option key={value} value={value}>
            {fullDate.format(dateAt(value))}{byDate.has(value)?"":" · Sin registro"}
          </option>)}
        </select>
      </header>
      {night?.asleep?<NightDetail night={night} previous={previous}/>:<p>Sin registro de sueño nocturno.</p>}
      {!!night?.naps&&<p className={s.naps}>Siestas · {duration(night.naps)}</p>}
      {score?.some(([,value])=>value!=null)&&<dl className={s.recovery}>
        {score.map(([label,value,unit])=>value!=null&&<div key={label}><dt>{label}</dt><dd>{format.format(value)}{unit}</dd></div>)}
      </dl>}
    </section>
    <section className={s.panel} aria-labelledby="sleep-history-title">
      <header className={s.header}>
        <h2 id="sleep-history-title">Historial de sueño</h2>
        <div className={s.period} role="group" aria-label="Período del historial de sueño">
          {[7,30].map(value=><button type="button" key={value} aria-pressed={period===value} onClick={()=>{
            if(chosen<addDays(today,1-value))setChosen("");
            setPeriod(value);
          }}>{value} días</button>)}
        </div>
      </header>
      <SleepHistory dates={dates} byDate={byDate} selected={date} select={setChosen}/>
    </section>
  </>;
}

function NightDetail({night,previous}:{night:SleepNight,previous:SleepNight[]}){
  const difference=previous.length?Math.round(night.asleep-average(previous)):undefined;
  const {start,end}=night;
  return <>
    <div className={s.total}>
      <div>
        <strong>{duration(night.asleep)}</strong>
        <small>{start!=null&&end!=null?clock.format(start)+"–"+clock.format(end)+" · ":""}Tiempo dormido</small>
      </div>
      {difference!==undefined&&<small className={s.comparison}>
        {difference===0?"Igual al promedio":duration(Math.abs(difference))+(difference>0?" más":" menos")} · {previous.length} noches previas
      </small>}
    </div>
    {start!=null&&end!=null&&night.segments.length>0?<SleepTimeline night={night} start={start} end={end}/>:
      <p>Fitbit no registró la secuencia de fases para esta noche.</p>}
    <dl className={s.breakdown}>
      {phases.map(phase=><div key={phase} data-phase={phase}>
        <dt><span className={s.dot} aria-hidden="true"/>{labels[phase]}</dt>
        <dd>{night.phases[phase]===undefined?"—":duration(night.phases[phase]!)}</dd>
      </div>)}
    </dl>
  </>;
}

function SleepTimeline({night,start,end}:{night:SleepNight,start:number,end:number}){
  const x=(time:number)=>1000*(time-start)/(end-start);
  const y=(phase:SleepPhase)=>lanes.indexOf(phase)*28+14;
  return <figure className={s.timeline}>
    <div className={s.lanes} aria-hidden="true">{lanes.map(phase=><span key={phase}>{labels[phase]}</span>)}</div>
    <svg viewBox="0 0 1000 112" preserveAspectRatio="none" role="img" aria-label="Fases de sueño por hora">
      {lanes.map(phase=><line key={phase} x1="0" x2="1000" y1={y(phase)} y2={y(phase)} stroke="var(--line)"/>)}
      {night.segments.map((block,i)=>{
        const prior=night.segments[i-1];
        return <g key={block.start} data-phase={block.phase}>
          {prior?.end===block.start&&<line x1={x(block.start)} x2={x(block.start)} y1={y(prior.phase)} y2={y(block.phase)} stroke="var(--line)" vectorEffect="non-scaling-stroke"/>}
          <rect x={x(block.start)} y={y(block.phase)-5} width={x(block.end)-x(block.start)} height="10" rx="3" fill="var(--phase)">
            <title>{labels[block.phase]} · {clock.format(block.start)}–{clock.format(block.end)}</title>
          </rect>
        </g>;
      })}
    </svg>
    <figcaption>{[start,Math.round((start+end)/2),end].map(time=><span key={time}>{clock.format(time)}</span>)}</figcaption>
  </figure>;
}

function stack(night:SleepNight){
  const known=(["deep","rem","light"] as const).map(phase=>({phase,minutes:night.phases[phase]??0}));
  const total=known.reduce((sum,phase)=>sum+phase.minutes,0);
  const scale=total>night.asleep?night.asleep/total:1;
  return [
    ...known.map(value=>({...value,minutes:value.minutes*scale})),
    {phase:"unclassified" as const,minutes:Math.max(0,night.asleep-total)},
    {phase:"awake" as const,minutes:night.phases.awake??0},
  ];
}

function SleepHistory({dates,byDate,selected,select}:{
  dates:string[];
  byDate:Map<string,SleepNight>;
  selected:string;
  select:(date:string)=>void;
}){
  const readings=dates.flatMap(date=>{
    const night=byDate.get(date);
    return night&&night.asleep>0?[night]:[];
  });
  if(!readings.length)return <p>Sin registros de sueño nocturno en este período.</p>;
  const mean=average(readings);
  const min=Math.min(...readings.map(night=>night.asleep));
  const max=Math.max(...readings.map(night=>night.asleep+(night.phases.awake??0)));
  const lower=Math.max(0,Math.floor((min-20)/30)*30);
  const step=max-lower<=165?30:60;
  const upper=lower+Math.ceil((max+5-lower)/step)*step;
  const compressed=lower>0?25:0;
  const height=(minutes:number)=>minutes<lower?minutes/lower*compressed:
    compressed+(minutes-lower)/(upper-lower)*(100-compressed);
  const ticks=Array.from({length:(upper-lower)/step+1},(_,i)=>upper-i*step);
  const columns=dates.map(date=>{
    const night=byDate.get(date);
    return {date,night,parts:night?.asleep?stack(night):[]};
  });
  const slots={gridTemplateColumns:`repeat(${dates.length},minmax(0,1fr))`};
  const hasUnknown=columns.some(column=>column.parts.some(part=>part.phase==="unclassified"&&part.minutes>=.5));
  return <>
    <p className={s.historySummary}><span className={s.meanKey} aria-hidden="true"/>
      <strong>{duration(mean)}</strong> · Promedio dormido · {readings.length} de {dates.length} noches
    </p>
    <div className={s.history}>
      <div className={s.axis}>
        {ticks.map(tick=><span key={tick} style={{top:100-height(tick)+"%"}}>{format.format(tick/60)} h</span>)}
        {lower>0&&<span className={s.axisBreak} style={{top:100-compressed/2+"%"}}
          title={"Tramo bajo "+duration(lower)+" comprimido"}>//</span>}
      </div>
      <div className={s.chart}>
        <div className={s.compressed} style={{height:compressed+"%"}} aria-hidden="true"/>
        {ticks.map(tick=><span key={tick} className={s.gridLine} style={{top:100-height(tick)+"%"}} aria-hidden="true"/>)}
        <div className={s.bars} style={slots}>
          {columns.map(({date,night,parts})=>{
            let elapsed=0;
            const title=fullDate.format(dateAt(date))+" · "+(night?.asleep?duration(night.asleep)+" dormido":"Sin registro nocturno");
            return <button type="button" className={s.bar} key={date} aria-pressed={date===selected}
              aria-label={title} title={title} onClick={()=>select(date)}>
              {parts.map(({phase,minutes})=>{
                const end=elapsed+minutes;
                const size=height(end)-height(elapsed);
                elapsed=end;
                return minutes>0&&<span key={phase} data-phase={phase} style={{height:size+"%"}} aria-hidden="true"/>;
              })}
            </button>;
          })}
        </div>
        <div className={s.average} style={{top:100-height(mean)+"%"}} aria-hidden="true"/>
      </div>
      <div className={s.historyDates} style={slots} aria-hidden="true">
        {[0,Math.floor(dates.length/2),dates.length-1].map(i=><span key={i} style={{gridColumn:i+1}}>{shortDate.format(dateAt(dates[i]))}</span>)}
      </div>
    </div>
    <ul className={s.legend} aria-label="Fases del historial">
      {(hasUnknown?[...phases,"unclassified" as const]:phases).map(phase=><li key={phase} data-phase={phase}>
        <span className={s.dot} aria-hidden="true"/>{labels[phase]}
      </li>)}
    </ul>
  </>;
}
