import { requirePortalSession } from "@/lib/portal-session";
import Coverage from "./coverage";

export default async function Page() {
  await requirePortalSession();
  return <Coverage />;
}
