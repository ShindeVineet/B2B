import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getLeadFilterForUser, getStoreFilterForUser } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { failure, RequestError } from "@/lib/phase5/http";
import { resolveGoogleMapsLink } from "@/lib/maps-place";
import {
  findMatchingCatchment,
  findNearestMetroStation,
  flatmapCompanionUrl,
  loadNammaMetroNetwork,
} from "@/lib/scouting/market";

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser(req);
    if (!user) throw new RequestError("Unauthorized", 401);
    const pin = req.nextUrl.searchParams.get("pin")?.trim();
    const [rows, stores] = await Promise.all([
      prisma.lead.findMany({
        where: {
          is_scouted: true,
          ...(pin ? { pin_code: pin } : {}),
          AND: [getLeadFilterForUser(user)],
        },
        orderBy: { created_at: "desc" },
        take: 5000,
        select: {
          id: true,
          lead_code: true,
          scouting_code: true,
          company_name: true,
          owner_name: true,
          phone_no: true,
          pin_code: true,
          address: true,
          google_map_link: true,
          lat: true,
          lng: true,
          status: true,
          market_project_id: true,
          market_context: true,
          market_project: { select: { id: true, name: true, builder_name: true, stage: true } },
          calling_associate: { select: { name: true } },
          store: { select: { name: true, lat: true, lng: true } },
          consultations: {
            orderBy: [{ visit_date: "desc" }, { created_at: "desc" }],
            take: 1,
            select: { interest_level: true, outcome: true, visit_date: true, responses: true },
          },
          photos: { orderBy: { created_at: "asc" }, take: 5, select: { id: true } },
          follow_up: { select: { due_date: true, due_time: true, active: true } },
          store_visits: {
            where: { status: "scheduled" },
            orderBy: { scheduled_at: "asc" },
            take: 1,
            select: { scheduled_at: true, store: { select: { name: true } } },
          },
        },
      }),
      prisma.store.findMany({
        where: { active: true, AND: [getStoreFilterForUser(user)] },
        select: { id: true, name: true, lat: true, lng: true, radius_km: true },
      }),
    ]);

    const metroStations = loadNammaMetroNetwork().stations;
    const pins = [...new Set(rows.flatMap((row) => (row.pin_code ? [row.pin_code.replace(/\D/g, "")] : [])))].filter(
      (value) => value.length === 6,
    );
    const pinLocations = pins.length
      ? await prisma.pincodeGeocache.findMany({ where: { pin_code: { in: pins } }, select: { pin_code: true, lat: true, lng: true } })
      : [];
    const pinLocationByCode = new Map(pinLocations.map((location) => [location.pin_code, location]));

    const leads = await Promise.all(
      rows.map(async (row) => {
        const pinLocation = row.pin_code ? pinLocationByCode.get(row.pin_code.replace(/\D/g, "")) : undefined;
        const hasLeadLocation = row.lat != null && row.lng != null;
        const linkLocation = !hasLeadLocation && !pinLocation ? await resolveGoogleMapsLink(row.google_map_link) : null;
        const lat = row.lat ?? pinLocation?.lat ?? linkLocation?.lat ?? row.store?.lat ?? null;
        const lng = row.lng ?? pinLocation?.lng ?? linkLocation?.lng ?? row.store?.lng ?? null;
        const locationSource = hasLeadLocation
          ? "lead"
          : pinLocation
            ? "pin_code"
            : linkLocation
              ? "google_map_link"
              : row.store
                ? "assigned_store"
                : "unlocated";
        const hasRealPoint =
          lat != null &&
          lng != null &&
          locationSource !== "assigned_store" &&
          locationSource !== "unlocated";
        const metro = hasRealPoint ? findNearestMetroStation({ lat, lng }, metroStations) : null;
        const catchment = hasRealPoint ? findMatchingCatchment({ lat, lng }, stores) : null;
        const flatmap_url = flatmapCompanionUrl({
          lat: hasRealPoint ? lat : null,
          lng: hasRealPoint ? lng : null,
          pinCode: row.pin_code,
        });
        const { google_map_link: _ignoredMapLink, ...publicRow } = row;
        void _ignoredMapLink;
        return {
          ...publicRow,
          lat,
          lng,
          approximate_location: locationSource !== "lead" && locationSource !== "google_map_link",
          location_source: locationSource,
          metro,
          catchment,
          flatmap_url,
          photo_urls: row.photos.map((photo) => `/api/photos/${photo.id}`),
        };
      }),
    );

    return NextResponse.json({ leads });
  } catch (error) {
    return failure(error);
  }
}
