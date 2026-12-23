import {fitbitMatch,type gymDays,type Plan,type Session} from "./coach";

export const motionGoals=[3,4,5,6,7,8];
export const defaultMotionGoal=5;
type WorkoutDay=ReturnType<typeof gymDays>[number];
export type MotionDaySummary={date:string;sessions:number;seconds:number};

export function motionMatch(plan:Plan|undefined,sessions:Session[]){
  if(plan?.fitbitStart)return fitbitMatch(plan,sessions);
  // Keep sports like tennis independent unless the workout was linked explicitly.
  const compatible=sessions.filter(session=>
    /^(entrenamiento|workout)$|\b(gimnasio|gym|fuerza|pes[ao]s|musculaci[oó]n|weightlifting|weights|strength|treadmill|trotadora)\b/i
      .test(session.name.replaceAll("_"," ").trim()));
  return fitbitMatch(plan,compatible);
}

export function sessionSeconds(session:Session){
  const elapsed=Math.round((Date.parse(session.end)-Date.parse(session.start))/1000);
  const seconds=session.seconds??(session.mins==null?elapsed:session.mins*60);
  return Number.isFinite(seconds)&&seconds>0?seconds:0;
}

export function hasRoutine({plan,runs}:WorkoutDay){
  return plan?.status==="done"||Object.keys(plan?.sets??{}).length>0||runs.length>0;
}

export function motionSummary(days:WorkoutDay[]):MotionDaySummary[]{
  return days.map(day=>{
    const {date,plan,runs,sessions}=day;
    const routine=hasRoutine(day);
    const matched=routine&&motionMatch(plan,sessions);
    const localSeconds=sessions.length===0?runs.reduce((sum,run)=>sum+run.minutes*60,0):0;
    return {date,sessions:sessions.length+(routine&&!matched?1:0),
      seconds:sessions.reduce((sum,session)=>sum+sessionSeconds(session),localSeconds)};
  });
}

export function motionTime(seconds:number){
  const minutes=Math.round(seconds/60);
  const hours=Math.floor(minutes/60);
  return hours?hours+" h "+String(minutes%60).padStart(2,"0")+" min":minutes+" min";
}
