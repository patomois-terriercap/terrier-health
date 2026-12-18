export const preferences = {
  morning:true, evening:true, gym:true, weighing:true, meals:true, humor:true,
  breakfast:"10:30", lunch:"15:00", lead:30, steps:8000, sleep:450, water:2000
};
export type Prefs=typeof preferences;
export const slots=["Desayuno","Almuerzo","Cena","Colación"];
export type Meal={id:string,slot:string,text:string,estimated:boolean};
export type SetLog={kg:number,reps:number};
export type Plan={time:string,minutes:number,list:string[],status:"planned"|"done"|"missed"|"rest",sets:Record<string,SetLog>};
export type Journal={date:string, meals?:Meal[],water?:number,mood?:number,food?:number,kg?:number,fat?:number,muscle?:number,plan?:Plan};
export type Day=Journal & {steps?:number,sleep?:number,sleepDetail?:string,hrv?:number,pulse?:number,kcal?:number,oxygen?:number,resp?:number,temp?:number,km?:number};
export type Session={date:string,name:string,start:string,end:string,mins?:number,km?:number,kcal?:number,pulse?:number,steps?:number,zone?:number};
export const movements=[
 ["Sentadilla al banco","Piernas","Baja hacia el banco y vuelve a subir con control."],
 ["Remo sentado","Espalda","Acerca el agarre al torso sin inclinarte hacia atrás."],
 ["Press de pecho","Pecho","Empuja al frente y regresa lentamente."],
 ["Puente de glúteos","Cadera","Eleva la cadera con los pies apoyados."],
 ["Jalón al pecho","Espalda","Baja la barra hacia el pecho con control."],
 ["Elevación de talones","Pantorrillas","Eleva los talones y vuelve al suelo."],
 ["Extensión de piernas","Piernas","Extiende las rodillas sin impulso."],
 ["Curl de bíceps","Brazos","Flexiona los codos manteniéndolos junto al torso."],
 ["Flexión en pared","Pecho","Acerca el pecho a la pared y empuja."],
 ["Bisagra de cadera","Cadera","Lleva la cadera atrás con el tronco estable."],
 ["Apertura inversa","Espalda","Abre los brazos sin elevar los hombros."],
 ["Abducción de cadera","Piernas","Con apoyo, separa una pierna lateralmente y vuelve."]
];
export function workout(time:string,minutes:number,last?:Plan):Plan{
  const rotation=last?.list[0]===movements[0][0]?6:0;
  return {time,minutes,status:"planned",sets:{},list:movements.slice(rotation,rotation+minutes/10).map(x=>x[0])};
}
const cap=(n:number)=>Math.max(0,Math.min(100,Math.round(n)));
function relative(n:number|undefined,baseline:(number|undefined)[],sign:number){
  const a=baseline.filter((v):v is number=>v!==undefined&&v>0).sort((a,b)=>a-b);
  if(n===undefined||a.length<5)return;
  const median=a[Math.floor(a.length/2)];
  return cap(85+sign*100*(n/median-1));
}
export function score(history:Day[],p:Prefs){
  const day=history.at(-1)!,prior=history.slice(-29,-1);
  const recovery=[relative(day.hrv,prior.map(d=>d.hrv),1),relative(day.pulse,prior.map(d=>d.pulse),-1)].filter((v):v is number=>v!==undefined);
  const ratio=(n:number|undefined,target:number)=>n===undefined?undefined:cap(n/target*100);
  const values=[ratio(day.sleep,p.sleep),recovery.length?cap(recovery.reduce((a,b)=>a+b)/recovery.length):undefined,ratio(day.steps,p.steps),ratio(day.food,5),ratio(day.mood,5),ratio(day.water,p.water)];
  const parts=["Sueño","Recuperación","Actividad","Alimentación","Bienestar","Hidratación"].map((label,i)=>({label,weight:[25,20,20,20,10,5][i],value:values[i]}));
  const coverage=parts.reduce((s,x)=>s+(x.value===undefined?0:x.weight),0);
  return {parts,coverage,total:coverage?cap(parts.reduce((s,x)=>s+x.weight*(x.value??0),0)/coverage):null};
}
