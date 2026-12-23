"use client";
import {useState,useEffect,useId,type ReactNode} from "react";
import {Pulse,ChartLine,Barbell,ForkKnife,FileText,Bell,Gear,Moon,Sun} from "@phosphor-icons/react";
import {addDays} from "@/lib/dates";
import {gymDays,exerciseGroups,fitbitMatch,shoulderSwirl,coreExercises,plank,savedSeries,abductor,ezCurl,goblet,inclinePress,nutrients,mealSummary,type Nutrition,type Meal,heartZones,type ZoneTimes,type ZoneThresholds,averageSpeed,validRun,type Run,ropePushdown,legPress,exerciseLabel,bodyweight,priorSet,setCount,type SetLog,movements,slots,type Prefs,type Day,type Plan,type Session,type score} from "@/lib/coach";
import s from "./dashboard.module.css";
const tabs=["Bienestar","Tracker","GYM","Alimentación","Exámenes","Alertas","Config"];
const icons=[Pulse,ChartLine,Barbell,ForkKnife,FileText,Bell,Gear];
const colors=["#9781ed","#549ce8","#1ab98d","#ed985e","#df7fa2","#57c5d8"];
const stamp=(d:string)=>d.split("-").reverse().slice(0,2).join("/");
const fmt=(n?:number|null,u="")=>n==null?"—":n.toLocaleString("es-CL",{maximumFractionDigits:1})+u;
const duration=(n?:number)=>n==null?"—":Math.floor(n/60)+" h "+n%60+" min";
const clock=(v:string)=>new Date(v).toLocaleTimeString("es-CL",{timeZone:"America/Santiago",hour:"2-digit",minute:"2-digit"});
type Data={trained?:boolean,runs?:(Run&{date:string})[],today:string,tomorrow:string,day:Day,report:ReturnType<typeof score>,trend:{date:string,value:number|null}[],days:Day[],sessions:Session[],prefs:Prefs,last?:string,next?:Plan,plans:{date:string,plan:Plan}[],files:{date:string,id:string,name:string}[]};
async function send(payload:object){
 const file=payload instanceof File;
 const res=await fetch("/api/wellness",{method:"POST",headers:file?{"Content-Type":"application/pdf","x-name":encodeURIComponent(payload.name),"x-date":new Date().toLocaleDateString("sv-SE",{timeZone:"America/Santiago"})}:{"Content-Type":"application/json"},body:file?payload:JSON.stringify(payload)});
 if(!res.ok)throw Error(res.status===400?"Revisa los datos. Un plan con series guardadas no se puede reemplazar.":"No se pudo conectar con Terrier. Vuelve a intentar.");
 return res;
}
type Save=(b:object)=>Promise<boolean>;
type Action={save:Save};
export default function Dashboard({children}:{children:ReactNode}){
 const [tab,go]=useState(0),[dark,theme]=useState(false),[n,range]=useState(7),[version,refresh]=useState(0);
 const [data,load]=useState<Data>(),[error,warn]=useState(""),[busy,wait]=useState(false);
 const key=tab+"-"+n;
 useEffect(()=>{
   const update=()=>{const i=["home","tracker","gym","food","exams","alerts","config"].indexOf(location.hash.slice(1));go(i<0?0:i);};
   queueMicrotask(()=>{update();theme(localStorage.getItem("health-mode")==="dark");});
   addEventListener("hashchange",update);return()=>removeEventListener("hashchange",update);
 },[]);
 useEffect(()=>{
   let active=true;
   if(tab!==6)send({op:["home","tracker","gym","food","exams","config"][tab],n}).then(r=>r.json()).then(d=>{if(active){load({...d,key});warn("");}}).catch(e=>{if(active)warn(e.message);});
   return()=>{active=false;};
 },[key,version,tab,n]);
 useEffect(()=>{
   if(tab!==0&&tab!==2&&tab!==3)return;
   const sync=()=>{if(!document.hidden)refresh(v=>v+1);};
   window.addEventListener("focus",sync);
   document.addEventListener("visibilitychange",sync);
   const pending=tab===3&&data?.day?.meals?.some(m=>m.id.startsWith("tg-")&&!macros(m.nutrition));
   const timer=pending||(tab===2&&!data?.plans?.some(t=>t.date===data.today))?window.setInterval(sync,30000):undefined;
   return ()=>{window.removeEventListener("focus",sync);document.removeEventListener("visibilitychange",sync);clearInterval(timer);};
 },[tab,data]);
 const save:Save=async b=>{
   wait(true);warn("");
   try{await send(b);refresh(v=>v+1);return true;}
   catch(e){warn((e as Error).message);return false;}finally{wait(false);}
 };
 const ready=data&&(data as Data&{key:string}).key===key;
 return <main className={s.page} data-dark={dark} lang="es">
 <div className={s.inner}>
 <header><div><small>C O R T E X　 /　 H E A L T H</small><h1>{tabs[tab]}</h1></div>
 <button aria-label="Cambiar tema" onClick={()=>{localStorage.setItem("health-mode",dark?"light":"dark");theme(!dark);}}>{dark?<Sun/>:<Moon/>}</button></header>
 <nav>{tabs.map((label,i)=>{const Icon=icons[i];return <a href={"#"+["home","tracker","gym","food","exams","alerts","config"][i]} aria-current={i===tab?"page":undefined} key={label} onClick={()=>warn("")}><Icon/>{label}</a>;})}</nav>
 {error&&<div role="alert">{error} <button onClick={()=>{warn("");refresh(v=>v+1);}}>Recargar</button></div>}
 <fieldset disabled={busy} key={key}>
 {tab===6?<div className={s.config}>{children}</div>:!ready?!error&&<p>Consultando Firestore…</p>:
 tab===0?<Home d={data} save={save}/>:tab===1?<Tracker d={data} n={n} range={range} save={save}/>:tab===2?<Gym key={data.today} d={data} save={save}/>:tab===3?<Food d={data} save={save}/>:tab===4?<Exams d={data} save={save}/>:<Settings p={data.prefs} save={save}/>}
 </fieldset>
 </div></main>;
}
function Plot({a,labels,color}:{a:(number|null|undefined)[],labels:string[],color:string}){
 const valid=a.filter((v):v is number=>v!=null);
 if(!valid.length)return <p>Sin lecturas</p>;
 const lo=Math.min(...valid),hi=Math.max(...valid);
 const x=(i:number)=>a.length===1?150:4+i*292/(a.length-1),y=(v:number)=>lo===hi?42:77-70*(v-lo)/(hi-lo);
 return <div className={s.plot}>
 <div><span>{fmt(hi)}</span><span>{lo!==hi&&fmt(lo)}</span></div>
 <svg viewBox="0 0 300 84" preserveAspectRatio="none" role="img" aria-label={"Rango "+fmt(lo)+" a "+fmt(hi)}>
 {[7,42,77].map(v=><path key={v} d={"M0 "+v+"H300"} stroke="currentColor" opacity=".13" strokeDasharray="3 3"/>)}
 <path d={a.map((v,i)=>v==null?"":(a[i-1]==null?"M":"L")+x(i)+" "+y(v)).join(" ")} fill="none" stroke={color} strokeWidth="2.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round"/>
 {a.map((v,i)=>v!=null&&<circle key={i} cx={x(i)} cy={y(v)} r={a.length<15?3:1.4} fill={color}><title>{labels[i]} · {fmt(v)}</title></circle>)}
 </svg><footer><span>{labels[0]}</span><span>{a.length>3&&labels[Math.floor(a.length/2)]}</span><span>{a.length>1&&labels.at(-1)}</span></footer></div>;
}
const isReading=(v:number|null|undefined):v is number=>v!=null&&Number.isFinite(v);
const trackerMean=(values:number[])=>values.length?values.reduce((sum,v)=>sum+v,0)/values.length:undefined;
const sleepTick=(minutes:number)=>minutes%60===0?fmt(minutes/60," h"):duration(minutes);

