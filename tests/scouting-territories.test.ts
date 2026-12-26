import test from "node:test";
import assert from "node:assert/strict";
import {
  cells,
  flow,
  rankAreas,
  territory,
} from "../src/lib/scouting/territories";

test("grid has 24 unique centres and deterministic shared edges", () => {
  assert.equal(new Set(cells.map((c) => territory(c)?.code)).size, 24);
  const [lat, lng] = cells[0].ring[0];
  assert.equal(territory({ lat, lng }, [...cells].reverse()), cells[0]);
  for (const a of cells)
    for (const b of cells) assert.equal(a.zone === b.zone, a.color === b.color);
  assert.equal(
    territory({ ...cells[0], location_source: "assigned_store" }),
    undefined,
  );
  assert.equal(territory({ lat: null, lng: null }), undefined);
});

test("closer showrooms and additional leads independently increase priority", () => {
  const store = {
    ...cells[8],
    id: "1",
    name: "Store",
    pin_code: "",
    radius_km: 5,
    region: "",
  };
  const ranked = rankAreas([], [store]);
  assert.equal(ranked[0].code, store.code);
  const lead = { ...cells[10], company_name: "Project", id: "2" };
  const score = (n: number) =>
    rankAreas(Array(n).fill(lead), [store]).find((a) => a.code === lead.code)!
      .score;
  assert.ok(score(2) > score(1) && score(1) > score(0));
});

test("scouting labels match CRM interest and cadence", () => {
  assert.deepEqual(
    ["Hot", "Warm", "Cold"].map((x) => flow(x)),
    ["High", "Medium", "Low"].map((x) => flow(x)),
  );
  assert.deepEqual(
    ["Hot", "Warm", "Cold", null, "Not Interested"].map((x) => flow(x).days),
    [1, 3, 14, 0, 0],
  );
});

import { storeGrid } from "../src/lib/scouting/territories";
const fixtures = Array.from({ length: 5 }, (_, i) => ({
  id: String(i),
  name: "Test site " + i,
  lat: 13.145 + i * 0.001,
  lng: 77.68,
  stage: "Under Construction",
  scouted_count: 0,
}));
const bagalur = {
  id: "bgr",
  name: "BGR",
  lat: 13.17,
  lng: 77.7,
  radius_km: 30,
  region: "",
  pin_code: "562149",
};
const grid = storeGrid(bagalur);

test("store catchment uses the same Bagalur territory as the city", () => {
  assert.equal(territory(bagalur, grid)?.code, territory(bagalur)?.code);
  assert.ok(territory(bagalur, grid)?.code.startsWith("Z1-"));
  assert.ok(grid.length > 0 && grid.length < cells.length);
  assert.equal(territory({ lat: null, lng: null }, grid), undefined);
});

test("latest consultation demand and development increase priority without fabricating leads", () => {
  const target = fixtures[0];
  const code = territory(target, grid)?.code;
  const score = (interest: string, booked = false) =>
    rankAreas(
      [
        {
          ...target,
          company_name: target.name,
          consultations: [{ interest_level: interest }],
          store_visits: booked
            ? [{ scheduled_at: "2027-01-01", store: { name: "BGR" } }]
            : [],
        },
      ],
      [bagalur],
      [],
      grid,
    ).find((a) => a.code === code)!.score;
  assert.ok(score("Hot") > score("Medium"));
  assert.ok(score("Warm") > score("Cold"));
  assert.ok(score("Hot", true) < score("Hot"));
  const base = rankAreas([], [bagalur], [], grid).find((a) => a.code === code)!;
  const researched = rankAreas([], [bagalur], [target], grid).find(
    (a) => a.code === code,
  )!;
  assert.ok(researched.score > base.score);
  assert.equal(researched.count, 0);
});

import {
  directions,
  indiaDate,
  queueMatch,
} from "../src/lib/scouting/worklist";

test("citywide coverage includes sample sites and both showroom locations", () => {
  const projects = fixtures;
  for (const p of projects) {
    assert.ok(territory(p), p.name);
  }
  assert.ok(territory(bagalur));
  assert.ok(territory({ lat: 12.8974241, lng: 77.7186729 }));
  assert.equal(new Set(cells.map((c) => c.code)).size, 24);
  assert.equal(new Set(cells.map((c) => c.zone)).size, 7);
});

test("resume follows the India date and skips inactive, scheduled or closed work", () => {
  const today = indiaDate(new Date("2026-12-24T18:30:00Z"));
  assert.equal(today, "2026-12-25");
  const lead = {
    id: "one",
    company_name: "test",
    lat: null,
    lng: null,
    follow_up: { active: true, due_date: today },
  };
  assert.ok(queueMatch(lead, "RESUME", today));
  for (const change of [
    { follow_up: { active: true, due_date: "2026-12-26" } },
    { follow_up: { active: false, due_date: today } },
    { status: "Converted" },
    { consultations: [{ interest_level: "Not Interested" }] },
    { store_visits: [{ scheduled_at: today, store: { name: "store" } }] },
  ])
    assert.equal(queueMatch({ ...lead, ...change }, "RESUME", today), false);
});

test("first visit invitations and completed visits are distinct", () => {
  const hot = {
    id: "one",
    company_name: "test",
    lat: null,
    lng: null,
    consultations: [{ interest_level: "Hot" }],
  };
  assert.ok(queueMatch(hot, "INVITE", "2026-12-25"));
  assert.equal(
    queueMatch({ ...hot, completed_visits: 1 }, "INVITE", "2026-12-25"),
    false,
  );
  assert.ok(
    queueMatch({ ...hot, completed_visits: 1 }, "VISITED", "2026-12-25"),
  );
  assert.equal(
    queueMatch({ ...hot, completed_visits: 1 }, "BOOKED", "2026-12-25"),
    false,
  );
});

test("field plans send only coordinates in selection order, at most four stops", () => {
  const projects = fixtures;
  const params = new URL(directions(projects.slice(0, 4))).searchParams;
  assert.equal(
    params.get("destination"),
    projects[3].lat + "," + projects[3].lng,
  );
  assert.equal(
    params.get("waypoints"),
    projects
      .slice(0, 3)
      .map((p) => p.lat + "," + p.lng)
      .join("|"),
  );
  assert.equal(directions(projects), "");
  assert.equal(directions([]), "");
});

test("records beyond the supplied polygons are left unassigned", () => {
  assert.equal(territory({ lat: 12.445618, lng: 77.010865 }), undefined);
});

test("field consultations affect priority without counting a linked contact twice", () => {
  const p = { ...fixtures[0], stage: "New Launch", site_interest: "High" };
  const row = (project: typeof p) =>
    rankAreas([], [], [project]).find((a) => a.code === territory(p)?.code)!;
  assert.equal(row(p).hot, 1);
  assert.equal(row({ ...p, scouted_count: 1 }).hot, 0);
  assert.equal(row({ ...p, stage: "Revoked" }).projects, 0);
  assert.equal(row({ ...p, stage: "Withdrawn" }).hot, 0);
  assert.equal(row(p).count, 0);
});
