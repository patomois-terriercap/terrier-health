export const defaultNutritionGoals = {
 protein:150,kcal:2250,kcalMin:2100,kcalMax:2400,fat:70,fatMax:85,saturatedFat:15,fiber:35,carbs:255
};
export type NutritionGoals=typeof defaultNutritionGoals;
export type GoalVersion={effectiveFrom:string,goals:NutritionGoals,formulaVersion:1};
export type NutrientKey="protein"|"kcal"|"fat"|"saturatedFat"|"fiber"|"carbs";
export type NutrientValues=Partial<Record<NutrientKey,number>>;
export function validGoals(g:NutritionGoals){
 return Object.keys(defaultNutritionGoals).every(k=>Number.isFinite(g[k as keyof NutritionGoals])&&g[k as keyof NutritionGoals]>0&&g[k as keyof NutritionGoals]<=(k.startsWith("kcal")?20000:2000))
 &&g.kcalMin<=g.kcal&&g.kcal<=g.kcalMax&&g.fat<=g.fatMax&&g.saturatedFat<=g.fatMax;
}
export function goalsOn(date:string,versions:GoalVersion[]):GoalVersion|undefined{
 return versions.filter(v=>v.effectiveFrom<=date).sort((a,b)=>b.effectiveFrom.localeCompare(a.effectiveFrom))[0];
}
export function summarizeNutrition(meals:{nutrition?:NutrientValues}[]){
 const totals:NutrientValues={},counts:NutrientValues={};
 for(const meal of meals)for(const k of ["protein","kcal","fat","saturatedFat","fiber","carbs"] as const){
  const n=meal.nutrition?.[k];
  if(n!==undefined&&n!==null&&Number.isFinite(n)&&n>=0){totals[k]=(totals[k]??0)+n;counts[k]=(counts[k]??0)+1;}
 }
 return {totals,counts,mealCount:meals.length};
}
export function nutritionScore(meals:{nutrition?:NutrientValues}[],version:GoalVersion|undefined,closed:boolean){
 const {totals,counts,mealCount}=summarizeNutrition(meals);
 if(!version||!mealCount||!["protein","kcal","fiber"].every(k=>counts[k as NutrientKey]===mealCount))return null;
 const g=version.goals;
 if(!validGoals(g))return null;
 const protein=40*Math.min(1,totals.protein!/g.protein);
 const kcal=40*Math.max(0,1-Math.max(g.kcalMin-totals.kcal!,totals.kcal!-g.kcalMax,0)/g.kcalMin);
 const fiber=20*Math.min(1,totals.fiber!/g.fiber);
 return {total:Math.round(protein+kcal+fiber),protein,kcal,fiber,provisional:!closed,formulaVersion:version.formulaVersion};
}
export function energyBalance(meals:{nutrition?:NutrientValues}[],spent:number|undefined,closed:boolean){
 const {totals,counts,mealCount}=summarizeNutrition(meals);
 if(!mealCount||counts.kcal!==mealCount||spent===undefined||!Number.isFinite(spent)||spent<=0)return null;
 return {consumed:totals.kcal!,spent,balance:totals.kcal!-spent,provisional:!closed};
}
export function rollingBalance(days:{date:string,balance:number,provisional:boolean}[],end:string,window:number){
 const start=new Date(end+"T00:00:00Z");start.setUTCDate(start.getUTCDate()-window+1);
 const from=start.toISOString().slice(0,10);
 const eligible=days.filter(d=>d.date>=from&&d.date<=end&&!d.provisional&&Number.isFinite(d.balance));
 const sum=eligible.reduce((n,d)=>n+d.balance,0);
 return {sum:eligible.length?sum:null,average:eligible.length?sum/eligible.length:null,coveredDays:eligible.length,window};
}

export function bodyTrend(days:{date:string,kg?:number,fat?:number,muscle?:number}[],end:string){
 const cutoff=new Date(end+"T00:00:00Z");
 const shifted=(n:number)=>{const d=new Date(cutoff);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
 const first=days.filter(d=>d.date>=shifted(-27)&&d.date<=shifted(-21));
 const last=days.filter(d=>d.date>=shifted(-6)&&d.date<=end);
 const result=(k:"kg"|"fat"|"muscle")=>{
  const a=first.map(d=>d[k]).filter((v):v is number=>v!=null&&Number.isFinite(v));
  const b=last.map(d=>d[k]).filter((v):v is number=>v!=null&&Number.isFinite(v));
  const avg=(v:number[])=>v.reduce((n,x)=>n+x,0)/v.length;
  return {change:a.length&&b.length?avg(b)-avg(a):null,firstCount:a.length,lastCount:b.length};
 };
 return {weight:result("kg"),fat:result("fat"),muscle:result("muscle")};
}
