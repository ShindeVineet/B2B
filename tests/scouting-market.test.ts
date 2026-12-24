import { test } from "node:test";
import assert from "node:assert/strict";
import {
  findMatchingCatchment,
  findNearestMetroStation,
  flatmapCompanionUrl,
  loadNammaMetroNetwork,
  priceTierLabel,
} from "../src/lib/scouting/market";
import { parseMarketImportText } from "../src/lib/scouting/overlay-types";

test("loads Namma Metro network and resolves nearest Bengaluru station", () => {
  const network = loadNammaMetroNetwork();
  assert.ok(network.lines.length >= 5);
  assert.ok(network.stations.length >= 50);

  const mgRoadArea = { lat: 12.9756, lng: 77.6066 };
  const nearest = findNearestMetroStation(mgRoadArea, network.stations);
  assert.ok(nearest);
  assert.ok(nearest.distanceKm < 2);
});

test("matches store catchments and classifies price tiers", () => {
  const stores = [
    { id: "s1", name: "BGR", lat: 12.889, lng: 77.597, radius_km: 10 },
    { id: "s2", name: "SJR", lat: 12.912, lng: 77.675, radius_km: 8 },
  ];
  const inside = findMatchingCatchment({ lat: 12.901, lng: 77.601 }, stores);
  assert.equal(inside?.storeName, "BGR");
  assert.equal(inside?.inside, true);

  const outside = findMatchingCatchment({ lat: 13.25, lng: 77.7 }, stores);
  assert.equal(outside?.inside, false);

  assert.equal(priceTierLabel(13500), "₹12k+ /sq.ft.");
  assert.equal(priceTierLabel(9500), "₹8k–12k /sq.ft.");
  assert.equal(priceTierLabel(6500), "< ₹8k /sq.ft.");
  assert.equal(priceTierLabel(null), "Unclassified");
});

test("builds flatmap companion URL and parses CSV/GeoJSON market imports", () => {
  const url = flatmapCompanionUrl({ lat: 12.9716, lng: 77.5946, pinCode: "560001", locality: "MG Road" });
  assert.ok(url.startsWith("https://flatmap.cloud/"));
  assert.ok(url.includes("pin=560001"));

  const csv = `name,builder_name,stage,lat,lng,pin_code,price_sqft_min,price_sqft_max\nLakeside Residences,Prestige,Under Construction,12.91,77.67,560035,11000,13000`;
  const parsedCsv = parseMarketImportText(csv);
  assert.equal(parsedCsv.projects.length, 1);
  assert.equal(parsedCsv.projects[0].name, "Lakeside Residences");

  const geo = JSON.stringify({
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [77.641, 12.978] },
        properties: { kind: "locality", name: "Indiranagar", avg_price_sqft: 14500, pin_code: "560038" },
      },
    ],
  });
  const parsedGeo = parseMarketImportText(geo);
  assert.equal(parsedGeo.type, "FeatureCollection");
  assert.equal(parsedGeo.features?.length, 1);
});
