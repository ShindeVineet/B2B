const zones=["North West","North","North East","West","Central","East","South West","South","South East"];
// Stable operational grid. Keep codes and edges aligned with persisted assignments.
const originalCells = Array.from({ length: 36 }, (_, i) => {
  const row = Math.floor(i / 6),
    col = i % 6;
  const zone = zones[Math.floor(row / 2) * 3 + Math.floor(col / 2)];
  const code = zone + " " + (1 + (row % 2) * 2 + (col % 2));
  const north = 13.16 - row * 0.065,
    west = 77.39 + col * 0.075;
  const south = 13.16 - (row + 1) * 0.065,
    east = 77.39 + (col + 1) * 0.075;
  return {
    zone,
    code,
    north,
    west,
    south,
    east,
    lat: (north + south) / 2,
    lng: (west + east) / 2,
  };
});

// Keep every original boundary and code. Add a perimeter for the airport and outer corridors.
const latEdges = [
  13.3,
  ...Array.from({ length: 7 }, (_, i) => 13.16 - i * 0.065),
  12.69,
];
const lngEdges = [
  77.3,
  ...Array.from({ length: 7 }, (_, i) => 77.39 + i * 0.075),
  77.94,
];
const cityCore = [
  ...originalCells,
  ...Array.from({ length: 64 }, (_, i) => {
    const r = Math.floor(i / 8),
      c = i % 8;
    const north = latEdges[r],
      south = latEdges[r + 1],
      east = lngEdges[c + 1],
      west = lngEdges[c];
    const band = (x: number) => (x < 3 ? 0 : x < 5 ? 1 : 2);
    const zone = zones[band(r) * 3 + band(c)];
    return {
      zone,
      code: zone + " · " + "ABCDEFGH"[r] + (c + 1),
      north,
      south,
      east,
      west,
      lat: (north + south) / 2,
      lng: (east + west) / 2,
    };
  }).filter((_, i) => i < 8 || i >= 56 || i % 8 === 0 || i % 8 === 7),
];

// Extend the three outer corridors without moving any existing territory.
const outerEdges = [77, 77.3, lngEdges[3], lngEdges[5], 77.94];
const extension = [13.6, 13.3, latEdges[3], latEdges[5], 12.69, 12.4];
export const cells = [
  ...cityCore,
  ...Array.from({ length: 20 }, (_, i) => {
    const row = Math.floor(i / 4),
      col = i % 4;
    const west = outerEdges[col],
      east = outerEdges[col + 1],
      north = extension[row],
      south = extension[row + 1];
    const zone =
      zones[Math.max(0, Math.min(2, row - 1)) * 3 + Math.max(0, col - 1)];
    return {
      north,
      south,
      west,
      east,
      zone,
      code: zone + " · Outer " + (i + 1),
      lat: (north + south) / 2,
      lng: (west + east) / 2,
    };
  }).filter((_, i) => i < 4 || i >= 16 || i % 4 === 0),
];
