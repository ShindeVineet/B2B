import { cells } from "./crm-cells";
import { flow } from "@/lib/scouting/territories";
import { canPlotLead } from "@/lib/mapping/visibility";
import { pincodeArea } from "@/lib/mapping/pincode-areas";

export type Card = {
  id:string; code:string; company:string; source:string; pin:string; zone:string; area:string;
  owners:string[]; store:string|null; created:string; interest:string; due:string;
  consulted:boolean; booked:boolean; visited:boolean; won:boolean; closed:boolean;
  scout:boolean; ready:boolean; mapped:boolean; restored:boolean;
};
export const queues = {
  all:"All leads", unassigned:"Unassigned", ready:"Ready to assign", review:"Review location", manager:"Manager review",
  due:"Callbacks due", first:"First contact", invite:"Invite to store", booked:"Booked", visited:"Visited",
  won:"Onboarded", restored:"Restored owners",
};
export type Queue = keyof typeof queues;
export function matches(c:Card, key:Queue, today:string) {
  const active = !c.closed && !c.won && !c.booked;
  switch(key) {
    case "unassigned": return !c.owners.length;
    case "ready": return c.ready;
    case "manager": return c.mapped && !c.owners.length && !c.ready;
    case "review": return !c.mapped && !c.owners.length;
    case "due": return active && !!c.due && c.due <= today;
    case "first": return active && !c.consulted;
    case "invite": return active && c.interest === "High" && !c.visited;
    case "booked": return c.booked;
    case "visited": return c.visited;
    case "won": return c.won;
    case "restored": return c.restored;
    default:return true;
  }
}
export function placement(row:{lat:number|null; lng:number|null; pin_code:string|null; geocode_status?:string|null;geocode_source?:string|null}) {
  const {lat,lng}=row;
  const cell = canPlotLead(row) && lat!=null && lng!=null
    ? cells.find(c=>lat>=c.south && lat<c.north && lng>=c.west && lng<c.east)
    : undefined;
  const pin = row.pin_code?.trim() || "";
  return {mapped:!!cell, zone:cell?.zone || "Needs location", area:cell?.code || pincodeArea(pin)?.primary_areas.split(",")[0] || (pin ? "PIN "+pin : "Unknown area"), pin};
}
export function ownerIds(field:string|null,caller:string|null) {
  return [...new Set([field,caller].filter((v):v is string=>!!v))];
}
export function consultationLevel(value?:string|null) {
  return value==="Not Interested" ? "Declined" : flow(value).level;
}
