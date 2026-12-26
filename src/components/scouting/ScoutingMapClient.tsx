"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { distanceKm, inIndia } from "@/lib/location";
import { Badge, FieldPreview, drawFieldPins } from "./FieldPins";
import { styles } from "@/lib/scouting/field-map";
import {
  areaLabel,
  cells,
  storeGrid,
  rankAreas,
  territory,
} from "@/lib/scouting/territories";
import { JourneyDrawer } from "./LeadJourney";
import { FieldDesk } from "./FieldDesk";
import { Worklist } from "./Worklist";
import { indiaDate, queueMatch } from "@/lib/scouting/worklist";
import {
  Users,
  CalendarCheck,
  BadgeCheck,
  PhoneOutgoing,
  MessagesSquare,
  Store,
  Plus,
  Maximize2,
} from "lucide-react";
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

function flatmapHref(
  lat?: number | null,
  lng?: number | null,
  pinCode?: string | null,
  locality?: string | null,
) {
  const url = new URL("https://flatmap.cloud/");
  if (
    lat != null &&
    lng != null &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
  ) {
    url.searchParams.set("lat", lat.toFixed(5));
    url.searchParams.set("lng", lng.toFixed(5));
  }
  if (pinCode) url.searchParams.set("pin", pinCode);
  if (locality) url.searchParams.set("locality", locality);
  return url.toString();
}