function TrackerChart({a,labels,color,display,mean,minStep=1,steps,fromZero=false,tickDisplay=display}:{
 a:(number|null|undefined)[],labels:string[],color:string,display:(v:number)=>string,
 mean:number|undefined,minStep?:number,steps?:number[],fromZero?:boolean,tickDisplay?:(v:number)=>string
}){
 const values=a.filter(isReading);
 if(!values.length)return <p>Sin lecturas</p>;
 const low=Math.min(...values),high=Math.max(...values);
 const padding=Math.max(minStep/2,(high-low)*.08);
 const min=fromZero?0:Math.max(0,low-padding);
 const max=high+padding;
 const targetStep=Math.max(minStep,(max-min)/4);
 const magnitude=10**Math.floor(Math.log10(targetStep));
 const step=steps?.find(v=>v>=targetStep)??[1,2,2.5,5,10].map(v=>v*magnitude).find(v=>v>=targetStep)??10*magnitude;
 const firstTick=Math.floor(min/step),lastTick=Math.ceil(max/step);
 const ticks=Array.from({length:lastTick-firstTick+1},(_,i)=>(lastTick-i)*step);
 const y=(v:number)=>112-104*(v-firstTick*step)/((lastTick-firstTick)*step);
 const slot=300/a.length;
 const width=Math.min(26,slot*.74);
 const x=(i:number)=>slot*(i+.5);
 const chartLabel=`Lecturas entre ${display(low)} y ${display(high)}`+(mean===undefined?"":`. Línea punteada en el promedio de ${display(mean)}`);
 return <figure className={s.plot+" "+s.trackerPlot}>
 <div className={s.trackerAxis} aria-hidden="true">{ticks.map(tick=><span key={tick} style={{top:y(tick)/1.2+"%"}}>{tickDisplay(tick)}</span>)}</div>
 <svg viewBox="0 0 300 120" preserveAspectRatio="none" role="img" aria-label={chartLabel}>
 {ticks.map(tick=><path key={tick} d={"M0 "+y(tick)+"H300"} stroke="currentColor" opacity=".25"/>)}
 {a.map((v,i)=>isReading(v)&&
 <rect key={i} x={x(i)-width/2} y={y(v)} width={width} height={112-y(v)} rx={Math.min(2,width/2)} fill={color}>
 <title>{labels[i]} · {display(v)}</title></rect>)}
 {mean!==undefined&&<path d={"M0 "+y(mean)+"H300"} className={s.meanLine} vectorEffect="non-scaling-stroke"/>}
 </svg>
 <footer><span>{labels[0]}</span><span>{a.length>3&&labels[Math.floor(a.length/2)]}</span><span>{a.length>1&&labels.at(-1)}</span></footer>
 </figure>;
}
function Home({d,save}:{d:Data}&Action){
 const {day,report:r,prefs:p}=d;
 const details=[duration(day.sleep),fmt(day.hrv," ms")+" · "+fmt(day.pulse," lpm"),fmt(day.steps)+" / "+fmt(p.steps),fmt(day.food," / 5"),fmt(day.mood," / 5")];
 return <><div className={s.hero}>
 <div><small>HOY　 /　 {stamp(d.today)}　 ·　 SANTIAGO</small><h2>Cortex Wellbeing Score</h2>
 <div className={s.ring}><svg viewBox="0 0 240 240">
 {r.parts.map((part,i)=>{
 const offset=r.parts.slice(0,i).reduce((a,b)=>a+b.weight,0);
 return [false,true].map(fill=><circle key={i+String(fill)} r="101" cx="120" cy="120" fill="none" stroke={fill?colors[i]:"#36534f"} strokeWidth="15" pathLength="100" strokeDasharray={(part.weight-.9)*(fill?(part.value??0)/100:1)+" 100"} strokeDashoffset={-offset} transform="rotate(-90 120 120)"/>);
 })}</svg><div><strong>{r.total??"—"}</strong><span>de 100</span></div></div>
 <p>{r.coverage<100?"Provisional":"Hoy"} · {r.coverage}% de cobertura</p></div>
 <div>{r.parts.map((v,i)=><a key={v.label} href={["#tracker","#tracker","#tracker","#food","#checkin"][i]} onClick={e=>{if(i===4){e.preventDefault();document.getElementById("checkin")?.scrollIntoView();}}}>
 <header><b>{v.label} <small>· {v.weight}%</small></b><b>{v.value??"—"}</b></header>
 <progress value={v.value??0} max={100} style={{accentColor:colors[i]}}/><span>{details[i]}</span></a>)}</div>
 </div>
 <div className={s.grid}>
 <section><h3>Últimos 7 días</h3><Plot a={d.trend.map(t=>t.value)} labels={d.trend.map(t=>stamp(t.date))} color="#21b58c"/><p>Los días con distinta cobertura pueden variar.</p></section>
 <section id="checkin"><h3>¿Cómo te sientes?</h3><p>De muy bajo a excelente</p><Rate value={day.mood} name="mood" save={save}/></section>
 <section><h3>Hoy · Entrenamiento</h3>
 <p>{day.plan?.status==="done"?"Completado ✓":day.plan?.status==="planned"?"Rutina abierta · "+day.plan.minutes+" min":d.trained?"Actividad registrada ✓":"Sin entrenamiento registrado"}</p>
 {day.plan&&<p>{Object.keys(day.plan.sets).length} series registradas</p>}
 {!!day.runs?.length&&<p>Trotadora · {numberCL(day.runs.reduce((n,r)=>n+r.minutes,0))} min · {numberCL(day.runs.reduce((n,r)=>n+r.km,0))} km</p>}
 <a href="#gym">Ver GYM ↗</a></section>
 <section><h3>Mañana</h3><p>{d.next?.status==="planned"?d.next.time+" · "+d.next.minutes+" min":d.next?.status==="rest"?"Descanso":"¿Entrenas por la mañana?"}</p><a href="#gym">Abrir GYM ↗</a></section>
 </div>
 <details><summary>Cómo se calcula</summary><p>Índice personal de hábitos. Sueño y pasos se comparan con tus metas hasta 100 puntos. Alimentación y bienestar usan tu valoración. La recuperación compara HRV y pulso en reposo con sus medianas previas (hasta 28 días, mínimo 5 registros por indicador). La referencia vale 85 y cada 1% de diferencia suma o resta un punto, en sentido inverso para el pulso. Se promedian los indicadores disponibles y se ajustan los pesos cuando faltan datos. El día en curso es parcial. No es una evaluación médica.</p></details></>;
}
function Rate({value,name,save}:{value?:number,name:string}&Action){
 return <div className={s.row}>{[1,2,3,4,5].map(v=><button aria-pressed={value===v} key={v} onClick={()=>save({op:"rating",key:name,value:v})}>{v}</button>)}</div>;
}
const labels={kcal:"Calorías (kcal)",protein:"Proteína (g)",carbs:"Carbohidratos (g)",fat:"Grasas (g)"};
function macros(n?:Nutrition){
 return nutrients.filter(k=>n?.[k]!=null).map(k=>numberCL(n![k]!)+" "+({kcal:"kcal",protein:"g proteína",carbs:"g carbohidratos",fat:"g grasas"})[k]).join(" · ");
}
function Food({d,save}:{d:Data}&Action){
 const [edit,select]=useState<Meal>(),[text,set]=useState(""),[slot,choose]=useState(slots[0]);
 const [error,fail]=useState("");
 const meals=d.day.meals??[],summary=mealSummary(meals,d.day.plan);
 const reset=()=>{select(undefined);set("");choose(slots[0]);fail("");};
 return <div className={s.split}><section><h2>Comidas de hoy</h2>
 <p>{macros(summary.totals)||"Envía una foto a Chazz o registra aquí lo que comiste."}</p>
 {!!meals.length&&<small>{meals.some(m=>m.estimated)?"El total incluye estimaciones.":"Total de valores registrados."} Las cifras faltantes no se suman.</small>}
 {(["kcal","protein"] as const).map(k=>{
   const goal=k==="kcal"?d.prefs.kcalGoal:d.prefs.proteinGoal;
   return goal>0?<p key={k}>{labels[k]} · {summary.totals[k]===undefined?"—":numberCL(summary.totals[k])} / {goal}</p>:null;
 })}
 <form key={edit?.id??"new"} onSubmit={async e=>{
  e.preventDefault();
  const form=e.currentTarget,data=new FormData(form),nutrition:Nutrition={};
  for(const k of nutrients){
    const raw=String(data.get(k)??"").trim();
    if(!raw)continue;
    const value=Number(raw.replace(",","."));
    if(!Number.isFinite(value)||value<0||value>(k==="kcal"?20000:2000)){fail("Revisa "+labels[k]);return;}
    nutrition[k]=value;
  }
  if(await save({op:"meal",slot,text,id:edit?.id,date:d.today,nutrition,estimated:data.has("estimated")})){form.reset();reset();}
 }}>
 <select aria-label="Comida" value={slot} onChange={e=>choose(e.target.value)}>{slots.map(v=><option key={v}>{v}</option>)}</select>
 <textarea required placeholder="¿Qué comiste?" maxLength={500} value={text} onChange={e=>set(e.target.value)}/>
 <div className={s.runFields}>{nutrients.map(k=><label key={k}>{labels[k]}<input name={k} inputMode="decimal" pattern="[0-9]+([.,][0-9]+)?" placeholder="—" defaultValue={edit?.nutrition?.[k]}/></label>)}</div>
 <label><input type="checkbox" name="estimated" defaultChecked={edit?.estimated}/> Estimación</label>
 {error&&<p role="alert">{error}</p>}
 <div className={s.row}><button className={s.primary}>{edit?"Guardar cambios":"Registrar"}</button>{edit&&<button type="button" onClick={reset}>Cancelar</button>}</div></form>
 {meals.map(m=><article key={m.id}><header><b>{m.slot}{m.estimated&&" · Estimación"}</b><button onClick={()=>{choose(m.slot);set(m.text);select(m);fail("");}}>Editar</button></header><p>{m.text}</p>
 {macros(m.nutrition)?<p><strong>{macros(m.nutrition)}</strong></p>:<p>Sin valores nutricionales. Puedes completar la porción o ingresar los valores en Editar.</p>}
 {m.workoutDate&&<a href="#gym">Entrenamiento · {m.workoutDate} · {summary.series} series</a>}
 <button onClick={()=>save({op:"deleteMeal",id:m.id})}>Eliminar</button></article>)}
 </section><div>
 <section><h3>¿Cómo comiste hoy?</h3><p>De muy lejos a muy cerca de tu objetivo</p><Rate name="food" value={d.day.food} save={save}/></section></div></div>;
}
function Tracker({d,n,range,save}:{d:Data,n:number,range:(n:number)=>void}&Action){
 const [kind,filter]=useState(""),[night,pick]=useState("");
 const days=d.days.slice(-n),sessions=d.sessions.filter(t=>!kind||t.name===kind);
 const nights=days.filter(t=>t.sleepDetail).reverse(),rest=nights.find(t=>t.date===night)??nights[0];
 return <><div className={s.row}>{[1,7,30,60,90,180].map(v=><button key={v} aria-pressed={n===v} onClick={()=>range(v)}>{v===1?"Hoy":v+"d"}</button>)}</div>
 <div className={s.grid}>{(["steps","sleep","pulse","hrv","kcal"] as const).map((k,i)=>{
 const a=days.map(t=>t[k]),values=a.filter(isReading);
 const avg=trackerMean(values);
 const unit=["",""," lpm"," ms"," kcal"][i];
 const display=(v?:number)=>v==null?"—":k==="sleep"?duration(Math.round(v)):fmt(k==="steps"?Math.round(v):v,unit);
 const title=["Pasos","Sueño","Pulso en reposo","Variabilidad cardíaca","Gasto calórico"][i];
 const caption=n===1?(values.length?"Lectura de hoy":"Sin lectura hoy"):
   values.length===n?`Promedio de ${n} días`:values.length?`Promedio · ${values.length} de ${n} días con datos`:`Sin lecturas en ${n} días`;
 return <section key={k}><h3 className={s.trackerHeading}>{title}: <strong>{display(avg)}</strong></h3><small className={s.trackerCaption}>{caption}</small>
 <TrackerChart a={a} labels={days.map(t=>stamp(t.date))} color={colors[i]} display={display} mean={n===1?undefined:avg}
 fromZero={k==="steps"} minStep={[1,30,2,1,100][i]} steps={k==="sleep"?[30,60,90,120,180,240,360,480]:undefined}
 tickDisplay={k==="sleep"?sleepTick:v=>fmt(v,unit)}/>
 <details><summary>Lecturas</summary>{days.slice().reverse().map(t=><header key={t.date}>{stamp(t.date)}<b>{display(t[k])}</b></header>)}</details></section>;})}
 <section><h3>Composición corporal</h3><small>Lecturas del período o las últimas 4 si hay menos</small>
 {(["kg","fat","muscle"] as const).map((k,i)=>{
 const a=d.days.filter(t=>isReading(t[k])).slice(-Math.max(4,days.filter(t=>isReading(t[k])).length));
 const unit=i===1?" %":" kg";
 return <div key={k}><header>{["Peso","Grasa","Músculo"][i]}<b>{fmt(a.at(-1)?.[k],unit)}</b></header>
 {a.length>0&&<TrackerChart a={a.map(t=>t[k])} labels={a.map(t=>stamp(t.date))} color={colors[i]} display={v=>fmt(v,unit)}
 mean={a.length>1?trackerMean(a.map(t=>t[k]).filter(isReading)):undefined} minStep={.5}/>}</div>;})}
 <details><summary>Registrar hoy</summary><form onSubmit={async e=>{e.preventDefault();const f=e.currentTarget;const b=Object.fromEntries([...new FormData(f)].filter(x=>x[1]).map(([k,v])=>[k,+v]));if(await save({op:"body",...b}))f.reset();}}>
 {["kg","fat","muscle"].map((k,i)=><input key={k} type="number" min=".1" step=".1" name={k} placeholder={["Peso kg","Grasa %","Músculo kg"][i]}/>)}<button>Guardar</button></form></details></section></div>
 <header><h2>Actividad física</h2><select aria-label="Actividad" value={kind} onChange={e=>filter(e.target.value)}><option value="">Todas</option>{Array.from(new Set(d.sessions.map(t=>t.name))).map(v=><option key={v}>{v}</option>)}</select></header>
 <p>{sessions.length} sesiones · {duration(sessions.reduce((a,t)=>a+(t.mins??0),0))}</p>
 {sessions.map((t,i)=><Activity key={t.start+i} t={t} prev={sessions.slice(i+1).find(x=>x.name===t.name)}/>)}
 <section><header><h2>Sueño y recuperación</h2><select aria-label="Noche" value={rest?.date??""} onChange={e=>pick(e.target.value)}>{nights.map(t=><option key={t.date} value={t.date}>{stamp(t.date)}</option>)}</select></header>
 <p style={{whiteSpace:"pre-line"}}>{rest?.sleepDetail??"Sin registros de sueño"}</p>
 {rest&&<b>HRV {fmt(rest.hrv," ms")} · SpO₂ (UTC) {fmt(rest.oxygen," %")} · Pulso {fmt(rest.pulse," lpm")} · Respiración {fmt(rest.resp," rpm")}</b>}</section></>;
}
const zoneLabels=["Leve","Moderada","Vigorosa","Máxima"];
const zoneColors=["var(--zone-light)","var(--zone-moderate)","var(--zone-vigorous)","var(--zone-peak)"];
const zoneIndex=(bpm:number,thresholds:ZoneThresholds)=>thresholds.filter(limit=>bpm>=limit).length;
const activityClock=new Intl.DateTimeFormat("es-CL",{timeZone:"America/Santiago",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
type ActivityPulse={pulse:(number|null)[],thresholds?:ZoneThresholds};

function Activity({t,prev}:{t:Session,prev?:Session}){
 const [data,setData]=useState<ActivityPulse>(),[loading,setLoading]=useState(false),[error,setError]=useState(false);
 async function readPulse(){
   if(loading||data)return;
   setLoading(true);setError(false);
   try{
     const result:ActivityPulse=await (await send({op:"pulse",date:t.date,start:t.start,end:t.end})).json();
     if(!Array.isArray(result.pulse))throw Error();
     setData(result);
   }catch{setError(true);}finally{setLoading(false);}
 }
 const date=new Date(t.date+"T12:00:00").toLocaleDateString("es-CL",{weekday:"short",day:"numeric",month:"short"}).replaceAll(".","");
 const seconds=t.seconds??(t.mins==null?undefined:t.mins*60);
 const time=seconds==null?"—":duration(Math.floor(seconds/60))+(seconds%60?" "+seconds%60+" s":"");
 const metrics=[
   ["Calorías",fmt(t.kcal," kcal")],["Distancia",fmt(t.km," km")],
   ["Pasos",fmt(t.steps)],["Carga cardiovascular","Sin dato de sesión"],
 ] as const;
 const thresholds=data?.thresholds;
 let times=t.zoneTimes;
 const estimated=!times&&thresholds&&data?.pulse.some(isReading);
 if(estimated&&thresholds&&data){
   const elapsed=(Date.parse(t.end)-Date.parse(t.start))/1000;
   const totals=[0,0,0,0];
   data.pulse.forEach((bpm,i)=>{
     if(isReading(bpm))totals[zoneIndex(bpm,thresholds)]+=Math.max(0,Math.min(60,elapsed-i*60));
   });
   times={light:totals[0],moderate:totals[1],vigorous:totals[2],peak:totals[3]};
 }
 return <details className={s.activity} onToggle={e=>{if(e.currentTarget.open)void readPulse();}}>
 <summary>
 <span className={s.activityTitle}><strong className={s.activityName}>{t.name}</strong>
 <span className={s.activityDate}><span>{date}</span><span>· {activityClock.format(new Date(t.start))}–{activityClock.format(new Date(t.end))}</span><span>· Fitbit</span></span></span>
 <span className={s.headMetrics}><span><small>Duración</small><b>{time}</b></span>
 {t.kcal!=null&&<span><small>Calorías</small><b>{fmt(t.kcal," kcal")}</b></span>}</span>
 <span className={s.disclosure} aria-hidden="true"/></summary>
 <div className={s.activityBody}>
 <div className={s.pulseLegend}><h3>Pulso en el tiempo</h3>
 {t.pulse!=null&&<span><b>{fmt(t.pulse)}</b> lpm promedio</span>}</div>
 {data?<SessionPulse values={data.pulse} start={t.start} thresholds={thresholds}/>:error?<p>Lecturas de pulso no disponibles. <button onClick={readPulse}>Reintentar</button></p>:<p>Cargando lecturas…</p>}
 <div className={s.activityZones}><h3>Tiempo en cada zona</h3>
 {times?<ZoneBreakdown times={times} estimated={Boolean(estimated)}/>:data||error?<p>Sin datos de zonas para esta sesión.</p>:<p>Cargando zonas…</p>}</div>
 <dl className={s.activityMetrics}>{metrics.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
 {t.zone!=null&&<details className={s.zoneNote}><summary>Cómo leer los tiempos y los {fmt(t.zone)} minutos en zona activa</summary>
 <p>El gráfico de zonas muestra tiempo de sesión. Fitbit cuenta un minuto en zona activa por minuto en intensidad moderada y dos por minuto en vigorosa o máxima.</p></details>}
 {prev&&<div className={s.compare}><h3>Comparación con la sesión anterior</h3>
 <table><thead><tr><th>{t.name}</th><th>Esta sesión</th><th>{stamp(prev.date)}</th></tr></thead>
 <tbody>{([["Duración",t.mins,prev.mins," min"],["Distancia",t.km,prev.km," km"],["Energía",t.kcal,prev.kcal," kcal"],["Pulso medio",t.pulse,prev.pulse," lpm"]] as const)
 .filter(([,a,b])=>a!=null||b!=null).map(([label,a,b,unit])=><tr key={label}><th>{label}</th><td>{fmt(a,unit)}</td><td>{fmt(b,unit)}</td></tr>)}</tbody></table></div>}
 </div></details>;
}

function ZoneBreakdown({times,estimated}:{times:ZoneTimes,estimated:boolean}){
 const total=heartZones.reduce((sum,zone)=>sum+(times[zone]??0),0);
 return <>
 {total>0&&<div className={s.zoneBar} aria-hidden="true">{heartZones.map((zone,i)=>{
   const seconds=times[zone]??0;
   return seconds>0&&<span key={zone} style={{width:100*seconds/total+"%",background:zoneColors[i]}}/>;
 })}</div>}
 <dl className={s.zoneTimes}>{heartZones.map((zone,i)=>{
   const seconds=times[zone];
   const value=seconds===undefined?"—":seconds>0&&seconds<60?"≈1 min":fmt(Math.round(seconds/60)," min");
   return <div key={zone}><dt><span aria-hidden="true" style={{background:zoneColors[i]}}/>{zoneLabels[i]}
   {total>0&&seconds!==undefined&&seconds/total>=.1&&" · "+Math.round(seconds/total*100)+" %"}</dt><dd>{value}</dd></div>;
 })}</dl>
 {estimated&&<small>Estimado con el pulso registrado y las zonas de Fitbit del día.</small>}
 </>;
}

function SessionPulse({values,start,thresholds}:{values:(number|null)[],start:string,thresholds?:ZoneThresholds}){
 const readings=values.filter(isReading);
 const [index,select]=useState<number>();
 const gradient=useId();
 if(!readings.length)return <p>Fitbit aún no tiene lecturas de pulso para esta sesión.</p>;
 const low=Math.min(...readings),high=Math.max(...readings);
 const bottom=Math.floor((low-1)/10)*10,top=Math.ceil((high+1)/10)*10;
 const ticks=Array.from({length:4},(_,i)=>top-i*(top-bottom)/3);
 const x=(minute:number)=>values.length===1?500:4+minute*992/(values.length-1);
 const y=(v:number)=>8+112*(top-v)/(top-bottom);
 const timeAt=(minute:number)=>activityClock.format(new Date(Date.parse(start)+minute*60000));
 const path=values.map((v,i)=>isReading(v)?(isReading(values[i-1])?"L":"M")+x(i)+" "+y(v):"").join(" ");
 const selected=index??Math.max(0,values.findIndex(isReading));
 const reading=isReading(values[selected])?fmt(values[selected]," lpm"):"Sin lectura";
 return <>
 <div className={s.pulseGraph}>
 <div className={s.pulseTicks} aria-hidden="true">{ticks.map(tick=><span key={tick} style={{top:y(tick)/1.28+"%"}}>{Math.round(tick)}</span>)}</div>
 <svg role="img" aria-label={`Frecuencia cardíaca por minuto, entre ${low} y ${high} lpm`} viewBox="0 0 1000 128" preserveAspectRatio="none"
 onPointerDown={event=>{
   const bounds=event.currentTarget.getBoundingClientRect();
   const offset=(event.clientX-bounds.left)/bounds.width;
   select(Math.max(0,Math.min(values.length-1,Math.round(offset*(values.length-1)))));
 }}>
 {thresholds&&<defs><linearGradient id={gradient} x1="0" x2="0" y1="8" y2="120" gradientUnits="userSpaceOnUse">
   <stop offset="0" stopColor={zoneColors[zoneIndex(top,thresholds)]}/>
   {[...thresholds].reverse().flatMap((limit,i)=>limit>bottom&&limit<top?[
     <stop key={limit+"upper"} offset={(top-limit)/(top-bottom)} stopColor={zoneColors[3-i]}/>,
     <stop key={limit+"lower"} offset={(top-limit)/(top-bottom)} stopColor={zoneColors[2-i]}/>,
   ]:[])}
   <stop offset="1" stopColor={zoneColors[zoneIndex(bottom,thresholds)]}/>
 </linearGradient></defs>}
 {ticks.map(tick=><path key={tick} d={"M0 "+y(tick)+"H1000"} stroke="currentColor" opacity=".17" strokeDasharray="4 5"/>)}
 <path d={path} fill="none" stroke={thresholds?`url(#${gradient})`:"var(--green)"} strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round"/>
 {values.map((v,i)=>isReading(v)&&!isReading(values[i-1])&&!isReading(values[i+1])?
 <path key={i} d={`M${x(i)} ${y(v)}h.01`} stroke={thresholds?zoneColors[zoneIndex(v,thresholds)]:"var(--green)"} strokeWidth="4" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>:null)}
 {index!==undefined&&<line x1={x(index)} x2={x(index)} y1="0" y2="128" stroke="currentColor" strokeDasharray="3 3"/>}
 </svg></div>
 <div className={s.axis}><span>{timeAt(0)}</span>{values.length>2&&<span>{timeAt(Math.floor(values.length/2))}</span>}
 {values.length>1&&<span>{timeAt(values.length-1)}</span>}</div>
 {values.length>1&&<label className={s.pulseSlider}><output>{timeAt(selected)} · {reading}</output>
 <input aria-label="Explorar pulso por minuto" type="range" min="0" max={values.length-1} value={selected} onChange={e=>select(+e.target.value)} /></label>}
 </>;
}
function Settings({p,save}:{p:Prefs}&Action){
 const [v,set]=useState(p),[ok,done]=useState(false);
 return <section><h2>Chazz · Telegram</h2><p>Hora de Santiago. Las preguntas de gimnasio y peso se integran en los reportes.</p>
 <form onChange={()=>done(false)} onSubmit={async e=>{e.preventDefault();done(await save({op:"settings",p:v}));}}>
 {(["morning","evening","gym","weighing","meals","humor"] as const).map((k,i)=><label key={k}><input type="checkbox" checked={v[k]} onChange={()=>set({...v,[k]:!v[k]})}/> {["Resumen 08:30","Cierre 21:30","Gimnasio matinal","Pesaje semanal","Preguntar por comidas pendientes","Sarcasmo al confirmar una falta"][i]}</label>)}
 {(["breakfast","lunch","lead","sleep","steps"] as const).map((k,i)=><label key={k}>{["Desayuno","Almuerzo","Aviso previo (15, 30, 45 o 60 min)","Sueño (min)","Pasos"][i]}<input required type={i<2?"time":"number"} value={v[k]} onChange={e=>set({...v,[k]:i<2?e.target.value:+e.target.value})}/></label>)}
 <h3>Metas nutricionales diarias</h3><small>Usa 0 para dejar una meta sin definir.</small>
 {(["kcalGoal","proteinGoal"] as const).map((k,i)=><label key={k}>{i?"Proteína (g)":"Energía (kcal)"}<input type="number" min="0" max={i?2000:20000} step="any" value={v[k]??0} onFocus={e=>e.target.select()} onChange={e=>set({...v,[k]:+e.target.value})}/></label>)}
 <button className={s.primary}>{ok?"Guardado ✓":"Guardar ajustes"}</button></form></section>;
}
function Exams({d,save}:{d:Data}&Action){
 const [error,set]=useState("");
 return <section><h2>Archivo médico</h2><p>PDF privado · hasta 3,8 MB · fecha de carga</p><input aria-label="Subir PDF" type="file" accept="application/pdf" onChange={e=>{const f=e.target.files?.[0];if(f&&f.size<=3800000&&f.type==="application/pdf"){set("");save(f);}else set("Elige un PDF de hasta 3,8 MB.");e.target.value="";}}/>{error}
 {d.files.map(f=><article key={f.id}><p>{f.date} · {f.name}</p><button onClick={async()=>{try{const a=document.createElement("a");a.href=URL.createObjectURL(await (await send({op:"download",id:f.id})).blob());a.download=f.name+".pdf";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);}catch{set("Error de descarga");}}}>Descargar</button> <button onClick={()=>confirm("¿Eliminar "+f.name+"?")&&save({op:"remove",id:f.id})}>Eliminar</button></article>)}</section>;
}
function ExerciseImage({name}:{name:string}){
 const i=movements.findIndex(m=>m[0]===name);
 if(i<0)return null;
 const tile=coreExercises.indexOf(name);
 const image=name===shoulderSwirl?"/gym-shoulder-swirl.webp":name===ezCurl?"/gym-ez.webp":name===abductor?"/gym-abductor.webp":name===ropePushdown?"/gym-triceps.webp":name===legPress?"/gym-leg-press.webp":name==="Remo sentado"?"/gym-low-row.webp":null;
 return <div className={s.pose} role="img" aria-label={exerciseLabel(name)} style={tile>=0?{backgroundImage:"url(/gym-core.webp)",backgroundSize:"200% 200%",backgroundPosition:(tile%2)*100+"% "+Math.floor(tile/2)*100+"%"}:name===goblet||name===inclinePress?{backgroundImage:"url(/gym-dumbbells.webp)",backgroundSize:"100% 200%",backgroundPosition:name===goblet?"center top":"center bottom"}:image?{backgroundImage:"url("+image+")",backgroundSize:"contain",backgroundPosition:"center"}:{backgroundPosition:(i%3)*50+"% "+Math.floor(i/3)*100/3+"%"}}/>;
}
function Gym({d,save:persist}:{d:Data}&Action){
 const todayPlan=d.plans.find(t=>t.date===d.today)?.plan;
 const [editingDate,selectDate]=useState("");
 const [next,choose]=useState(!todayPlan&&!d.runs?.some(r=>r.date===d.today)&&d.plans.some(t=>t.date===d.tomorrow));
 const tomorrow=!editingDate&&(todayPlan?.status==="done"||next);
 const date=editingDate||(tomorrow?d.tomorrow:d.today);
 const runs=(d.runs??[]).filter(r=>r.date===date);
 const [draft,setDraft]=useState<RunDraft>();
 const [time,set]=useState("07:30"),[minutes,change]=useState(60);
 const original=d.plans.find(t=>t.date===date)?.plan;
 const plan=editingDate&&original?.status==="done"?{...original,status:"planned" as const}:original;
 const save:Save=payload=>persist(editingDate?{...payload,workoutDate:editingDate}:payload);
 const [sessions,setSessions]=useState<Session[]>([]);
 const [syncing,syncState]=useState(false),[syncError,syncFail]=useState("");
 const [revision,reload]=useState(0);
 useEffect(()=>{
   let active=true;
   const read=()=>send({op:"gymSessions"}).then(r=>r.json()).then(data=>{
     if(active)setSessions(data.sessions??[]);
   }).catch(()=>{if(active)syncFail("No se pudo consultar Fitbit.");});
   read();
   window.addEventListener("focus",read);
   return ()=>{active=false;window.removeEventListener("focus",read);};
 },[revision]);
 async function syncFitbit(){
   if(syncing)return;
   syncState(true);syncFail("");
   try{
     const res=await fetch("/api/health-sync",{method:"POST",headers:{"X-Terrier-Sync":"week"}});
     if(!res.ok)throw Error();
     const result=await res.json();
     if(!result.completed||result.failed?.includes("Entrenamientos"))throw Error();
   }catch{syncFail("No se pudo actualizar Fitbit. Se muestran los datos disponibles.");}
   finally{reload(v=>v+1);syncState(false);}
 }
 const previous=d.plans.filter(t=>t.date<date).map(t=>t.plan);
 const options=movements.filter(([name])=>!plan?.list.includes(name));
 const [editing,edit]=useState("");
 const status=(status:string)=>save({op:"status",tomorrow,status});
 const remove=(name:string)=>{
   if(!plan)return;
   const expected=savedSeries(plan,name);
   const warning=expected.length===0?"Podrás volver a agregarlo.":expected.length===1?
     "Se eliminará la serie guardada de este ejercicio.":"Se eliminarán las "+expected.length+" series guardadas de este ejercicio.";
   if(confirm("¿Quitar "+exerciseLabel(name)+" de la rutina de "+(editingDate?stamp(date):tomorrow?"mañana":"hoy")+"?\n"+warning)){
     save({op:"removeExercise",name,tomorrow,date,expected});
   }
 };
 const finish=()=>{
   const count=Object.keys(plan?.sets??{}).length;
   if(confirm("¿Finalizar el entrenamiento de hoy?\n"+workoutSummary(count,runs)+"."+" Solo se conservarán los datos guardados. Puedes volver a abrirlo hoy."))status("done").then(ok=>{if(ok)void syncFitbit();});
 };
 const locked=!!draft||!!editing;
 const focusBuilder=()=>requestAnimationFrame(()=>document.getElementById("gym-builder")?.scrollIntoView({block:"start"}));
 const startEditing=(day:string)=>{
   if(!day||(day===d.today&&todayPlan?.status!=="done"))choose(false);
   else selectDate(day);
   focusBuilder();
 };
 const endEditing=()=>{
   selectDate("");
   requestAnimationFrame(()=>document.getElementById("gym-"+date)?.scrollIntoView({block:"start"}));
 };
 return <GymHistory d={d} sessions={sessions} save={persist} startEditing={startEditing}
   locked={locked||!!editingDate} sync={syncFitbit} syncing={syncing} syncError={syncError}>
 <section id="gym-builder" className={s.builder} key={date}>
 <header><h2>{editingDate?"Editar workout · "+stamp(date):"Armar workout"}</h2>
 {editingDate?<button disabled={locked} onClick={endEditing}>Terminar edición</button>:
 todayPlan?.status==="done"?<b>Mañana · {stamp(date)}</b>:
 <div className={s.switcher}>{["Hoy","Mañana"].map((v,i)=><button key={v} disabled={locked} aria-pressed={tomorrow===!!i} onClick={()=>choose(!!i)}>{v}</button>)}</div>}
 </header>
 {editingDate?<small>Los cambios se guardan al registrar cada serie o trote.</small>:plan?.status==="planned"?<b>{plan.time} · {plan.minutes} min previstos</b>:plan?.status==="rest"?<small>Descanso</small>:null}
 {!editingDate&&!Object.keys(plan?.sets??{}).length&&plan?.status!=="done"&&<div className={s.row}><input aria-label="Hora" type="time" value={time} onChange={e=>set(e.target.value)}/><select aria-label="Duración" value={minutes} onChange={e=>change(+e.target.value)}>{[30,40,45,50,60].map(n=><option key={n} value={n}>{n} min</option>)}</select><button className={s.primary} onClick={()=>save({op:"plan",time,minutes,tomorrow})}>Preparar rutina</button><button onClick={()=>status("rest")}>Descanso</button></div>}
 {!tomorrow&&plan?.status!=="done"&&<Treadmill today={date} runs={runs} save={save} draft={draft} setDraft={setDraft}/>}
 {plan?.status==="planned"&&<><p>{plan.guide??"5 min de entrada en calor · 3 series iniciales por ejercicio · 8–12 repeticiones orientativas · pausa entre series. Usa una carga cómoda y omite cualquier movimiento que cause molestias."}</p>
 {plan.list.map(name=>{
 const i=movements.findIndex(m=>m[0]===name),unloaded=bodyweight(name);
 return <article key={String(tomorrow)+name}>
 <header className={s.movement}><div><small>{movements[i][1]}{unloaded?" · Peso corporal":""}</small><h3>{exerciseLabel(name)}</h3></div>
 <ExerciseImage name={name}/></header>
 <p>{movements[i][2]} {plan.targets?.[name]&&<b>{plan.targets[name]} reps</b>}</p>
 {tomorrow?<p>{setCount(plan,name)} series</p>:Array.from({length:setCount(plan,name)},(_,index)=>{
 const id=name+"-"+index,entry=plan.sets[id],before=priorSet(previous,name,index);
 const closeEditor=()=>edit("");
 return entry&&editing!==id?<div className={s.row} key={id}>
 <button className={s.logged} disabled={!!editing} onClick={()=>edit(id)}>✓ {index+1} · {displaySet(name,entry)} <small>Editar</small></button>
 </div>:
 <div key={id}>
 <form className={s.series} onSubmit={async e=>{
   e.preventDefault();
   const f=new FormData(e.currentTarget),raw=String(f.get("kg")??"").trim();
   const values=name===plank?{seconds:Number(f.get("seconds"))}:{kg:raw?Number(raw.replace(",",".")):undefined,reps:Number(f.get("reps"))};
   if(await save({op:"set",name,index,...values})&&entry)closeEditor();
 }}>
 <span>{index+1}</span>
 {!unloaded&&<label>{name===shoulderSwirl?"Kg del balón":"Kilos"}<input name="kg" type="text" inputMode="decimal" pattern="[0-9]+([.,][0-9]{1,2})?" title="Usa kilos, por ejemplo 12,5" placeholder="Opcional" defaultValue={(entry?entry.kg:before.kg)?.toString().replace(".",",")} onFocus={e=>e.target.select()}/></label>}
 {name===plank?<label>Segundos<input type="number" inputMode="numeric" min={1} max={86400} name="seconds" required defaultValue={entry?.seconds??before.seconds??30} onFocus={e=>e.target.select()}/></label>:
 <label>Reps<input type="text" inputMode="numeric" pattern="[0-9]+" name="reps" required defaultValue={entry?.reps??before.reps??(plan.targets?.[name]?parseInt(plan.targets[name]):name===legPress?12:10)} onFocus={e=>e.target.select()}/></label>}
 <button className={s.primary}>{entry?"Guardar":"✓ Serie"}</button></form>
 {entry&&<div className={s.row}>
 <button onClick={closeEditor}>Cancelar</button>
 <button onClick={async()=>{if(confirm("¿Deshacer esta serie?")&&await save({op:"set",name,index,undo:true}))closeEditor();}}>Deshacer serie</button>
 </div>}
 </div>;})}
 <div className={s.row}>
 <button className={s.extra} onClick={()=>save({op:"addSet",name,tomorrow})}>+ Agregar serie</button>
 <button className={s.removeExercise} disabled={!!editing} onClick={()=>remove(name)}>Quitar ejercicio</button>
 </div>
 </article>;})}
 {!!options.length&&<form key={String(tomorrow)+options.length} className={s.row} onSubmit={e=>{
   e.preventDefault();save({op:"addExercise",tomorrow,name:new FormData(e.currentTarget).get("exercise")});
 }}>
 <select name="exercise" aria-label="Ejercicio adicional" defaultValue="" required><option disabled value="">Elegir ejercicio</option>
 {options.map(([name])=><option key={name} value={name}>{exerciseLabel(name)}</option>)}</select>
 <button>+ Agregar ejercicio</button></form>}
 {!tomorrow&&!editingDate&&<button className={s.primary} onClick={finish} disabled={!!editing||!!draft}>Finalizar entrenamiento</button>
 }
 {!tomorrow&&draft&&<p>Guarda o cancela el trote antes de finalizar.</p>}
 {!tomorrow&&editing&&<p>Guarda o cancela la edición de la serie antes de finalizar.</p>}</>}
 {editingDate&&<button disabled={locked} className={s.primary} onClick={endEditing}>Volver al detalle</button>}
 </section>
 </GymHistory>;
}

function sessionText(session:Session){
 const sec=session.seconds??Math.round((Date.parse(session.end)-Date.parse(session.start))/1000);
 const elapsed=[Math.floor(sec/3600),Math.floor(sec/60)%60,sec%60].map(v=>String(v).padStart(2,"0")).join(":");
 return "Fitbit · "+clock(session.start)+" · "+elapsed+(session.elapsedOnly?" transcurrido":" activo");
}
function GymHistory({d,sessions,save,startEditing,locked,sync,syncing,syncError,children}:{
 d:Data,sessions:Session[],startEditing:(date:string)=>void,locked:boolean,
 sync:()=>void,syncing:boolean,syncError:string,children:ReactNode
}&Action){
 const [span,changeSpan]=useState(30);
 const dates=Array.from({length:span},(_,i)=>addDays(d.today,i-span+1));
 const days=gymDays(d.plans,d.runs??[],sessions,d.today).filter(day=>day.date>=dates[0]);
 const active=new Set(days.map(day=>day.date));
 const removeWorkout=(date:string,plan:Plan|undefined,runs:Run[])=>{
   const label=date.split("-").reverse().join("/");
   const count=Object.keys(plan?.sets??{}).length;
   if(confirm("¿Eliminar el workout del "+label+"?\nSe borrarán "+count+" series y "+runs.length+" tramos de trotadora de GYM. Se conservarán las lecturas de Fitbit y las comidas. Esta acción no se puede deshacer.")){
     save({op:"deleteWorkout",workoutDate:date,plan:plan??null,runs:runs.map(({id,minutes,km,incline})=>({id,minutes,km,incline}))});
   }
 };
 const show=(date:string)=>{
   const node=document.getElementById("gym-"+date);
   if(node instanceof HTMLDetailsElement){
     node.open=true;
     node.querySelector("summary")?.focus({preventScroll:true});
     node.scrollIntoView({block:"start"});
   }
 };
 return <>
 <section className={s.compact}>
 <header><h2>Calendario</h2>
 <small>{active.size} {active.size===1?"día activo":"días activos"} · {stamp(dates[0])} – {stamp(d.today)}</small>
 <select aria-label="Período de actividad" value={span} onChange={e=>changeSpan(Number(e.target.value))}>
 {[7,30,60,90].map(n=><option key={n} value={n}>Últimos {n} días</option>)}</select></header>
 <div className={s.calendar} data-span={span}>
 {["Lu","Ma","Mi","Ju","Vi","Sá","Do"].map(w=><small className={s.weekday} key={w}>{w}</small>)}
 {dates.map((date,i)=>{
   const dt=new Date(date+"T12:00:00");
   const label=date.split("-").reverse().join("/");
   const current=date===d.today?"date":undefined;
   const caption=i===0||dt.getDate()===1?dt.toLocaleDateString("es-CL",{month:"short"}).replace(".",""):["Do","Lu","Ma","Mi","Ju","Vi","Sá"][dt.getDay()];
   return <div key={date} style={i===0?{"--first":(dt.getDay()+6)%7+1} as React.CSSProperties:undefined}><small>{caption}</small>
     {active.has(date)?<button aria-current={current} aria-label={label+" con actividad"} title={label} onClick={()=>show(date)}>{dt.getDate()}</button>:
      <span aria-current={current} title={label}>{dt.getDate()}</span>}
   </div>;
 })}
 </div>
 </section>
 {children}
 <header><h2>Detalle de workouts</h2><button onClick={sync} disabled={syncing}>{syncing?"Actualizando…":"Actualizar Fitbit"}</button></header>
 {syncError&&<p role="status">{syncError}</p>}
 {!days.length&&<p>Sin actividad registrada en este período.</p>}
 {days.map(({date,plan,runs,sessions})=>{
   const matched=fitbitMatch(plan,sessions);
   const count=Object.keys(plan?.sets??{}).length;
   const groups=exerciseGroups(plan);
   const heading=count||runs.length?workoutSummary(count,runs):sessions.length?"Actividad Fitbit":"Sin series";
   return <details key={date} id={"gym-"+date} className={s.workout}>
     <summary>{date.split("-").reverse().join("/")} · {heading}
       {plan?.status==="planned"&&count>0?" · Sin finalizar":""}
       {matched&&<span>{matched.name} · {sessionText(matched)}</span>}
       {plan?.status==="done"&&!matched&&<span>{sessions.length?"Selecciona la sesión de Fitbit":"Duración pendiente de Fitbit"}</span>}
     </summary>
     {sessions.filter(item=>item!==matched).map(item=><div key={item.start+item.name} className={s.row}>
      <strong>{item.name}</strong><small>{sessionText(item)}</small>
      {plan?.status==="done"&&<button onClick={()=>save({op:"linkFitbit",date,start:item.start})}>Usar esta duración</button>}
     </div>)}
     {!!runs.length&&<h3>Trotadora</h3>}
     {runs.map((r,i)=><p key={r.id}>{runs.length>1?"Tramo "+(i+1)+" · ":""}{runText(r)}</p>)}
     <div className={s.tiles}>{groups.map(({name,rows})=>{
       const values=rows.map(({entry})=>displaySet(name,entry));
       const same=values.every(v=>v===values[0]);
       return <div key={name} className={s.tile}>
         <ExerciseImage name={name}/>
         <div><h3>{exerciseLabel(name)}</h3>
         <small>{rows.length===1?"1 serie":rows.length+" series"}</small>
         {same?<p>{values[0]}{rows.length>1?" por serie":""}</p>:rows.map(({index},i)=><p key={index}>Serie {index+1} · {values[i]}</p>)}
         </div>
       </div>;
     })}</div>
     {(plan||runs.length>0)&&<div className={s.row}>
       <button disabled={locked} onClick={()=>startEditing(date)}>Editar workout</button>
       {date===d.today&&plan?.status==="done"&&<button disabled={locked} onClick={async()=>{
         if(await save({op:"status",status:"planned",tomorrow:false})){
           startEditing("");
         }
       }}>Continuar entrenamiento</button>}
       <button disabled={locked} className={s.removeExercise} onClick={()=>removeWorkout(date,plan,runs)}>Eliminar workout</button>
     </div>}
   </details>;
 })}</>;
}
function workoutSummary(count:number,runs:Run[]){
 const series=count===1?"1 serie":count+" series";
 if(!runs.length)return series;
 const minutes=runs.reduce((total,r)=>total+r.minutes,0);
 const km=runs.reduce((total,r)=>total+r.km,0);
 return (count?series+" · ":"")+"Trotadora · "+numberCL(minutes)+" min · "+numberCL(km)+"\u00a0km";
}
function displaySet(name:string,entry:SetLog){
 if(entry.seconds!=null)return entry.seconds+" s";
 const weight=bodyweight(name)||entry.kg==null?"":entry.kg.toLocaleString("es-CL")+" kg × ";
 return weight+entry.reps+" reps";
}

const numberCL=(value:number)=>value.toLocaleString("es-CL",{maximumFractionDigits:2});
function runText(run:Run){
 return numberCL(run.minutes)+" min · "+numberCL(run.km)+" km · "+numberCL(run.incline)+" % · "+numberCL(averageSpeed(run.minutes,run.km)??0)+" km/h";
}
type RunDraft={id:string,minutes:string,km:string,incline:string};
function Treadmill({today,runs,save,draft,setDraft}:{today:string,runs:Run[],draft?:RunDraft,setDraft:(value:RunDraft|undefined)=>void}&Action){
 const [error,setError]=useState("");
 function open(run?:Run){
   setError("");
   setDraft({id:run?.id??crypto.randomUUID(),minutes:String(run?.minutes??""),km:String(run?.km??""),incline:String(run?.incline??0)});
 }
 const parse=(v:string)=>/^-?(?:[0-9]+(?:[.,][0-9]*)?|[.,][0-9]+)$/.test(v.trim())?Number(v.trim().replace(",",".")):NaN;
 const run=draft&&{id:draft.id,minutes:parse(draft.minutes),km:parse(draft.km),incline:parse(draft.incline)};
 const speed=run&&averageSpeed(run.minutes,run.km);
 return <div>
 <header><h3>Trotadora</h3>{!draft&&<button onClick={()=>open()}>+ Agregar trote</button>}</header>
 {runs.map(r=><div key={r.id} className={s.row}><span>{runText(r)}</span>{!draft&&<button onClick={()=>open(r)}>Editar</button>}</div>)}
 {draft&&run&&<form onSubmit={async e=>{
   e.preventDefault();
   if(!validRun(run)){setError("Revisa los minutos y kilómetros positivos y la inclinación entre −100 y 100 %.");return;}
   if(await save({op:"treadmill",date:today,...run}))setDraft(undefined);
   else setError("No se guardó el trote. Inténtalo de nuevo.");
 }}>
 <div className={s.runFields}>{(["minutes","km","incline"] as const).map((field,i)=>
 <label key={field}>{["Minutos","Distancia (km)","Inclinación (%)"][i]}
 <input inputMode="decimal" required value={draft[field]} onFocus={e=>e.target.select()} onChange={e=>{setError("");setDraft({...draft,[field]:e.target.value});}}/></label>)}</div>
 <output>Velocidad promedio · <strong>{speed?numberCL(speed)+" km/h":"—"}</strong></output>
 {error&&<span role="alert">{error}</span>}
 <div className={s.row}><button className={s.primary}>Guardar trote</button><button type="button" onClick={()=>setDraft(undefined)}>Cancelar</button></div>
 </form>}
 </div>;
}
