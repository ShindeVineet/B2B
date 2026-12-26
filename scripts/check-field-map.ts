import { prisma } from "../src/lib/prisma";
import { localityHint } from "../src/lib/scouting/field-map";
import { mapsPlaceCoordinates } from "../src/lib/maps-place";

async function run() {
  const rows = await prisma.lead.findMany({
    where: { is_scouted: true },
    select: {
      lat: true,
      lng: true,
      address: true,
      original_data: true,
      pin_code: true,
      google_map_link: true,
      location_verified: true,
      geocode_source: true,
      consultations: {
        orderBy: [{ visit_date: "desc" }, { created_at: "desc" }],
        take: 1,
        select: { interest_level: true, visit_lat: true, visit_lng: true },
      },
    },
  });
  const unresolved = rows.filter(
    (r) =>
      !r.lat &&
      !mapsPlaceCoordinates(r.google_map_link) &&
      !r.pin_code &&
      !r.google_map_link?.match(/\b56\d{4}\b/) &&
      !localityHint([r.address, r.google_map_link].join(" ")),
  );
  const count = (values: string[]) =>
    Object.fromEntries(
      [...new Set(values)].map((k) => [
        k,
        values.filter((x) => x === k).length,
      ]),
    );
  console.log({
    total: rows.length,
    verified: rows.filter((r) => r.location_verified).length,
    unresolved: unresolved.length,
    links: unresolved.filter((r) =>
      r.google_map_link?.startsWith("https://maps.app.goo.gl/"),
    ).length,
    fields: [
      ...new Set(unresolved.flatMap((r) => Object.keys(r.original_data || {}))),
    ],
    interest: count(
      unresolved.map((r) => r.consultations[0]?.interest_level || "pending"),
    ),
  });
}
run().finally(() => prisma.$disconnect());
