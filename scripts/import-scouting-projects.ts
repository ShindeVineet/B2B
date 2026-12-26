import { execFileSync } from "node:child_process";
import { prisma } from "../src/lib/prisma";
import { projectKey } from "../src/lib/scouting/targets";
import { territory } from "../src/lib/scouting/territories";

const source = "bangalore_all_unique_projects_combined_2026.csv";
async function main() {
  const input: Record<string, string>[] = JSON.parse(
    execFileSync(
      "python3",
      [
        "-c",
        "import csv,json,sys;print(json.dumps(list(csv.DictReader(open(sys.argv[1],encoding='utf-8-sig')))))",
        process.argv[2],
      ],
      { encoding: "utf8", maxBuffer: 10000000 },
    ),
  );
  const [existing, leads, places] = await Promise.all([
    prisma.marketProject.findMany({
      select: {
        name: true,
        assigned_to_id: true,
        external_key: true,
        active: true,
      },
    }),
    prisma.lead.findMany({
      where: { is_scouted: true },
      select: {
        company_name: true,
        calling_associate_id: true,
        assigned_ground_rep_id: true,
      },
    }),
    prisma.marketLocality.findMany({
      where: { city: "Bengaluru" },
      select: { name: true, id: true },
    }),
  ]);
  const occupied = new Set([
    ...existing.filter((p) => p.assigned_to_id).map((p) => projectKey(p.name)),
    ...leads
      .filter((l) => l.calling_associate_id || l.assigned_ground_rep_id)
      .map((l) => projectKey(l.company_name)),
  ]);
  const names = new Set(existing.map((p) => p.name.trim().toLowerCase()));
  const rows = input.map((r) => {
    const name = r.name.trim(),
      lat = Number(r.lat),
      lng = Number(r.lng);
    if (
      !name ||
      !r.locality_name ||
      !(lat > 12 && lat < 14 && lng > 76 && lng < 79) ||
      !/^\d{6}$/.test(r.pin_code)
    )
      throw Error(name);
    return {
      name,
      lat,
      lng,
      builder_name: r.builder_name,
      stage: r.stage,
      pin_code: r.pin_code,
      price_sqft_min: Number(r.price_sqft_min),
      price_sqft_max: Number(r.price_sqft_max),
      source,
      external_key: "blr26:" + name.toLowerCase(),
      place: r.locality_name,
    };
  });
  if (new Set(rows.map((r) => r.external_key)).size !== rows.length)
    throw Error("Duplicate names");
  const pending = rows.filter(
    (r) =>
      !occupied.has(projectKey(r.name)) && !names.has(r.name.toLowerCase()),
  );
  console.log({
    input: rows.length,
    existing: existing.length,
    assignedMatches: rows.filter((r) => occupied.has(projectKey(r.name)))
      .length,
    existingMatches: rows.filter((r) => names.has(r.name.toLowerCase())).length,
    insert: pending.length,
    outer: pending.filter((r) => !territory(r)).length,
    localities: places.length,
  });
  if (!process.argv.includes("--apply") || !pending.length) return;
  if (pending.some((r) => !territory(r)))
    throw Error("Review projects outside the operating grid before importing");
  const ids = new Map(places.map((p) => [p.name.toLowerCase(), p.id]));
  const locations = [...new Set(pending.map((p) => p.place))]
    .filter((n) => !ids.has(n.toLowerCase()))
    .map((name) => {
      const group = pending.filter((p) => p.place === name);
      const avg = (key: "lat" | "lng") =>
        group.reduce((s, p) => s + p[key], 0) / group.length;
      const id = "blr26:" + name;
      ids.set(name.toLowerCase(), id);
      return {
        id,
        name,
        source,
        external_key: id,
        centroid_lat: avg("lat"),
        centroid_lng: avg("lng"),
        pin_codes: [...new Set(group.map((p) => p.pin_code))],
      };
    });
  await prisma.$transaction(
    async (tx) => {
      await tx.marketLocality.createMany({ data: locations });
      for (let i = 0; i < pending.length; i += 500)
        await tx.marketProject.createMany({
          data: pending
            .slice(i, i + 500)
            .map(({ place, ...p }) => ({
              ...p,
              locality_id: ids.get(place.toLowerCase())!,
            })),
        });
      console.log(
        "Imported",
        await tx.marketProject.count({
          where: { source, assigned_to_id: null },
        }),
      );
    },
    { timeout: 120000 },
  );
}
main().finally(() => prisma.$disconnect());
