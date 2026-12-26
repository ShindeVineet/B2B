import "./scouting.css";
import { ScoutingIntelligence } from "@/components/dashboard/ScoutingIntelligence";

export function ScoutingMap({ role }: { role: string }) {
  return <main className="workspace-page sc-city"><ScoutingIntelligence role={role} /></main>;
}
