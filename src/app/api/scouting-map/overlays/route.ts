import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getLeadFilterForUser, getStoreFilterForUser } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { failure, RequestError } from "@/lib/phase5/http";
import { loadNammaMetroNetwork, priceTierLabel } from "@/lib/scouting/market";

function parseBbox(raw: string | null) {
  if (!raw) return null;
  const parts = raw.split(",").map((v) => Number(v.trim()));
  if (parts.length !== 4 || parts.some((v) => !Number.isFinite(v))) return null;
  const [minLng, minLat, maxLng, maxLat] = parts;
  if (minLat > maxLat || minLng > maxLng) return null;
  return { minLng, minLat, maxLng, maxLat };
}

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser(req);
    if (!user) throw new RequestError("Unauthorized", 401);

    const layersParam = req.nextUrl.searchParams.get("layers");
    const layers = layersParam
      ? new Set(layersParam.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean))
      : new Set(["stores", "metro", "localities", "projects"]);
    const bbox = parseBbox(req.nextUrl.searchParams.get("bbox"));
    const stage = req.nextUrl.searchParams.get("stage")?.trim() || null;

    const [stores, localities, projects, outcomes] = await Promise.all([
      layers.has("stores")
        ? prisma.store.findMany({
            where: { active: true, AND: [getStoreFilterForUser(user)] },
            select: { id: true, name: true, pin_code: true, lat: true, lng: true, radius_km: true, region: true },
            orderBy: { name: "asc" },
          })
        : Promise.resolve([]),
      layers.has("localities")
        ? prisma.marketLocality.findMany({
            where: bbox
              ? {
                  centroid_lat: { gte: bbox.minLat, lte: bbox.maxLat },
                  centroid_lng: { gte: bbox.minLng, lte: bbox.maxLng },
                }
              : undefined,
            select: {
              id: true,
              name: true,
              city: true,
              pin_codes: true,
              centroid_lat: true,
              centroid_lng: true,
              avg_price_sqft: true,
              cagr_3y: true,
              source: true,
            },
            orderBy: { name: "asc" },
            take: 500,
          })
        : Promise.resolve([]),
      layers.has("projects")
        ? prisma.marketProject.findMany({
            where: {
              active: true,
              ...(stage ? { stage } : {}),
              ...(bbox
                ? {
                    lat: { gte: bbox.minLat, lte: bbox.maxLat },
                    lng: { gte: bbox.minLng, lte: bbox.maxLng },
                  }
                : {}),
            },
            select: {
              id: true,
              name: true,
              builder_name: true,
              stage: true,
              lat: true,
              lng: true,
              pin_code: true,
              price_sqft_min: true,
              price_sqft_max: true,
              units_count: true,
              handover_label: true,
              assigned_to_id:true,
              source: true,
              locality: { select: { id: true, name: true, avg_price_sqft: true } },
              _count: { select: { leads: { where: {is_scouted:true,AND:[getLeadFilterForUser(user)]} } } },
            },
            orderBy: { name: "asc" },

          })
        : Promise.resolve([]),
      layers.has("projects") ? prisma.projectFieldEvent.findMany({
        where:{kind:"consultation"},orderBy:{created_at:"desc"},distinct:["project_id"],select:{project_id:true,interest:true}
      }) : Promise.resolve([]),
    ]);
    const interest = new Map(outcomes.map(e=>[e.project_id,e.interest]));
    const metro = layers.has("metro") ? loadNammaMetroNetwork() : { lines: [], stations: [] };

    return NextResponse.json({
      stores,
      metro,
      localities: localities.map((loc) => ({
        ...loc,
        price_tier: priceTierLabel(loc.avg_price_sqft),
      })),
      projects: projects.map((project) => {
        const avgPrice =
          project.price_sqft_min && project.price_sqft_max
            ? Math.round((project.price_sqft_min + project.price_sqft_max) / 2)
            : project.price_sqft_min ?? project.price_sqft_max ?? project.locality?.avg_price_sqft ?? null;
        return {
          ...project,
          site_interest:interest.get(project.id),
          assigned:!!project.assigned_to_id, assigned_to_id:undefined,
          avg_price_sqft: avgPrice,
          price_tier: priceTierLabel(avgPrice),
          scouted_count: project._count.leads,
        };
      }),
    });
  } catch (error) {
    return failure(error);
  }
}
