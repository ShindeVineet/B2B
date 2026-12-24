"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import L from "leaflet";
import type { LayerGroup, Map as LeafletMap } from "leaflet";
import type {
  OverlayLocality,
  OverlayProject,
  ScoutingMapLead,
  ScoutingOverlaysPayload,
} from "@/lib/scouting/overlay-types";

type DrawerSelection =
  | { kind: "lead"; data: ScoutingMapLead }
  | { kind: "project"; data: OverlayProject }
  | { kind: "locality"; data: OverlayLocality };

function interestColor(interest?: string | null) {
  if (interest === "High") return { color: "#b91c1c", fillColor: "#ef4444" };
  if (interest === "Medium") return { color: "#c2410c", fillColor: "#f97316" };
  if (interest === "Low" || interest === "Not Interested") {
    return { color: "#0369a1", fillColor: "#38bdf8" };
  }
  return { color: "#475569", fillColor: "#94a3b8" };
}

function flatmapHref(lat?: number | null, lng?: number | null, pinCode?: string | null, locality?: string | null) {
  const url = new URL("https://flatmap.cloud/");
  if (lat != null && lng != null && Number.isFinite(lat) && Number.isFinite(lng)) {
    url.searchParams.set("lat", lat.toFixed(5));
    url.searchParams.set("lng", lng.toFixed(5));
  }
  if (pinCode) url.searchParams.set("pin", pinCode);
  if (locality) url.searchParams.set("locality", locality);
  return url.toString();
}

