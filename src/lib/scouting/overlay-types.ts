export type ScoutingMapLead = {
  location_verified?:boolean;
  geocode_status?:string|null;
  geocode_source?:string|null;
  partners?:{partner_status:string}[];
  status?: string;
  completed_visits?: number;
  assigned_store_id?: string | null;
  calling_associate_id?: string | null;
  id: string;
  lead_code?: string | null;
  scouting_code?: string | null;
  company_name: string;
  owner_name?: string | null;
  phone_no?: string | null;
  pin_code?: string | null;
  address?: string | null;
  lat: number | null;
  lng: number | null;
  approximate_location?: boolean;
  location_source?: string;
  locality_label?:string|null;
  created_at?:string;
  location_hint?: string | null;
  market_project?: {
    id: string;
    name: string;
    builder_name?: string | null;
    stage: string;
  } | null;
  market_context?: {
    locality_name?: string | null;
    avg_price_sqft?: number | null;
    price_tier?: string | null;
    nearest_metro_station?: string | null;
    metro_distance_km?: number | null;
    matched_project_name?: string | null;
  } | null;
  metro?: { name: string; distanceKm: number } | null;
  catchment?: { storeId: string; storeName: string; distanceKm: number; inside: boolean } | null;
  flatmap_url?: string;
  calling_associate?: { name: string } | null;
  store?: { name: string } | null;
  consultations?: { id?: string; notes?: string | null; responses?: { revisits?: {visited_at:string;notes?:string}[]; kind?: string; project_stage?: string; research_url?: string }; interest_level?: string | null; outcome?: string | null; visit_date?: string | null }[];
  photo_urls?: string[];
  follow_up?: { active: boolean; due_date: string; due_time?: string | null } | null;
  store_visits?: { scheduled_at: string; store: { name: string } }[];
};

export type OverlayStore = {
  id: string;
  name: string;
  pin_code: string;
  lat: number;
  lng: number;
  radius_km: number;
  region: string;
};

export type OverlayLocality = {
  id: string;
  name: string;
  city: string;
  pin_codes: string[];
  centroid_lat: number;
  centroid_lng: number;
  avg_price_sqft?: number | null;
  price_tier?: string;
  cagr_3y?: number | null;
};

export type OverlayProject = {
  assigned?:boolean;
  site_interest?:string|null;
  area?: string;
  reference?: string;
  locationReference?: string;
  id: string;
  name: string;
  builder_name?: string | null;
  stage: string;
  lat: number;
  lng: number;
  pin_code?: string | null;
  avg_price_sqft?: number | null;
  price_tier?: string;
  units_count?: number | null;
  handover_label?: string | null;
  scouted_count: number;
  locality?: { id: string; name: string; avg_price_sqft?: number | null } | null;
};

export type OverlayMetro = {
  lines: { name: string; color: string; coordinates: [number, number][] }[];
  stations: { name: string; lat: number; lng: number }[];
};

export type ScoutingOverlaysPayload = {
  stores: OverlayStore[];
  metro: OverlayMetro;
  localities: OverlayLocality[];
  projects: OverlayProject[];
};

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "\"") {
      if (inQuotes && line[i + 1] === "\"") {
        current += "\"";
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/** Parses pasted/uploaded GeoJSON or CSV text into localities and projects for /api/scouting-map/market-import. */
export function parseMarketImportText(rawText: string): {
  type?: "FeatureCollection";
  features?: unknown[];
  localities: Record<string, unknown>[];
  projects: Record<string, unknown>[];
} {
  const trimmed = rawText.trim();
  if (!trimmed) throw new Error("Paste GeoJSON or CSV content first");

  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    const parsed = JSON.parse(trimmed) as
      | { type?: string; features?: unknown[]; localities?: Record<string, unknown>[]; projects?: Record<string, unknown>[] }
      | Record<string, unknown>[];
    if (Array.isArray(parsed)) {
      return { localities: [], projects: parsed };
    }
    if (parsed.type === "FeatureCollection" && Array.isArray(parsed.features)) {
      return { type: "FeatureCollection", features: parsed.features, localities: [], projects: [] };
    }
    return {
      localities: Array.isArray(parsed.localities) ? parsed.localities : [],
      projects: Array.isArray(parsed.projects) ? parsed.projects : [],
    };
  }

  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) throw new Error("CSV must include a header row and at least one data row");
  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/\s+/g, "_"));
  const projects: Record<string, unknown>[] = [];
  const localities: Record<string, unknown>[] = [];

  for (const line of lines.slice(1)) {
    const values = splitCsvLine(line);
    const row: Record<string, string> = {};
    headers.forEach((header, idx) => {
      row[header] = values[idx] ?? "";
    });
    const kind = (row.kind || row.type || "").toLowerCase();
    if (kind === "locality" || (!row.lat && row.centroid_lat)) {
      localities.push({
        external_key: row.external_key || undefined,
        name: row.name || row.locality_name,
        city: row.city || "Bengaluru",
        pin_codes: (row.pin_codes || row.pin_code || "")
          .split(/[;| ]+/)
          .map((s) => s.trim())
          .filter(Boolean),
        centroid_lat: Number(row.centroid_lat || row.lat),
        centroid_lng: Number(row.centroid_lng || row.lng),
        avg_price_sqft: row.avg_price_sqft ? Number(row.avg_price_sqft) : null,
        cagr_3y: row.cagr_3y ? Number(row.cagr_3y) : null,
      });
    } else {
      projects.push({
        external_key: row.external_key || undefined,
        name: row.name || row.project_name,
        builder_name: row.builder_name || row.builder || null,
        stage: row.stage || "Under Construction",
        lat: Number(row.lat || row.latitude),
        lng: Number(row.lng || row.longitude),
        pin_code: row.pin_code || row.pincode || null,
        locality_name: row.locality_name || row.locality || null,
        price_sqft_min: row.price_sqft_min ? Number(row.price_sqft_min) : null,
        price_sqft_max: row.price_sqft_max ? Number(row.price_sqft_max) : null,
        units_count: row.units_count ? Number(row.units_count) : null,
        handover_label: row.handover_label || null,
      });
    }
  }
  return { localities, projects };
}
