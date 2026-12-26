import { requirePageUser } from "@/lib/page-auth";
import { ScoutingMap } from "@/components/scouting/ScoutingMap";

export default async function Page() {
  const user = await requirePageUser();
  return <ScoutingMap role={user.role} />;
}
