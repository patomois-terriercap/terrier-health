import TerrierNavigation from "@/components/terrier-navigation";
import { requirePortalSession } from "@/lib/portal-session";
import Preview from "./preview";

export default async function Page(){
  await requirePortalSession();
  return <>
    <TerrierNavigation area="health" currentPath="/health"/>
    <Preview/>
  </>;
}
