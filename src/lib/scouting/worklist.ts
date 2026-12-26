import { flow, openLead } from "./territories";
import type { OverlayProject, ScoutingMapLead } from "./overlay-types";

export function indiaDate(now = new Date()) {
  return new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10);
}

export function queueMatch(
  lead: ScoutingMapLead,
  group: string,
  today: string,
) {
  const interest = flow(lead.consultations?.[0]?.interest_level).level;
  switch (group) {
    case "ALL":
      return true;
    case "RESUME":
      return (
        openLead(lead) &&
        !!lead.follow_up?.active &&
        lead.follow_up.due_date.slice(0, 10) <= today
      );
    case "NEEDS_CONSULT":
      return openLead(lead) && !lead.consultations?.length;
    case "INVITE":
      return openLead(lead) && !lead.completed_visits && interest === "High";
    case "VISITED":
      return !!lead.completed_visits;
    case "BOOKED":
      return !!lead.store_visits?.length;
    case "UNLOCATED":
      return (
        lead.lat == null ||
        lead.lng == null ||
        lead.location_source === "assigned_store"
      );
    case "DECLINED":
      return lead.consultations?.[0]?.interest_level === "Not Interested";
    case "Low":
      return (
        interest === "Low" &&
        lead.consultations?.[0]?.interest_level !== "Not Interested"
      );
    case "ESTIMATE":
      return (
        lead.lat != null && lead.lng != null && !!lead.approximate_location
      );
    case "VERIFIED":
      return lead.lat != null && lead.lng != null && !lead.approximate_location;
    case "UNASSIGNED":
      return !lead.calling_associate_id;
    default:
      return group === interest;
  }
}

export function directions(stops: OverlayProject[]) {
  const coords = stops.map((p) => p.lat + "," + p.lng);
  const destination = coords.pop();
  if (!destination || coords.length > 3) return "";
  const params = new URLSearchParams({
    api: "1",
    destination,
    travelmode: "driving",
  });
  if (coords.length) params.set("waypoints", coords.join("|"));
  return "https://www.google.com/maps/dir/?" + params.toString();
}
