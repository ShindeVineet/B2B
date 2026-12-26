import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getLeadFilterForUser, getStoreFilterForUser } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { failure, RequestError } from "@/lib/phase5/http";
import { localityHint } from "@/lib/scouting/field-map";
import { mapsPlaceCoordinates } from "@/lib/maps-place";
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

        select: {
          id: true,
          created_at: true,
          location_verified: true,
          geocode_source:true,geocode_status:true,
          partners:{select:{partner_status:true}},
          assigned_store_id: true,
          calling_associate_id: true,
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
          market_project: {
            select: { id: true, name: true, builder_name: true, stage: true },
          },
          calling_associate: { select: { name: true } },
          store: { select: { name: true } },
          consultations: {
            orderBy: [
              { visit_date: "desc" },
              { created_at: "desc" },
              { id: "desc" },
            ],
            take: 1,
            select: {
              id: true,
              notes: true,
              interest_level: true,
              outcome: true,
              visit_date: true,
              responses: true,
            },
          },
          photos: {
            orderBy: { created_at: "asc" },
            take: 5,
            select: { id: true },
          },
          follow_up: {
            select: { due_date: true, due_time: true, active: true },
          },
          _count: {
            select: { store_visits: { where: { status: "completed" } } },
          },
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
    const pinFor = (row: (typeof rows)[number]) =>
      row.pin_code?.replace(/\D/g, "") ||
      (!row.google_map_link?.includes("://") &&
        row.google_map_link?.match(/\b56\d{4}\b/)?.[0]) ||
      "";
    const pins = [
      ...new Set(rows.map(pinFor).filter((pin) => pin.length === 6)),
    ];
    const pinLocations = pins.length
      ? await prisma.pincodeGeocache.findMany({
          where: { pin_code: { in: pins } },
          select: { pin_code: true, lat: true, lng: true },
        })
      : [];
    const pinLocationByCode = new Map(
      pinLocations.map((location) => [location.pin_code, location]),
    );

    const hints = rows.map((row) =>
      localityHint(
        [
          row.address,
          row.google_map_link?.includes("://") ? "" : row.google_map_link,
        ].join(" "),
      ),
    );
    const centres = await prisma.marketLocality.findMany({
      where: {
        city: "Bengaluru",
        name: { in: [...new Set(hints.filter((h) => h !== null))] },
      },
      select: { name: true, centroid_lat: true, centroid_lng: true },
    });
    const leads = rows.map((row, i) => {
      const pinLocation = pinLocationByCode.get(pinFor(row));
      const hasLeadLocation = row.lat != null && row.lng != null;
      const linkLocation = mapsPlaceCoordinates(row.google_map_link);
      const centre = centres.find((c) => c.name === hints[i]);
      const estimate = centre
        ? { lat: centre.centroid_lat, lng: centre.centroid_lng }
        : null;
      const point = hasLeadLocation
        ? row
        : (linkLocation ?? pinLocation ?? estimate);
      const lat = point?.lat ?? null;
      const lng = point?.lng ?? null;
      const locationSource = hasLeadLocation
        ? "lead"
        : linkLocation
          ? "google_map_link"
          : pinLocation
            ? "pin_code"
            : estimate
              ? "locality"
              : "unlocated";
      const hasRealPoint = lat != null && lng != null;
      const metro = hasRealPoint
        ? findNearestMetroStation({ lat, lng }, metroStations)
        : null;
      const catchment = hasRealPoint
        ? findMatchingCatchment({ lat, lng }, stores)
        : null;
      const flatmap_url = flatmapCompanionUrl({
        lat: hasRealPoint ? lat : null,
        lng: hasRealPoint ? lng : null,
        pinCode: row.pin_code,
      });
      const { google_map_link, _count, ...publicRow } = row;
      return {
        ...publicRow,
        pin_code: pinFor(row) || null,
        completed_visits: _count.store_visits,
        location_hint: !hasLeadLocation ? google_map_link : null,
        lat,
        lng,
        locality_label: centre?.name,
        approximate_location:
          locationSource === "lead"
            ? !row.location_verified
            : locationSource !== "google_map_link",
        location_source: locationSource,
        metro,
        catchment,
        flatmap_url,
        photo_urls: row.photos.map((photo) => `/api/photos/${photo.id}`),
      };
    });

    return NextResponse.json(
      { leads },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return failure(error);
  }
}
