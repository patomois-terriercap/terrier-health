import { getDatabase } from "@/lib/firestore";
import { getStoredAccessToken } from "@/lib/google-oauth";
import { syncWeek } from "@/lib/health-sync";
import { getPortalSession } from "@/lib/portal-session";
import { isConfigured } from "@/lib/session";

const headers = {"Cache-Control":"private, no-store"};
const fail = (status:number) => Response.json({ok:false},{status,headers});

export async function POST(req:Request) {
  if (req.headers.get("sec-fetch-site") !== "same-origin" ||
      req.headers.get("x-terrier-sync") !== "week") return fail(403);
  try {
    if ((await getPortalSession()).loggedIn !== true) return fail(401);
    if (!isConfigured()) return fail(503);
    return Response.json(await syncWeek(getDatabase(),getStoredAccessToken),{headers});
  } catch (error) {
    if (error instanceof Error && error.message === "busy") return fail(409);
    return fail(502);
  }
}
