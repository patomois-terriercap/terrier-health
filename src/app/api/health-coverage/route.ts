import { getStoredAccessToken } from "@/lib/google-oauth";
import { checkCoverage } from "@/lib/health-coverage";
import { getPortalSession } from "@/lib/portal-session";
import { isConfigured } from "@/lib/session";

const headers = { "Cache-Control": "private, no-store" };

export async function POST(req: Request) {
  if (req.headers.get("sec-fetch-site") !== "same-origin" ||
      req.headers.get("x-terrier-check") !== "coverage") {
    return Response.json({ error: "forbidden" }, { status: 403, headers });
  }
  try {
    if ((await getPortalSession()).loggedIn !== true) {
      return Response.json({ error: "portal_login_required" }, { status: 401, headers });
    }
    if (!isConfigured()) {
      return Response.json({ error: "not_configured" }, { status: 503, headers });
    }
    const result = await checkCoverage(await getStoredAccessToken());
    return Response.json(result, { headers });
  } catch {
    return Response.json({ error: "coverage_unavailable" }, { status: 502, headers });
  }
}
