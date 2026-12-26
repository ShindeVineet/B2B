import fs from "node:fs";
import path from "node:path";
import { distanceKm, inIndia, type Coordinates } from "@/lib/location";
import { prisma } from "@/lib/prisma";

export type MetroStation = {
  name: string;
  lat: number;
  lng: number;
};

export type MetroLine = {
  name: string;
  color: string;
  coordinates: [number, number][];
};

export type MetroNetwork = {
  lines: MetroLine[];
  stations: MetroStation[];
};

export type ScoutingMarketContext = {
  locality_name: string | null;
  avg_price_sqft: number | null;
  price_tier: string;
  nearest_metro_station: string | null;
  metro_distance_km: number | null;
  matched_project_id: string | null;
  matched_project_name: string | null;
  builder_name: string | null;
  stage: string | null;
  enriched_at: string;
};

export type StoreCatchmentInput = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  radius_km: number;
};

let cachedMetro: MetroNetwork | null = null;

const LINE_COLORS: Record<string, string> = {
  purple: "#7e22ce",
  green: "#15803d",
  yellow: "#ca8a04",
  pink: "#db2777",
  blue: "#2563eb",
};

/** Loads and caches Bengaluru Namma Metro lines and stations from static GeoJSON. */
export function loadNammaMetroNetwork(): MetroNetwork {
  if (cachedMetro) return cachedMetro;
  const filePath = path.join(process.cwd(), "public", "data", "namma-metro.geojson");
  if (!fs.existsSync(filePath)) {
    cachedMetro = { lines: [], stations: [] };
    return cachedMetro;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8")) as {
      features?: Array<{
        geometry?: { type?: string; coordinates?: unknown };
        properties?: { Name?: string | null; description?: string | null };
      }>;
    };
    const lines: MetroLine[] = [];
    const stations: MetroStation[] = [];
    for (const feature of raw.features || []) {
      const geom = feature.geometry;
      const name = String(feature.properties?.Name || "").trim();
      if (!geom?.type) continue;
      if (geom.type === "LineString" && Array.isArray(geom.coordinates)) {
        const coords = geom.coordinates
          .filter((pair): pair is [number, number] => Array.isArray(pair) && pair.length >= 2)
          .map(([lng, lat]) => [Number(lat), Number(lng)] as [number, number])
          .filter(([lat, lng]) => Number.isFinite(lat) && Number.isFinite(lng));
        const desc = String(feature.properties?.description || "").trim().toLowerCase();
        if (coords.length >= 2) {
          lines.push({
            name: name || "Namma Metro",
            color: LINE_COLORS[desc] || "#475569",
            coordinates: coords,
          });
        }
      } else if (geom.type === "Point" && Array.isArray(geom.coordinates) && geom.coordinates.length >= 2) {
        const lng = Number(geom.coordinates[0]);
        const lat = Number(geom.coordinates[1]);
        if (inIndia({ lat, lng }) && name) {
          stations.push({ name, lat, lng });
        }
      }
    }
    cachedMetro = { lines, stations };
  } catch {
    cachedMetro = { lines: [], stations: [] };
  }
  return cachedMetro;
}

/** Classifies average price per sq.ft. into sales ticket tiers. */
export function priceTierLabel(avgPriceSqft: number | null | undefined): string {
  if (typeof avgPriceSqft !== "number" || !Number.isFinite(avgPriceSqft) || avgPriceSqft <= 0) {
    return "Unclassified";
  }
  if (avgPriceSqft >= 12000) return "₹12k+ /sq.ft.";
  if (avgPriceSqft >= 8000) return "₹8k–12k /sq.ft.";
  return "< ₹8k /sq.ft.";
}

/** Finds the closest Namma Metro station to a point, if any station is within maxKm. */
export function findNearestMetroStation(
  point: Coordinates,
  stations: MetroStation[] = loadNammaMetroNetwork().stations,
  maxKm = 15,
): { name: string; distanceKm: number } | null {
  if (!inIndia(point) || !stations.length) return null;
  let best: { name: string; distanceKm: number } | null = null;
  for (const station of stations) {
    const d = distanceKm(point, station);
    if (d <= maxKm && (!best || d < best.distanceKm)) {
      best = { name: station.name, distanceKm: Number(d.toFixed(2)) };
    }
  }
  return best;
}

