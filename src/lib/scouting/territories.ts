import { distanceKm } from "@/lib/location";
import type {
  OverlayProject,
  OverlayStore,
  ScoutingMapLead,
} from "./overlay-types";

import boundaries from "./bengaluru.json";
type Point = [number, number];
// Imported My Maps polygons in Leaflet [latitude, longitude] order.
function contains(ring: Point[], lat: number, lng: number) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i],
      [c, d] = ring[j];
    if (
      Math.abs((lat - a) * (d - b) - (lng - b) * (c - a)) < 1e-12 &&
      lat >= Math.min(a, c) &&
      lat <= Math.max(a, c) &&
      lng >= Math.min(b, d) &&
      lng <= Math.max(b, d)
    )
      return true;
    if (a > lat !== c > lat && lng < ((d - b) * (lat - a)) / (c - a) + b)
      inside = !inside;
  }
  return inside;
}
const colours = [...new Set(boundaries.map((p) => p.color))];
export const zones = colours.map((_, i) => "Zone " + (i + 1));
export const cells = boundaries.map(({ code, name, color, ring: coords }) => {
  const ring = coords as Point[];
  const ys = ring.map((p) => p[0]),
    xs = ring.map((p) => p[1]);
  const north = Math.max(...ys),
    south = Math.min(...ys),
    west = Math.min(...xs),
    east = Math.max(...xs);
  // Choose an interior label point even for concave subzones.
  let lat = (north + south) / 2,
    lng = (west + east) / 2;
  if (!contains(ring, lat, lng)) {
    let best = Infinity;
    for (let i = 1; i < 20; i++)
      for (let j = 1; j < 20; j++) {
        const y = south + ((north - south) * i) / 20,
          x = west + ((east - west) * j) / 20;
        const score = (i - 10) ** 2 + (j - 10) ** 2;
        if (score < best && contains(ring, y, x)) {
          best = score;
          lat = y;
          lng = x;
        }
      }
  }
  return {
    code,
    name,
    color,
    ring,
    north,
    south,
    west,
    east,
    lat,
    lng,
    zone: zones[colours.indexOf(color)],
  };
});
export function storeGrid(
  store: Pick<OverlayStore, "id" | "lat" | "lng" | "radius_km">,
) {
  return cells.filter(
    (c) =>
      distanceKm(store, {
        lat: Math.max(c.south, Math.min(store.lat, c.north)),
        lng: Math.max(c.west, Math.min(store.lng, c.east)),
      }) <= store.radius_km,
  );
}
export function areaLabel(code: string) {
  const cell = cells.find((c) => c.code === code);
  return cell ? code + " · " + cell.name : code;
}
export function territory(
  point: Pick<ScoutingMapLead, "lat" | "lng" | "location_source">,
  grid = cells,
) {
  const { lat, lng } = point;
  if (lat == null || lng == null || point.location_source === "assigned_store")
    return;
  // Shared borders always resolve in source order, independent of priority.
  const match = cells.find(
    (c) =>
      lat >= c.south &&
      lat <= c.north &&
      lng >= c.west &&
      lng <= c.east &&
      contains(c.ring, lat, lng),
  );
  return match && grid.find((c) => c.code === match.code);
}

export function openLead(lead: ScoutingMapLead) {
  return (
    !lead.store_visits?.length &&
    lead.consultations?.[0]?.interest_level !== "Not Interested" &&
    !["Closed-Lost", "Closed-Won", "Converted", "onboarded"].includes(
      lead.status ?? "",
    )
  );
}

export function rankAreas(
  leads: ScoutingMapLead[],
  stores: OverlayStore[],
  projects: OverlayProject[] = [],
  grid = cells,
) {
  const groups = new Map(
    grid.map((cell) => [
      cell.code,
      {
        count: 0,
        hot: 0,
        warm: 0,
        pending: 0,
        projects: 0,
        finishing: 0,
        visits: 0,
      },
    ]),
  );
  for (const lead of leads) {
    const group = groups.get(territory(lead, grid)?.code ?? "");
    if (!group) continue;
    group.count++;
    if (lead.store_visits?.length) {
      group.visits++;
      continue;
    }
    if (!openLead(lead)) continue;
    const level = flow(lead.consultations?.[0]?.interest_level).level;
    if (level === "High") group.hot++;
    else if (level === "Medium") group.warm++;
    else if (!level) group.pending++;
  }
  for (const project of projects) {
    if (["Withdrawn", "Revoked"].includes(project.stage)) continue;
    const group = groups.get(territory(project, grid)?.code ?? "");
    if (!group) continue;
    group.projects++;
    if (!project.scouted_count) {
      if (project.site_interest === "High") group.hot++;
      if (project.site_interest === "Medium") group.warm++;
    }
    if (/finishing|flooring|under construction/i.test(project.stage))
      group.finishing++;
  }
  return grid
    .map((cell) => {
      const nearest = stores
        .map((store) => ({ name: store.name, km: distanceKm(cell, store) }))
        .sort((a, b) => a.km - b.km)[0];
      const g = groups.get(cell.code)!;
      const demand = 4 * g.hot + 2 * g.warm + g.pending;
      const development = g.projects + g.finishing;
      const score =
        (35 * demand) / (demand + 4) +
        (20 * g.count) / (g.count + 5) +
        (20 * development) / (development + 2) +
        (nearest ? 25 / (1 + nearest.km / 5) : 0);
      return { ...cell, ...g, nearest, score };
    })
    .sort((a, b) => b.score - a.score);
}

export function flow(value?: string | null) {
  switch (value) {
    case "High":
    case "Hot":
      return {
        level: "High",
        days: 1,
        action: "Hot · Invite to showroom within 1 day",
      };
    case "Medium":
    case "Warm":
      return {
        level: "Medium",
        days: 3,
        action: "Warm · Discuss requirements within 3 days",
      };
    case "Low":
    case "Cold":
      return {
        level: "Low",
        days: 14,
        action: "Cold · Recheck project timing in 14 days",
      };
    case "Not Interested":
      return { level: "Low", days: 0, action: "Not interested · No outreach" };
    default:
      return { level: "", days: 0, action: "Complete consultation" };
  }
}

export function validTerritory(code: string, grid: typeof cells) {
  return grid.some((c) => c.code === code);
}
