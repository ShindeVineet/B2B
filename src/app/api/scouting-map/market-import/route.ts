import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { failure, RequestError } from "@/lib/phase5/http";
import { inIndia } from "@/lib/location";

type ImportLocality = {
  external_key?: string;
  name: string;
  city?: string;
  pin_codes?: string[];
  centroid_lat: number;
  centroid_lng: number;
  avg_price_sqft?: number | null;
  cagr_3y?: number | null;
  source?: string;
};

type ImportProject = {
  external_key?: string;
  name: string;
  builder_name?: string | null;
  stage?: string;
  lat: number;
  lng: number;
  pin_code?: string | null;
  locality_name?: string | null;
  price_sqft_min?: number | null;
  price_sqft_max?: number | null;
  units_count?: number | null;
  handover_label?: string | null;
  source?: string;
};

const slugKey = (parts: Array<string | null | undefined>) =>
  parts
    .map((p) => (p || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""))
    .filter(Boolean)
    .join(":");

const cleanPin = (value: unknown) => {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const digits = String(value).replace(/\D/g, "");
  return /^[1-9]\d{5}$/.test(digits) ? digits : null;
};

const optionalInt = (value: unknown) => {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
};

const optionalFloat = (value: unknown) => {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
};

function extractGeoJsonItems(geojson: { features?: Array<{ geometry?: { type?: string; coordinates?: unknown }; properties?: Record<string, unknown> }> }) {
  const localities: ImportLocality[] = [];
  const projects: ImportProject[] = [];
  for (const feature of geojson.features || []) {
    const props = feature.properties || {};
    const geom = feature.geometry;
    if (geom?.type !== "Point" || !Array.isArray(geom.coordinates) || geom.coordinates.length < 2) continue;
    const lng = Number(geom.coordinates[0]);
    const lat = Number(geom.coordinates[1]);
    if (!inIndia({ lat, lng })) continue;
    const name = String(props.name || props.project_name || props.locality || "").trim();
    if (!name) continue;
    const kind = String(props.kind || props.type || (props.builder_name || props.stage ? "project" : "project")).toLowerCase();
    if (kind === "locality") {
      const pins = Array.isArray(props.pin_codes)
        ? props.pin_codes.map(cleanPin).filter((p): p is string => !!p)
        : cleanPin(props.pin_code)
          ? [cleanPin(props.pin_code) as string]
          : [];
      localities.push({
        external_key: props.external_key ? String(props.external_key) : undefined,
        name,
        city: props.city ? String(props.city) : "Bengaluru",
        pin_codes: pins,
        centroid_lat: lat,
        centroid_lng: lng,
        avg_price_sqft: optionalInt(props.avg_price_sqft),
        cagr_3y: optionalFloat(props.cagr_3y),
        source: props.source ? String(props.source) : "geojson_import",
      });
    } else {
      projects.push({
        external_key: props.external_key ? String(props.external_key) : undefined,
        name,
        builder_name: props.builder_name ? String(props.builder_name) : null,
        stage: props.stage ? String(props.stage) : "Under Construction",
        lat,
        lng,
        pin_code: cleanPin(props.pin_code),
        locality_name: props.locality_name ? String(props.locality_name) : null,
        price_sqft_min: optionalInt(props.price_sqft_min),
        price_sqft_max: optionalInt(props.price_sqft_max),
        units_count: optionalInt(props.units_count),
        handover_label: props.handover_label ? String(props.handover_label) : null,
        source: props.source ? String(props.source) : "geojson_import",
      });
    }
  }
  return { localities, projects };
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser(req);
    if (!user) throw new RequestError("Unauthorized", 401);
    if (!["b2b_head", "super_admin"].includes(user.role)) {
      throw new RequestError("Only B2B Head or Super Admin can import market overlays", 403);
    }

    const body = (await req.json()) as {
      type?: string;
      features?: Array<{ geometry?: { type?: string; coordinates?: unknown }; properties?: Record<string, unknown> }>;
      localities?: ImportLocality[];
      projects?: ImportProject[];
    };

    const geoExtracted = body.type === "FeatureCollection" ? extractGeoJsonItems(body) : { localities: [], projects: [] };
    const localities = [...(body.localities || []), ...geoExtracted.localities];
    const projects = [...(body.projects || []), ...geoExtracted.projects];

    if (!localities.length && !projects.length) {
      throw new RequestError("Provide at least one valid locality or project record to import");
    }
    if (localities.length > 500 || projects.length > 1000) {
      throw new RequestError("Import batch exceeds maximum size (500 localities / 1000 projects)");
    }

    let localitiesUpserted = 0;
    let projectsUpserted = 0;
    const localityIdByName = new Map<string, string>();

    for (const loc of localities) {
      const name = String(loc.name || "").trim();
      const lat = Number(loc.centroid_lat);
      const lng = Number(loc.centroid_lng);
      if (!name || !inIndia({ lat, lng })) continue;
      const city = String(loc.city || "Bengaluru").trim() || "Bengaluru";
      const externalKey = (loc.external_key || slugKey(["loc", city, name])).slice(0, 120);
      const pinCodes = [...new Set((loc.pin_codes || []).map(cleanPin).filter((p): p is string => !!p))];
      const saved = await prisma.marketLocality.upsert({
        where: { external_key: externalKey },
        create: {
          external_key: externalKey,
          name,
          city,
          pin_codes: pinCodes,
          centroid_lat: lat,
          centroid_lng: lng,
          avg_price_sqft: optionalInt(loc.avg_price_sqft),
          cagr_3y: optionalFloat(loc.cagr_3y),
          source: String(loc.source || "manual").slice(0, 60),
        },
        update: {
          name,
          city,
          pin_codes: pinCodes,
          centroid_lat: lat,
          centroid_lng: lng,
          avg_price_sqft: optionalInt(loc.avg_price_sqft),
          cagr_3y: optionalFloat(loc.cagr_3y),
          source: String(loc.source || "manual").slice(0, 60),
        },
      });
      localityIdByName.set(name.toLowerCase(), saved.id);
      localitiesUpserted++;
    }

    // A normal overlay upload must not duplicate a project from the city inventory.
    const inventory = new Set((await prisma.marketProject.findMany({
      where:{external_key:{startsWith:"blr26:"}}, select:{name:true}
    })).map(p=>p.name.trim().toLowerCase()));
    let skipped=0;
    for (const proj of projects) {
      const name = String(proj.name || "").trim();
      const lat = Number(proj.lat);
      const lng = Number(proj.lng);
      if (!name || !inIndia({ lat, lng })) continue;
      if (inventory.has(name.toLowerCase()) || String(proj.external_key||"").startsWith("blr26:")) {
        skipped++;
        continue;
      }
      const pinCode = cleanPin(proj.pin_code);
      const externalKey = (proj.external_key || slugKey(["proj", name, proj.builder_name, pinCode])).slice(0, 120);
      let localityId: string | null = null;
      if (proj.locality_name) {
        const key = proj.locality_name.trim().toLowerCase();
        localityId = localityIdByName.get(key) ?? (await prisma.marketLocality.findFirst({ where: { name: { equals: proj.locality_name.trim(), mode: "insensitive" } }, select: { id: true } }))?.id ?? null;
      }
      await prisma.marketProject.upsert({
        where: { external_key: externalKey },
        create: {
          external_key: externalKey,
          name,
          builder_name: proj.builder_name ? String(proj.builder_name).trim() : null,
          stage: String(proj.stage || "Under Construction").trim(),
          lat,
          lng,
          pin_code: pinCode,
          locality_id: localityId,
          price_sqft_min: optionalInt(proj.price_sqft_min),
          price_sqft_max: optionalInt(proj.price_sqft_max),
          units_count: optionalInt(proj.units_count),
          handover_label: proj.handover_label ? String(proj.handover_label).trim() : null,
          source: String(proj.source || "manual").slice(0, 60),
          active: true,
        },
        update: {
          name,
          builder_name: proj.builder_name ? String(proj.builder_name).trim() : null,
          stage: String(proj.stage || "Under Construction").trim(),
          lat,
          lng,
          pin_code: pinCode,
          ...(localityId ? { locality_id: localityId } : {}),
          price_sqft_min: optionalInt(proj.price_sqft_min),
          price_sqft_max: optionalInt(proj.price_sqft_max),
          units_count: optionalInt(proj.units_count),
          handover_label: proj.handover_label ? String(proj.handover_label).trim() : null,
          source: String(proj.source || "manual").slice(0, 60),
          active: true,
        },
      });
      projectsUpserted++;
    }

    if (!skipped && !localitiesUpserted && !projectsUpserted) {
      throw new RequestError("No valid records with India coordinates were found in the payload");
    }

    return NextResponse.json({ ok: true, localitiesUpserted, projectsUpserted, skipped }, { status: 201 });
  } catch (error) {
    return failure(error);
  }
}
