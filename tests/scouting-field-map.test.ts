import test from "node:test";
import assert from "node:assert/strict";
import {
  validTerritory,
  territory,
  cells,
  storeGrid,
} from "../src/lib/scouting/territories";
import {
  fieldLocation,
  markerLevel,
  localityHint,
  separatePins,
} from "../src/lib/scouting/field-map";

test("My Maps city and showroom subzones keep shared boundaries and assignable codes", () => {
  for (const grid of [
    cells,
    ...[5, 15, 30].map((radius_km) =>
      storeGrid({ id: "test", lat: 13.17, lng: 77.7, radius_km }),
    ),
  ]) {
    for (const c of grid) {
      assert.equal(territory(c, grid), c);
      assert.ok(validTerritory(c.code, grid));
      assert.ok(!validTerritory(c.code + " / 1-1", grid));
    }
  }
});

test("interest levels use separate marker categories", () => {
  assert.deepEqual(
    [
      "High",
      "Hot",
      "Medium",
      "Warm",
      "Low",
      "Cold",
      "Not Interested",
      null,
    ].map(markerLevel),
    ["Hot", "Hot", "Warm", "Warm", "Cold", "Cold", "Not interested", "Pending"],
  );
});
test("overlapping icons separate while saved positions stay unchanged", () => {
  const pts = Array.from({ length: 36 }, () => ({ x: 20, y: 75 }));
  const layout = separatePins(pts);
  assert.ok(pts.every((p) => p.x === 20 && p.y === 75));
  layout.forEach((p, i) =>
    assert.ok(
      layout.slice(0, i).every((q) => Math.hypot(q.x - p.x, q.y - p.y) >= 32),
    ),
  );
});
test("locality hints are explicitly estimates, ambiguous text remains unlocated", () => {
  assert.equal(localityHint("Hennur Bagalur Road"), "Hennur Bagalur Road");
  assert.equal(localityHint("NA"), null);
  assert.equal(localityHint("2nd floor"), null);
  const lead = {
    id: "test",
    company_name: "sample",
    lat: 13,
    lng: 77.6,
    location_source: "locality",
    locality_label: "Bagalur",
  };
  assert.match(fieldLocation(lead), /estimate/);
  assert.equal(fieldLocation({ ...lead, lat: null }), "Needs location");
});

import { queueMatch } from "../src/lib/scouting/worklist";
test("declined records remain separate from cold leads and positions filter accurately", () => {
  const lead = {
    id: "test",
    company_name: "example",
    lat: 13,
    lng: 77.6,
    approximate_location: true,
    consultations: [{ interest_level: "Not Interested" }],
  };
  assert.equal(queueMatch(lead, "Low", "2026-12-25"), false);
  assert.equal(queueMatch(lead, "DECLINED", "2026-12-25"), true);
  assert.equal(queueMatch(lead, "ESTIMATE", "2026-12-25"), true);
  assert.equal(queueMatch(lead, "VERIFIED", "2026-12-25"), false);
  assert.equal(
    queueMatch({ ...lead, lat: null }, "ESTIMATE", "2026-12-25"),
    false,
  );
});