export default function ScoutingMapClient({
  leads,
  overlays,
  activePin = "",
  onSelectPin,
}: {
  leads: ScoutingMapLead[];
  overlays?: ScoutingOverlaysPayload | null;
  activePin?: string;
  onSelectPin?: (pin: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const leadLayerRef = useRef<LayerGroup | null>(null);
  const storeLayerRef = useRef<LayerGroup | null>(null);
  const metroLayerRef = useRef<LayerGroup | null>(null);
  const projectLayerRef = useRef<LayerGroup | null>(null);
  const localityLayerRef = useRef<LayerGroup | null>(null);

  const [selected, setSelected] = useState<DrawerSelection | null>(null);
  const [mapError, setMapError] = useState("");
  const [pinFilter, setPinFilter] = useState(activePin);
  const [interestFilter, setInterestFilter] = useState("ALL");

  const [showLeads, setShowLeads] = useState(true);
  const [showStores, setShowStores] = useState(true);
  const [showMetro, setShowMetro] = useState(true);
  const [showProjects, setShowProjects] = useState(true);
  const [showLocalities, setShowLocalities] = useState(true);

  const effectivePin = onSelectPin ? activePin : pinFilter;

  const pinOptions = useMemo(() => {
    const pins = new Set<string>();
    for (const lead of leads) if (lead.pin_code) pins.add(lead.pin_code);
    for (const proj of overlays?.projects || []) if (proj.pin_code) pins.add(proj.pin_code);
    return [...pins].sort();
  }, [leads, overlays?.projects]);

  const filteredLeads = useMemo(() => {
    return leads.filter((lead) => {
      if (effectivePin && lead.pin_code !== effectivePin) return false;
      const interest = lead.consultations?.[0]?.interest_level || "";
      if (interestFilter === "NEEDS_CONSULT") return !lead.consultations?.length;
      if (interestFilter !== "ALL") return interest === interestFilter;
      return true;
    });
  }, [leads, effectivePin, interestFilter]);

  const plottedLeads = useMemo(
    () =>
      filteredLeads.filter(
        (lead) =>
          Number.isFinite(Number(lead.lat)) &&
          Number.isFinite(Number(lead.lng)) &&
          lead.lat != null &&
          lead.lng != null,
      ),
    [filteredLeads],
  );
  const unlocatedCount = filteredLeads.length - plottedLeads.length;

  useEffect(() => {
    if (!container.current || mapRef.current) return;
    let timer = 0;
    try {
      const map = L.map(container.current, { center: [12.9716, 77.5946], zoom: 11, zoomControl: true });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "© OpenStreetMap contributors",
        maxZoom: 19,
      }).addTo(map);
      mapRef.current = map;
      storeLayerRef.current = L.layerGroup().addTo(map);
      metroLayerRef.current = L.layerGroup().addTo(map);
      localityLayerRef.current = L.layerGroup().addTo(map);
      projectLayerRef.current = L.layerGroup().addTo(map);
      leadLayerRef.current = L.layerGroup().addTo(map);
      timer = window.setTimeout(() => map.invalidateSize(), 250);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Unable to initialize map";
      timer = window.setTimeout(() => setMapError(msg), 0);
    }
    return () => {
      window.clearTimeout(timer);
      mapRef.current?.remove();
      mapRef.current = null;
      leadLayerRef.current = null;
      storeLayerRef.current = null;
      metroLayerRef.current = null;
      projectLayerRef.current = null;
      localityLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const storeLayer = storeLayerRef.current;
    const metroLayer = metroLayerRef.current;
    const localityLayer = localityLayerRef.current;
    const projectLayer = projectLayerRef.current;
    const leadLayer = leadLayerRef.current;
    if (!map || !storeLayer || !metroLayer || !localityLayer || !projectLayer || !leadLayer) return;

    storeLayer.clearLayers();
    metroLayer.clearLayers();
    localityLayer.clearLayers();
    projectLayer.clearLayers();
    leadLayer.clearLayers();

    const boundsPoints: [number, number][] = [];

    if (showStores && overlays?.stores?.length) {
      for (const store of overlays.stores) {
        L.circle([store.lat, store.lng], {
          radius: store.radius_km * 1000,
          color: "#ea580c",
          weight: 1.5,
          dashArray: "6 4",
          fillColor: "#fdba74",
          fillOpacity: 0.08,
        })
          .bindTooltip(`${store.name} catchment (${store.radius_km} km)`)
          .addTo(storeLayer);
        L.circleMarker([store.lat, store.lng], {
          radius: 7,
          color: "#7c2d12",
          fillColor: "#ff4500",
          fillOpacity: 1,
          weight: 2,
        })
          .bindTooltip(`Showroom: ${store.name} (${store.pin_code})`)
          .addTo(storeLayer);
        boundsPoints.push([store.lat, store.lng]);
      }
    }

    if (showMetro && overlays?.metro) {
      for (const line of overlays.metro.lines) {
        L.polyline(line.coordinates, {
          color: line.color,
          weight: 3,
          opacity: 0.72,
        })
          .bindTooltip(line.name)
          .addTo(metroLayer);
      }
      for (const station of overlays.metro.stations) {
        L.circleMarker([station.lat, station.lng], {
          radius: 3.5,
          color: "#1e293b",
          fillColor: "#ffffff",
          fillOpacity: 0.95,
          weight: 1.5,
        })
          .bindTooltip(`Metro: ${station.name}`)
          .addTo(metroLayer);
      }
    }

    if (showLocalities && overlays?.localities?.length) {
      for (const loc of overlays.localities) {
        const marker = L.circleMarker([loc.centroid_lat, loc.centroid_lng], {
          radius: 12,
          color: "#0f766e",
          fillColor: "#14b8a6",
          fillOpacity: 0.22,
          weight: 1.5,
        });
        marker.bindTooltip(
          `${loc.name}${loc.avg_price_sqft ? ` · ₹${loc.avg_price_sqft.toLocaleString("en-IN")}/sq.ft.` : ""}`,
        );
        marker.on("click", () => setSelected({ kind: "locality", data: loc }));
        marker.addTo(localityLayer);
        boundsPoints.push([loc.centroid_lat, loc.centroid_lng]);
      }
    }

    if (showProjects && overlays?.projects?.length) {
      for (const proj of overlays.projects) {
        if (effectivePin && proj.pin_code !== effectivePin) continue;
        const isScouted = proj.scouted_count > 0;
        const marker = L.circleMarker([proj.lat, proj.lng], {
          radius: 7,
          color: isScouted ? "#047857" : "#6d28d9",
          fillColor: isScouted ? "#10b981" : "#8b5cf6",
          fillOpacity: 0.92,
          weight: 2,
        });
        marker.bindTooltip(
          `${proj.name}${proj.builder_name ? ` (${proj.builder_name})` : ""} · ${isScouted ? `Scouted (${proj.scouted_count})` : "Unscouted target"}`,
        );
        marker.on("click", () => setSelected({ kind: "project", data: proj }));
        marker.addTo(projectLayer);
        boundsPoints.push([proj.lat, proj.lng]);
      }
    }

    if (showLeads) {
      for (const lead of plottedLeads) {
        const lat = Number(lead.lat);
        const lng = Number(lead.lng);
        const interest = lead.consultations?.[0]?.interest_level;
        const style = interestColor(interest);
        const marker = L.circleMarker([lat, lng], {
          radius: 8,
          color: style.color,
          fillColor: style.fillColor,
          fillOpacity: 0.9,
          weight: 2,
        });
        marker.bindTooltip(
          `${lead.scouting_code || lead.lead_code || lead.company_name} · ${lead.pin_code || "No PIN"}${interest ? ` · ${interest}` : ""}`,
        );
        marker.on("click", () => setSelected({ kind: "lead", data: lead }));
        marker.addTo(leadLayer);
        boundsPoints.push([lat, lng]);
      }
    }

    if (boundsPoints.length) {
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [30, 30], maxZoom: 13 });
    }
    const timer = window.setTimeout(() => map.invalidateSize(), 100);
    return () => window.clearTimeout(timer);
  }, [plottedLeads, overlays, effectivePin, showLeads, showStores, showMetro, showProjects, showLocalities]);

  const setPin = (nextPin: string) => {
    if (onSelectPin) onSelectPin(nextPin);
    else setPinFilter(nextPin);
  };

  return (
    <div className="space-y-3">
      {mapError && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Map initialization failed: {mapError}
        </p>
      )}
      <div className="overflow-hidden rounded-2xl border border-slate-300 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <strong>Scouting Intelligence Map</strong>
            <span className="text-xs text-slate-600">
              {plottedLeads.length} plotted · {unlocatedCount} without location
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label="Filter by PIN code"
              value={effectivePin}
              onChange={(e) => setPin(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
            >
              <option value="">All PINs</option>
              {pinOptions.map((pin) => (
                <option key={pin} value={pin}>
                  PIN {pin}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by interest level"
              value={interestFilter}
              onChange={(e) => setInterestFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
            >
              <option value="ALL">All leads</option>
              <option value="High">Hot</option>
              <option value="Medium">Warm</option>
              <option value="Low">Cold</option>
              <option value="NEEDS_CONSULT">Needs consultation</option>
            </select>
            {[
              ["Leads", showLeads, setShowLeads],
              ["Catchments", showStores, setShowStores],
              ["Namma Metro", showMetro, setShowMetro],
              ...(overlays?.projects?.length ? [["Projects", showProjects, setShowProjects] as const] : []),
              ...(overlays?.localities?.length ? [["Localities", showLocalities, setShowLocalities] as const] : []),
            ].map(([label, active, setter]) => (
              <button
                key={String(label)}
                type="button"
                aria-pressed={Boolean(active)}
                onClick={() => (setter as React.Dispatch<React.SetStateAction<boolean>>)((v) => !v)}
                className={`rounded-full border px-2.5 py-1 font-medium ${
                  active ? "border-[#ff4500] bg-orange-50 text-[#c2410c]" : "border-slate-200 bg-slate-50 text-slate-600"
                }`}
              >
                {String(label)}
              </button>
            ))}
            <a
              href={flatmapHref(null, null, effectivePin || null, null)}
              target="_blank"
              rel="noreferrer"
              className="rounded-full border border-slate-300 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50"
            >
              Open Flatmap ↗
            </a>
          </div>
        </div>

        <div className="flex flex-wrap gap-3 border-b border-slate-100 bg-slate-50 px-4 py-1.5 text-[11px] text-slate-600">
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-red-500" /> Hot</span>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-orange-500" /> Warm</span>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-sky-400" /> Cold</span>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-slate-400" /> Pending consult</span>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#ff4500]" /> Showroom catchment</span>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-purple-700" /> Namma Metro</span>
          {!!overlays?.projects?.length && (
            <>
              <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-violet-500" /> Unscouted project</span>
              <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Scouted project</span>
            </>
          )}
        </div>

        <div ref={container} className="h-[62vh] min-h-[460px] w-full bg-[#e8f1f5]" />

        {unlocatedCount > 0 && (
          <p className="border-t border-slate-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
            {unlocatedCount} scouting lead{unlocatedCount === 1 ? " has" : "s have"} no usable coordinates. Open a lead below and add its PIN or location to plot it.
          </p>
        )}
      </div>

      <div className="workspace-card">
        <h2 className="font-bold">Scouting points ({filteredLeads.length})</h2>
        <div className="mt-2 grid gap-2 md:grid-cols-2">
          {filteredLeads.map((lead) => (
            <button
              key={lead.id}
              type="button"
              className="rounded-lg border border-slate-200 p-3 text-left hover:bg-orange-50"
              onClick={() => setSelected({ kind: "lead", data: lead })}
            >
              <div className="flex items-center justify-between gap-2">
                <strong>{lead.scouting_code || lead.company_name}</strong>
                {lead.consultations?.[0]?.interest_level && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                    {lead.consultations[0].interest_level}
                  </span>
                )}
              </div>
              <span className="block text-sm text-slate-600">
                {lead.company_name} · PIN {lead.pin_code || "Not recorded"}
              </span>
              {(lead.catchment || lead.metro) && (
                <span className="mt-1 block text-xs text-slate-500">
                  {lead.catchment ? `${lead.catchment.storeName} (${lead.catchment.distanceKm} km${lead.catchment.inside ? ", inside" : ""})` : ""}
                  {lead.catchment && lead.metro ? " · " : ""}
                  {lead.metro ? `Metro: ${lead.metro.name} (${lead.metro.distanceKm} km)` : ""}
                </span>
              )}
            </button>
          ))}
        </div>
        {!filteredLeads.length && (
          <p className="mt-2 text-sm text-slate-500">
            No scouting points match the current filters.
          </p>
        )}
      </div>

      {selected && (
        <aside className="fixed right-4 top-24 z-[1000] max-h-[72vh] w-80 overflow-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-xl space-y-2">
          <button
            type="button"
            className="float-right rounded border px-2 py-0.5 text-xs"
            onClick={() => setSelected(null)}
          >
            Close
          </button>

          {selected.kind === "lead" && (
            <>
              <h2 className="font-bold pr-12">{selected.data.scouting_code || selected.data.company_name}</h2>
              <p className="text-sm font-medium">{selected.data.company_name}</p>
              <p className="text-sm text-slate-600">
                {selected.data.owner_name || "No contact"} · {selected.data.phone_no || "No phone"}
              </p>
              <p className="text-sm">PIN: {selected.data.pin_code || "Not recorded"}</p>
              <p className="text-sm">
                Interest: {selected.data.consultations?.[0]?.interest_level || "Pending consultation"}
              </p>
              {selected.data.catchment && (
                <p className="text-xs text-slate-600">
                  Catchment: {selected.data.catchment.storeName} ({selected.data.catchment.distanceKm} km ·{" "}
                  {selected.data.catchment.inside ? "Inside radius" : "Outside radius"})
                </p>
              )}
              {selected.data.metro && (
                <p className="text-xs text-purple-800">
                  Nearest Metro: {selected.data.metro.name} ({selected.data.metro.distanceKm} km)
                </p>
              )}
              {selected.data.market_project && (
                <p className="text-xs text-emerald-800">
                  Project: {selected.data.market_project.name} ({selected.data.market_project.stage})
                </p>
              )}
              {selected.data.store_visits?.[0] && (
                <p className="text-xs text-orange-700">
                  Store visit: {new Date(selected.data.store_visits[0].scheduled_at).toLocaleString("en-IN")} ·{" "}
                  {selected.data.store_visits[0].store.name}
                </p>
              )}
              {selected.data.follow_up?.active && (
                <p className="text-xs text-blue-700">Follow-up: {selected.data.follow_up.due_date}</p>
              )}
              <div className="flex flex-wrap gap-2 pt-2">
                <Link
                  href={`/leads/${selected.data.id}`}
                  className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-50"
                >
                  Open lead
                </Link>
                <Link
                  href={`/leads/${selected.data.id}?open=consultation`}
                  className="rounded-lg bg-orange-600 px-2.5 py-1.5 text-xs font-semibold text-white"
                >
                  Consultation
                </Link>
                <a
                  href={selected.data.flatmap_url || flatmapHref(selected.data.lat, selected.data.lng, selected.data.pin_code)}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Flatmap ↗
                </a>
              </div>
              {!!selected.data.photo_urls?.length && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {selected.data.photo_urls.map((url) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={url} src={url} alt="Scouting site" className="h-24 w-full rounded-lg object-cover" />
                  ))}
                </div>
              )}
            </>
          )}

          {selected.kind === "project" && (
            <>
              <h2 className="font-bold pr-12">{selected.data.name}</h2>
              <p className="text-sm text-slate-600">{selected.data.builder_name || "Tracked Project"}</p>
              <p className="text-xs">Stage: <strong>{selected.data.stage}</strong></p>
              <p className="text-xs">PIN: {selected.data.pin_code || "Not recorded"}</p>
              {selected.data.price_tier && selected.data.price_tier !== "Unclassified" && (
                <p className="text-xs">Price tier: {selected.data.price_tier}</p>
              )}
              <p className="text-xs">
                Coverage: {selected.data.scouted_count > 0 ? `${selected.data.scouted_count} scouted lead(s)` : "Unscouted target"}
              </p>
              <div className="flex flex-wrap gap-2 pt-2">
                <Link
                  href={`/scouting?project_name=${encodeURIComponent(selected.data.name)}&google_map_link=${encodeURIComponent(`${selected.data.lat},${selected.data.lng}`)}&pincode=${encodeURIComponent(selected.data.pin_code || "")}&market_project_id=${encodeURIComponent(selected.data.id)}`}
                  className="rounded-lg bg-[#ff4500] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Scout this project
                </Link>
                <a
                  href={flatmapHref(selected.data.lat, selected.data.lng, selected.data.pin_code, selected.data.locality?.name)}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                >
                  Open Flatmap ↗
                </a>
              </div>
            </>
          )}

          {selected.kind === "locality" && (
            <>
              <h2 className="font-bold pr-12">{selected.data.name}</h2>
              <p className="text-xs text-slate-600">{selected.data.city}</p>
              {selected.data.avg_price_sqft && (
                <p className="text-sm font-semibold">
                  ₹{selected.data.avg_price_sqft.toLocaleString("en-IN")} /sq.ft. ({selected.data.price_tier})
                </p>
              )}
              {selected.data.cagr_3y != null && (
                <p className="text-xs text-emerald-700">3Y CAGR: {selected.data.cagr_3y}%</p>
              )}
              {!!selected.data.pin_codes?.length && (
                <p className="text-xs">PINs: {selected.data.pin_codes.join(", ")}</p>
              )}
              <div className="flex flex-wrap gap-2 pt-2">
                <Link
                  href={`/scouting?google_map_link=${encodeURIComponent(`${selected.data.centroid_lat},${selected.data.centroid_lng}`)}&pincode=${encodeURIComponent(selected.data.pin_codes?.[0] || "")}`}
                  className="rounded-lg bg-[#ff4500] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Scout in locality
                </Link>
                <a
                  href={flatmapHref(selected.data.centroid_lat, selected.data.centroid_lng, selected.data.pin_codes?.[0], selected.data.name)}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                >
                  Open Flatmap ↗
                </a>
              </div>
            </>
          )}
        </aside>
      )}
    </div>
  );
}