export default function ScoutingMapClient({
  leads: allLeads,
  loadInventory,
  overlays: source,
  role,
  refresh,
  activePin = "",
  onSelectPin,
}: {
  leads: ScoutingMapLead[];
  loadInventory: (active: boolean) => void;
  overlays?: ScoutingOverlaysPayload | null;
  role: string;
  refresh: () => void;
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

  const [choice, setSelected] = useState<DrawerSelection | null>();
  const [projectName] = useState(() =>
    new URLSearchParams(window.location.search).get("project"),
  );
  const [mapError, setMapError] = useState("");
  const [pinFilter, setPinFilter] = useState(activePin);
  const [interestFilter, setInterestFilter] = useState("ALL");

  const [showLeads, setShowLeads] = useState(true);
  const [showStores, setShowStores] = useState(true);
  const [showMetro, setShowMetro] = useState(false);
  const [preview, setPreview] = useState<{
    lead: ScoutingMapLead;
    left?: boolean;
  } | null>(null);
  const [showProjects, setShowProjects] = useState(!!projectName);
  useEffect(() => {
    if (showProjects) loadInventory(true);
  }, [loadInventory, showProjects]);
  const [fitRecords, setFitRecords] = useState(false);
  const [showLocalities, setShowLocalities] = useState(false);

  const [storeId, setStoreId] = useState("");
  const stores = source?.stores;
  const store = stores?.find((s) => s.id === storeId);
  const grid = useMemo(() => (store ? storeGrid(store) : cells), [store]);
  const leads = useMemo(
    () =>
      !store
        ? allLeads
        : allLeads.filter((lead) =>
            inIndia(lead) && lead.location_source !== "assigned_store"
              ? distanceKm(store, lead) <= store.radius_km
              : lead.assigned_store_id === store.id,
          ),
    [allLeads, store],
  );
  const overlays = useMemo(() => {
    if (!source) return null;
    const projects = showProjects
      ? source.projects.filter(
          (p) => !["Withdrawn", "Revoked"].includes(p.stage),
        )
      : [];
    if (!store) return { ...source, projects };
    return {
      ...source,
      stores: [store],
      projects: projects.filter((p) => distanceKm(store, p) <= store.radius_km),
      localities: source.localities.filter(
        (l) =>
          distanceKm(store, { lat: l.centroid_lat, lng: l.centroid_lng }) <=
          store.radius_km,
      ),
    };
  }, [source, showProjects, store]);
  const project =
    choice === undefined &&
    overlays?.projects.find((p) => p.name === projectName);
  const selected: DrawerSelection | null = project
    ? { kind: "project", data: project }
    : (choice ?? null);
  const effectivePin = onSelectPin ? activePin : pinFilter;

  const pinOptions = useMemo(() => {
    const pins = new Set<string>();
    for (const lead of leads) if (lead.pin_code) pins.add(lead.pin_code);
    for (const proj of overlays?.projects || [])
      if (proj.pin_code) pins.add(proj.pin_code);
    return [...pins].sort();
  }, [leads, overlays?.projects]);

  const [area, setArea] = useState(() => {
    const requested = new URLSearchParams(window.location.search).get("area");
    return cells.find((c) => c.code === requested)?.code ?? "";
  });
  const [showAreas, setShowAreas] = useState(true);
  const areas = useMemo(
    () => rankAreas(leads, overlays?.stores ?? [], overlays?.projects, grid),
    [leads, overlays, grid],
  );
  const today = indiaDate();
  const filteredLeads = useMemo(() => {
    return leads.filter((lead) => {
      if (area && territory(lead, grid)?.code !== area) return false;
      if (effectivePin && lead.pin_code !== effectivePin) return false;
      return queueMatch(lead, interestFilter, today);
    });
  }, [leads, effectivePin, interestFilter, area, grid, today]);

  const plottedLeads = useMemo(
    () =>
      filteredLeads.filter(
        (lead) =>
          Number.isFinite(Number(lead.lat)) &&
          Number.isFinite(Number(lead.lng)) &&
          lead.location_source !== "assigned_store" &&
          inIndia(lead),
      ),
    [filteredLeads],
  );
  const awaiting = filteredLeads.filter((l) =>
    queueMatch(l, "UNLOCATED", today),
  );
  const missing = leads.filter((l) => queueMatch(l, "UNLOCATED", today)).length;
  const [resetKey, setResetKey] = useState(0);
  const [routeError, setRouteError] = useState(false);

  useEffect(() => {
    if (!container.current || mapRef.current) return;
    let timer = 0;
    try {
      const map = L.map(container.current, {
        center: [12.9716, 77.5946],
        zoom: 11,
        zoomControl: true,
        zoomSnap: 0.25,
        scrollWheelZoom: false,
      });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "© OpenStreetMap contributors",
        maxZoom: 19,
      })
        .on("tileerror", () => setRouteError(true))
        .on("tileload", () => setRouteError(false))
        .addTo(map);
      mapRef.current = map;
      storeLayerRef.current = L.layerGroup().addTo(map);
      metroLayerRef.current = L.layerGroup().addTo(map);
      localityLayerRef.current = L.layerGroup().addTo(map);
      projectLayerRef.current = L.layerGroup().addTo(map);
      leadLayerRef.current = L.layerGroup().addTo(map);
      timer = window.setTimeout(() => map.invalidateSize(), 250);
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : "Unable to initialize map";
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
    if (
      !map ||
      !storeLayer ||
      !metroLayer ||
      !localityLayer ||
      !projectLayer ||
      !leadLayer
    )
      return;

    storeLayer.clearLayers();
    metroLayer.clearLayers();
    localityLayer.clearLayers();
    projectLayer.clearLayers();
    leadLayer.clearLayers();

    const boundsPoints: [number, number][] = [];

    const focus = areas.find((a) => a.code === area);
    if (showAreas)
      areas.forEach((a, i) => {
        L.polygon(a.ring, {
          color: a.color,
          weight: a === focus ? 4 : 2,
          opacity: 0.95,
          fillColor: a.color,
          fillOpacity: a === focus ? 0.42 : 0.2,
        })
          .bindTooltip(`#${i + 1} · ${areaLabel(a.code)} · ${a.count} leads`)
          .on("click", () => setArea(a.code))
          .addTo(storeLayer);
      });
    if (showAreas && !fitRecords) {
      for (const cell of areas) {
        if (!focus || focus.code === cell.code)
          L.marker([cell.lat, cell.lng], {
            interactive: false,
            keyboard: false,
            icon: L.divIcon({
              className: "sc-zone-label",
              html: cell.code,
              iconSize: [48, 18],
            }),
          }).addTo(storeLayer);
      }
    }
    if (showStores && overlays?.stores?.length) {
      for (const store of overlays.stores) {
        L.circle([store.lat, store.lng], {
          interactive: !showAreas,
          radius: store.radius_km * 1000,
          color: "#ea580c",
          weight: 1.5,
          dashArray: "6 4",
          fillColor: "#fdba74",
          fillOpacity: 0.018,
        })
          .bindTooltip(`${store.name} catchment (${store.radius_km} km)`)
          .addTo(storeLayer);
        L.marker([store.lat, store.lng], {
          title: store.name,
          zIndexOffset: 450,
          icon: L.divIcon({
            className: "sc-store",
            iconSize: [28, 28],
            html: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2"><path d="M4 11v10h16V11M2 10l3-7h14l3 7q-2 4-5 0-2 4-5 0-2 4-5 0-3 4-5 0ZM10 21v-6h4v6"/></svg>',
          }),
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
      const pins = new Map<string, OverlayProject[]>();
      for (const p of overlays.projects) {
        const key = p.lat + "," + p.lng;
        if (!pins.has(key)) pins.set(key, []);
        pins.get(key)!.push(p);
      }
      for (const group of pins.values()) {
        const proj = group.find(
          (p) => !effectivePin || p.pin_code === effectivePin,
        );
        if (!proj) continue;
        if (effectivePin && proj.pin_code !== effectivePin) continue;
        if (area && territory(proj, grid)?.code !== area) continue;
        const isScouted = group.every(
          (p) => p.scouted_count > 0 || p.site_interest,
        );
        const marker = L.circleMarker([proj.lat, proj.lng], {
          radius: Math.min(14, 5 + Math.log2(group.length)),
          color: "#fff",
          fillColor: isScouted
            ? "#047857"
            : group.every((p) => p.assigned)
              ? "#6635cc"
              : "#FF4500",
          fillOpacity: 0.92,
          weight: 2,
        });
        const tip = document.createElement("span");
        tip.textContent =
          group.length > 1
            ? group.length + " projects · View list"
            : proj.name +
              " · " +
              (isScouted
                ? "Scouted"
                : proj.assigned
                  ? "Assigned"
                  : "Unassigned");
        marker.bindTooltip(tip);
        marker.on("click", () => {
          setSelected({ kind: "project", data: proj });
        });
        marker.addTo(projectLayer);
        boundsPoints.push([proj.lat, proj.lng]);
      }
    }

    if (showLeads)
      for (const l of plottedLeads) boundsPoints.push([l.lat!, l.lng!]);
    if (fitRecords && !focus && plottedLeads.length) {
      map.fitBounds(
        L.latLngBounds(plottedLeads.map((l) => L.latLng(l.lat!, l.lng!))),
        { padding: [70, 70], maxZoom: 15 },
      );
    } else if (focus)
      map.fitBounds([
        [focus.south, focus.west],
        [focus.north, focus.east],
      ]);
    else if (showAreas && areas.length && !effectivePin) {
      const grid = L.latLngBounds([]);
      for (const cell of areas) {
        grid.extend([cell.south, cell.west]);
        grid.extend([cell.north, cell.east]);
      }
      if (!store) boundsPoints.forEach((point) => grid.extend(point));
      map.fitBounds(grid, { padding: [12, 12] });
    } else if (boundsPoints.length) {
      map.fitBounds(L.latLngBounds(boundsPoints), {
        padding: [30, 30],
        maxZoom: 13,
      });
    }
    const redraw = () => {
      leadLayer.clearLayers();
      if (showLeads)
        drawFieldPins(
          map,
          leadLayer,
          plottedLeads,
          (lead) => setSelected({ kind: "lead", data: lead }),
          (lead, left) => setPreview(lead ? { lead, left } : null),
        );
    };
    redraw();
    const hide = () => setPreview(null);
    map.on("zoomend", redraw).on("movestart", hide);
    const timer = window.setTimeout(() => map.invalidateSize(), 100);
    return () => {
      map.off("zoomend", redraw).off("movestart", hide);
      window.clearTimeout(timer);
    };
  }, [
    fitRecords,
    grid,
    resetKey,
    store,
    areas,
    area,
    showAreas,
    plottedLeads,
    overlays,
    effectivePin,
    showLeads,
    showStores,
    showMetro,
    showProjects,
    showLocalities,
  ]);

  const setPin = (nextPin: string) => {
    setPreview(null);
    if (onSelectPin) onSelectPin(nextPin);
    else setPinFilter(nextPin);
  };

  const clear = () => {
    setPreview(null);
    setArea("");
    setPin("");
    setInterestFilter("ALL");
    setSelected(null);
    setResetKey((k) => k + 1);
  };
  const cards = [
    ["ALL", "Scouted leads", Users, "All records"],
    ["RESUME", "Resume", PhoneOutgoing, "Due or overdue"],
    ["NEEDS_CONSULT", "First consultation", MessagesSquare, "Pending"],
    ["INVITE", "Invite to store", Store, "Hot · first visit"],
    ["BOOKED", "Visits booked", CalendarCheck, "Scheduled"],
    ["VISITED", "Visited showroom", BadgeCheck, "Completed visits"],
  ] as const;

  return (
    <div className="sc-board">
      <div className="sc-numbers">
        {cards.map(([key, label, Icon, caption]) => (
          <button
            key={key}
            data-queue={key}
            aria-pressed={interestFilter === key && !area && !effectivePin}
            onClick={() => {
              clear();
              setInterestFilter(key);
              document
                .getElementById("scouting-points")
                ?.scrollIntoView({ block: "start" });
            }}
          >
            <span>
              <Icon size={15} />
              {label}
            </span>
            <b>{leads.filter((l) => queueMatch(l, key, today)).length}</b>
            <small>
              {key === "VISITED" && leads.length
                ? Math.round(
                    (100 * leads.filter((l) => l.completed_visits).length) /
                      leads.length,
                  ) + "% of leads · any store"
                : caption}
            </small>
          </button>
        ))}
      </div>
      <div className="sc-line">
        <div>
          <h2>
            {store?.name ?? "Bengaluru"}{" "}
            <span>
              {new Set(areas.map((a) => a.zone)).size} zones · {areas.length}{" "}
              subzones
            </span>
          </h2>
          <small>
            {plottedLeads.length} mapped ·{" "}
            {plottedLeads.filter((l) => l.approximate_location).length}{" "}
            estimated · {missing} need location
          </small>
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <select
            aria-label="Map extent"
            value={fitRecords ? "leads" : "all"}
            onChange={(e) => {
              clear();
              setFitRecords(e.target.value === "leads");
              setShowAreas(true);
            }}
          >
            <option value="leads">Focus on leads</option>
            <option value="all">Show all zones</option>
          </select>
          <select
            aria-label="Showroom"
            value={store?.id ?? ""}
            onChange={(e) => {
              setStoreId(e.target.value);
              clear();
            }}
          >
            <option value="">All Bengaluru</option>
            {stores?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.pin_code === "562149" ? "Bagalur · " : ""}
                {s.name} · {s.radius_km} km
              </option>
            ))}
          </select>
          {role !== "analyst" && (
            <Link
              className="sc-action"
              href={`/scouting?store_id=${store?.id ?? ""}`}
            >
              <Plus size={16} />
              Add lead
            </Link>
          )}
        </div>
      </div>
      {mapError && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Map initialization failed: {mapError}
        </p>
      )}
      <div className="sc-layout">
        <div className="sc-map">
          <div className="sc-layers">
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
            {interestFilter !== "ALL" && (
              <button onClick={() => setInterestFilter("ALL")}>
                Clear lead filter ×
              </button>
            )}
            {[
              ["Subzones", showAreas, setShowAreas],
              ["Leads", showLeads, setShowLeads],
              ["Catchments", showStores, setShowStores],
              ["Namma Metro", showMetro, setShowMetro],

              ...(overlays?.localities?.length
                ? [["Localities", showLocalities, setShowLocalities] as const]
                : []),
            ].map(([label, active, setter]) => (
              <button
                key={String(label)}
                type="button"
                aria-pressed={Boolean(active)}
                onClick={() =>
                  (setter as React.Dispatch<React.SetStateAction<boolean>>)(
                    (v) => !v,
                  )
                }
                className={`rounded-full border px-2.5 py-1 font-medium ${
                  active
                    ? "border-[#ff4500] bg-orange-50 text-[#c2410c]"
                    : "border-slate-200 bg-slate-50 text-slate-600"
                }`}
              >
                {String(label)}
              </button>
            ))}
            <button
              className="sc-csv-switch"
              aria-pressed={showProjects}
              onClick={() => {
                clear();
                setFitRecords(showProjects);
                setShowProjects(!showProjects);
              }}
            >
              {showProjects ? "Hide CSV" : "Show CSV"}
            </button>
            <button
              aria-label="Reset map"
              title="Reset map and filters"
              onClick={() => {
                clear();
                setFitRecords(false);
                setStoreId("");
                setShowAreas(true);
                setShowLeads(true);
                setShowProjects(false);
                setShowLocalities(false);
                setShowStores(true);
                setShowMetro(false);
              }}
            >
              <Maximize2 size={15} />
            </button>
          </div>
          {showAreas && (
            <div
              className="flex flex-wrap gap-x-4 gap-y-1 px-3 py-2 text-xs text-slate-700"
              aria-label="Zone colours"
            >
              {[...new Set(grid.map((c) => c.zone))].map((zone) => {
                const members = grid.filter((c) => c.zone === zone);
                return (
                  <span
                    key={zone}
                    className="inline-flex items-center gap-1.5"
                    title={members.map((c) => c.name).join(", ")}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: members[0].color }}
                    />
                    {zone} · {members.map((c) => c.code).join(", ")}
                  </span>
                );
              })}
            </div>
          )}

          {routeError && (
            <p role="alert" className="p-2 text-sm">
              Map tiles unavailable. Territories and worklists remain usable.
            </p>
          )}
          <div className="sc-field-frame">
            <div ref={container} className="sc-canvas isolate" />
            {preview && (
              <div className={"sc-floating " + (preview.left ? "left" : "")}>
                <FieldPreview lead={preview.lead} grid={grid} />
              </div>
            )}
          </div>
          {showLeads && awaiting.length > 0 && (
            <div className="sc-unplaced">
              <b>Needs location · {awaiting.length}</b>
              {awaiting.map((l) => (
                <button
                  key={l.id}
                  onMouseEnter={() => setPreview({ lead: l })}
                  onMouseLeave={() => setPreview(null)}
                  onFocus={() => setPreview({ lead: l })}
                  onBlur={() => setPreview(null)}
                  onClick={() => {
                    setPreview(null);
                    setSelected({ kind: "lead", data: l });
                  }}
                >
                  <Badge interest={l.consultations?.[0]?.interest_level} />
                  {l.company_name}
                </button>
              ))}
            </div>
          )}
          <div className="sc-key">
            {Object.keys(styles).map((level) => (
              <span key={level}>
                <Badge
                  interest={
                    level === "Not interested" ? "Not Interested" : level
                  }
                />
                {level}
              </span>
            ))}
            <span>Dashed ring · estimate</span>
            {showProjects && (
              <span>
                CSV dots · orange open, purple assigned, green visited
              </span>
            )}
          </div>
        </div>
        <FieldDesk
          inspect={(l) => {
            setPreview(null);
            setSelected({ kind: "lead", data: l });
          }}
          peek={(l) => setPreview(l ? { lead: l } : null)}
          leads={leads}
          showProjects={showProjects}
          key={String(showProjects) + (store?.id ?? "city")}
          areas={areas}
          area={area}
          projects={overlays?.projects ?? []}
          choose={(code) => {
            setArea(code);
            setPin("");
            setShowAreas(true);
            setSelected(null);
          }}
          open={(p) => {
            setPin("");
            setArea(territory(p, grid)?.code ?? "");
            setShowProjects(true);
            setSelected({ kind: "project", data: p });
          }}
        />
      </div>
      <div className="sc-note">
        <span>
          <b>
            {leads.length - missing} of {leads.length} records mapped
          </b>{" "}
          · Check estimated positions before assigning visits. Subzone
          assignment sets coverage and preserves lead ownership.
        </span>
        <button
          onClick={() => {
            clear();
            setInterestFilter("UNLOCATED");
            document.getElementById("scouting-points")?.scrollIntoView();
          }}
        >
          Review locations →
        </button>
      </div>
      <Worklist
        key={[store?.id, area, effectivePin, interestFilter].join("/")}
        leads={filteredLeads}
        grid={grid}
        scope={[store?.name || "Bengaluru", areaLabel(area), effectivePin]
          .filter(Boolean)
          .join(" · ")}
        manage={["super_admin", "b2b_head"].includes(role)}
        group={interestFilter}
        change={setInterestFilter}
        clear={clear}
        open={(l) => setSelected({ kind: "lead", data: l })}
        refresh={refresh}
      />
      {selected?.kind === "lead" && (
        <JourneyDrawer
          key={selected.data.id}
          pin={selected.data}
          close={() => setSelected(null)}
          refresh={refresh}
        />
      )}
      {selected && selected.kind !== "lead" && (
        <aside className="fixed right-2 top-20 z-[1000] max-h-[82dvh] w-[min(380px,95vw)] overflow-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-xl space-y-2">
          <button
            type="button"
            className="float-right rounded border px-2 py-0.5 text-xs"
            onClick={() => setSelected(null)}
          >
            Close
          </button>

          {selected.kind === "project" && (
            <>
              <h2 className="font-bold pr-12">{selected.data.name}</h2>
              <p className="text-sm text-slate-600">
                {selected.data.builder_name || "Tracked Project"} ·{" "}
                {selected.data.area ||
                  selected.data.locality?.name ||
                  "Bengaluru"}
              </p>
              <p className="text-xs font-semibold text-teal-800">
                {areaLabel(
                  territory(selected.data, grid)?.code ?? "Outside zones",
                )}{" "}
                ·{" "}
                {overlays?.stores
                  .map(
                    (s) =>
                      s.name +
                      " " +
                      distanceKm(s, selected.data).toFixed(1) +
                      " km",
                  )
                  .join(" · ")}
              </p>
              <p className="text-xs">
                Stage: <strong>{selected.data.stage}</strong>
              </p>
              <p className="text-xs">
                PIN: {selected.data.pin_code || "Not recorded"}
              </p>
              {selected.data.price_tier &&
                selected.data.price_tier !== "Unclassified" && (
                  <p className="text-xs">
                    Price tier: {selected.data.price_tier}
                  </p>
                )}
              <p className="text-xs">
                Coverage:{" "}
                {selected.data.site_interest ||
                  (selected.data.scouted_count > 0
                    ? `${selected.data.scouted_count} scouted lead(s)`
                    : selected.data.assigned
                      ? "Assigned"
                      : "Unassigned")}
              </p>
              {overlays?.projects.some(
                (p) =>
                  p.id !== selected.data.id &&
                  p.lat === selected.data.lat &&
                  p.lng === selected.data.lng,
              ) && (
                <label className="block text-xs">
                  Projects at this pin
                  <select
                    className="mt-1 w-full rounded-lg border p-2"
                    value={selected.data.id}
                    onChange={(e) => {
                      const project = overlays.projects.find(
                        (p) => p.id === e.target.value,
                      );
                      if (project)
                        setSelected({ kind: "project", data: project });
                    }}
                  >
                    {overlays.projects
                      .filter(
                        (p) =>
                          p.lat === selected.data.lat &&
                          p.lng === selected.data.lng,
                      )
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              <div className="flex flex-wrap gap-2 pt-2">
                {role !== "analyst" && (
                  <Link
                    href={`/scouting?project_name=${encodeURIComponent(selected.data.name)}&google_map_link=${encodeURIComponent(`${selected.data.lat},${selected.data.lng}`)}&pincode=${encodeURIComponent(selected.data.pin_code || "")}&store_id=${store?.id ?? ""}&approximate=1&market_project_id=${encodeURIComponent(selected.data.id)}`}
                    className="rounded-lg bg-[#ff4500] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Scout this project
                  </Link>
                )}
                <a
                  href={flatmapHref(
                    selected.data.lat,
                    selected.data.lng,
                    selected.data.pin_code,
                    selected.data.locality?.name,
                  )}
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
                  ₹{selected.data.avg_price_sqft.toLocaleString("en-IN")}{" "}
                  /sq.ft. ({selected.data.price_tier})
                </p>
              )}
              {selected.data.cagr_3y != null && (
                <p className="text-xs text-emerald-700">
                  3Y CAGR: {selected.data.cagr_3y}%
                </p>
              )}
              {!!selected.data.pin_codes?.length && (
                <p className="text-xs">
                  PINs: {selected.data.pin_codes.join(", ")}
                </p>
              )}
              <div className="flex flex-wrap gap-2 pt-2">
                {role !== "analyst" && (
                  <Link
                    href={`/scouting?google_map_link=${encodeURIComponent(`${selected.data.centroid_lat},${selected.data.centroid_lng}`)}&pincode=${encodeURIComponent(selected.data.pin_codes?.[0] || "")}`}
                    className="rounded-lg bg-[#ff4500] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Scout in locality
                  </Link>
                )}
                <a
                  href={flatmapHref(
                    selected.data.centroid_lat,
                    selected.data.centroid_lng,
                    selected.data.pin_codes?.[0],
                    selected.data.name,
                  )}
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
