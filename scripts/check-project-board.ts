import { prisma } from "../src/lib/prisma";
import { territory } from "../src/lib/scouting/territories";
import { onHold } from "../src/lib/scouting/project-board";
import assert from "node:assert/strict";

async function run() {
  const projects = await prisma.marketProject.findMany({
    where: { source: "bangalore_all_unique_projects_combined_2026.csv" },
    select: {
      id: true,
      assigned_to_id: true,
      lat: true,
      lng: true,
      stage: true,
      locality_id: true,
      external_key: true,
      _count: { select: { events: true, leads: true } },
    },
  });
  assert.equal(projects.length, 5069);
  const areas = new Set(projects.map((p) => territory(p)?.code));
  areas.delete(undefined);
  assert(projects.every((p) => p.locality_id));
  const unassigned = projects.filter((p) => !p.assigned_to_id);
  console.log({
    total: projects.length,
    unassigned: unassigned.length,
    ready: unassigned.filter((p) => !onHold(p.stage)).length,
    onHold: projects.filter((p) => onHold(p.stage)).length,
    subzones: areas.size,
    outsideZones: projects.filter(p=>!territory(p)).length,
    localities: new Set(projects.map((p) => p.locality_id)).size,
    pins: new Set(projects.map((p) => p.lat + "," + p.lng)).size,
    events: projects.reduce((n, p) => n + p._count.events, 0),
  });
}
run().finally(() => prisma.$disconnect());