/** Checks whether coordinates fall inside at least one active showroom catchment. */
export function findMatchingCatchment(
  point: Coordinates,
  stores: StoreCatchmentInput[],
): { storeId: string; storeName: string; distanceKm: number; inside: boolean } | null {
  if (!inIndia(point) || !stores.length) return null;
  let closest: { storeId: string; storeName: string; distanceKm: number; inside: boolean } | null = null;
  for (const store of stores) {
    if (!inIndia(store)) continue;
    const d = distanceKm(point, store);
    const inside = d <= store.radius_km;
    if (!closest || (inside && !closest.inside) || (inside === closest.inside && d < closest.distanceKm)) {
      closest = {
        storeId: store.id,
        storeName: store.name,
        distanceKm: Number(d.toFixed(2)),
        inside,
      };
    }
  }
  return closest;
}

/** Generates an outbound Flatmap companion link without scraping or iframe coupling. */
export function flatmapCompanionUrl(params?: {
  lat?: number | null;
  lng?: number | null;
  locality?: string | null;
  pinCode?: string | null;
}): string {
  const url = new URL("https://flatmap.cloud/");
  if (params?.lat != null && params?.lng != null && inIndia({ lat: params.lat, lng: params.lng })) {
    url.searchParams.set("lat", params.lat.toFixed(5));
    url.searchParams.set("lng", params.lng.toFixed(5));
  }
  if (params?.locality) url.searchParams.set("locality", params.locality);
  if (params?.pinCode) url.searchParams.set("pin", params.pinCode);
  return url.toString();
}

/** Enriches a scouting lead capture with market locality, target project, and nearest Metro station. */
export async function enrichScoutingMarketContext(input: {
  lat?: number | null;
  lng?: number | null;
  pinCode?: string | null;
  marketProjectId?: string | null;
}): Promise<{ marketProjectId: string | null; context: ScoutingMarketContext }> {
  const point = inIndia({ lat: input.lat, lng: input.lng })
    ? { lat: input.lat as number, lng: input.lng as number }
    : null;
  const cleanPin = input.pinCode?.replace(/\D/g, "") || null;

  let matchedProject = input.marketProjectId
    ? await prisma.marketProject.findFirst({
        where: { id: input.marketProjectId, active: true },
        include: { locality: true },
      })
    : null;

  if (!matchedProject && point) {
    const candidates = await prisma.marketProject.findMany({
      where: {
        active: true,
        source: { not: "bangalore_all_unique_projects_combined_2026.csv" },
        lat: { gte: point.lat - 0.01, lte: point.lat + 0.01 },
        lng: { gte: point.lng - 0.01, lte: point.lng + 0.01 },
      },
      include: { locality: true },
      take: 25,
    });
    let bestDist = 0.2;
    for (const candidate of candidates) {
      const d = distanceKm(point, candidate);
      if (d <= bestDist) {
        bestDist = d;
        matchedProject = candidate;
      }
    }
  }

  let matchedLocality = matchedProject?.locality || null;
  if (!matchedLocality && cleanPin) {
    matchedLocality = await prisma.marketLocality.findFirst({
      where: { pin_codes: { has: cleanPin } },
    });
  }
  if (!matchedLocality && point) {
    const nearbyLocalities = await prisma.marketLocality.findMany({
      where: {
        centroid_lat: { gte: point.lat - 0.04, lte: point.lat + 0.04 },
        centroid_lng: { gte: point.lng - 0.04, lte: point.lng + 0.04 },
      },
      take: 25,
    });
    let bestLocDist = 3.5;
    for (const loc of nearbyLocalities) {
      const d = distanceKm(point, { lat: loc.centroid_lat, lng: loc.centroid_lng });
      if (d <= bestLocDist) {
        bestLocDist = d;
        matchedLocality = loc;
      }
    }
  }

  const metro = point ? findNearestMetroStation(point) : null;
  const avgPrice =
    matchedLocality?.avg_price_sqft ??
    (matchedProject?.price_sqft_min && matchedProject?.price_sqft_max
      ? Math.round((matchedProject.price_sqft_min + matchedProject.price_sqft_max) / 2)
      : matchedProject?.price_sqft_min ?? matchedProject?.price_sqft_max ?? null);

  return {
    marketProjectId: matchedProject?.id ?? null,
    context: {
      locality_name: matchedLocality?.name ?? null,
      avg_price_sqft: avgPrice,
      price_tier: priceTierLabel(avgPrice),
      nearest_metro_station: metro?.name ?? null,
      metro_distance_km: metro?.distanceKm ?? null,
      matched_project_id: matchedProject?.id ?? null,
      matched_project_name: matchedProject?.name ?? null,
      builder_name: matchedProject?.builder_name ?? null,
      stage: matchedProject?.stage ?? null,
      enriched_at: new Date().toISOString(),
    },
  };
}
