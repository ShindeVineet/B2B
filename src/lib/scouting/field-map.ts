import type { ScoutingMapLead } from "./overlay-types";
import { flow } from "./territories";

export const styles = {
  Hot: { color: "#c92143", icon: "flame" },
  Warm: { color: "#d64a00", icon: "sun" },
  Cold: { color: "#1067b7", icon: "snowflake" },
  "Not interested": { color: "#544860", icon: "ban" },
  Pending: { color: "#344255", icon: "clock" },
} as const;

export function markerLevel(raw?: string | null): keyof typeof styles {
  if (raw === "Not Interested") return "Not interested";
  const level = flow(raw).level;
  return level === "High"
    ? "Hot"
    : level === "Medium"
      ? "Warm"
      : level === "Low"
        ? "Cold"
        : "Pending";
}

export function fieldLocation(lead: ScoutingMapLead) {
  if (lead.lat == null || lead.lng == null) return "Needs location";
  if (lead.location_source === "locality")
    return "Locality estimate · " + lead.locality_label;
  if (lead.location_source === "pin_code")
    return "PIN estimate · " + lead.pin_code;
  return (
    (lead.approximate_location ? "Approximate" : "Site pin") +
    " · " +
    lead.lat.toFixed(6) +
    ", " +
    lead.lng.toFixed(6)
  );
}

// Match only explicit area names and known spelling variants in the saved address.
export function localityHint(address: string) {
  const text = address
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (/\bhennur (baglur|bagalur)\b/.test(text)) return "Hennur Bagalur Road";
  if (/\b(baglu?r|bagalur|bagaluru) (yelhanka|yelahanka)\b/.test(text))
    return "Bagalur Road";
  if (/\bdommasandra\b/.test(text)) return "Dommasandra";
  if (/\b(yelhanka|yelahanka|yelkanka)\b/.test(text)) return "Yelahanka";
  if (/\b(baglur|bagalur|bagaluru)\b/.test(text)) return "Bagalur";
  if (/\bhennur\b/.test(text)) return "Hennur Road";
  return null;
}

export function separatePins(points: { x: number; y: number }[]) {
  const used: { x: number; y: number }[] = [];
  return points.map(({ x, y }) => {
    let pos = { x, y };
    for (
      let i = 0;
      i < 1500 && used.some((p) => Math.hypot(p.x - pos.x, p.y - pos.y) < 32);
      i++
    ) {
      const radius = 33 * Math.sqrt(1 + i / 5);
      pos = {
        x: x + Math.cos(i * 2.4) * radius,
        y: y + Math.sin(i * 2.4) * radius,
      };
    }
    used.push(pos);
    return pos;
  });
}
