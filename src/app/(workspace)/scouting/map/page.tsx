import { requirePageUser } from "@/lib/page-auth";
import { ScoutingMap } from "@/components/scouting/ScoutingMap";
export default async function Page() { await requirePageUser(); return <ScoutingMap />; }
