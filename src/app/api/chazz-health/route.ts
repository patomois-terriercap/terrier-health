import { getStoredAccessToken } from "@/lib/google-oauth";
import { isConfigured } from "@/lib/session";
import { syncTelegram } from "@/lib/health-sync";
import { getDatabase } from "@/lib/firestore";
import { getPortalSession } from "@/lib/portal-session";
import { answer, authorized, binding, validQuery } from "@/lib/chazz-health";

const reply=(status:number,data:object={})=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
export async function POST(req:Request){
  try {
    const action=req.headers.get("x-terrier-binding");
    if(action!==null){
      if(req.headers.get("sec-fetch-site")!=="same-origin" || req.headers.get("origin")!=="https://salud.terriercapital.cl")return reply(403);
      if((await getPortalSession()).loggedIn!==true)return reply(401);
      if(action==="sleep")return reply(200,{answer:await answer(getDatabase(),"sueno","hoy")});
      const ref=binding(getDatabase());
      if(action==="remove")await ref.delete();
      else if(action==="link"){
        const digest=req.headers.get("x-chazz-digest")??"";
        if(!/^[a-f0-9]{64}$/.test(digest))return reply(400);
        await ref.set({digest,linkedAt:new Date()});
      }else if(action!=="status")return reply(400);
      return reply(200,{linked:(await ref.get()).exists});
    }
    const auth=req.headers.get("authorization")??"";
    if(!/^Bearer [a-f0-9]{64}$/.test(auth))return reply(401);
    const db=getDatabase();
    if(!await authorized(db,auth.slice(7)))return reply(401);
    const operation=req.headers.get("x-health-action");
    if(operation!==null){
      if(operation!=="sync" || req.headers.has("x-health-topic") || req.headers.has("x-health-period"))return reply(400);
      if(!isConfigured())return reply(503);
      try{
        return reply(200,{answer:await syncTelegram(db,getStoredAccessToken)});
      }catch(error){
        if(error instanceof Error && error.message==="busy")return reply(409);
        if(error instanceof Error && error.message==="recent")return reply(429);
        throw error;
      }
    }
    const topic=req.headers.get("x-health-topic")??"";
    const period=req.headers.get("x-health-period")??"";
    if(!validQuery(topic,period))return reply(400);
    return reply(200,{answer:await answer(db,topic,period)});
  } catch {return reply(503);}
}
