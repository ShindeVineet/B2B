"use client";
import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import type { Map as LeafletMap, LayerGroup } from "leaflet";

type Lead = {
  id: string; scouting_code?: string | null; company_name: string; owner_name?: string | null;
  phone_no?: string | null; pin_code?: string | null; lat: number; lng: number;
  approximate_location?: boolean; location_source?: string;
  consultations?: { interest_level?: string | null }[]; photo_urls?: string[];
  follow_up?: { active: boolean; due_date: string; due_time?: string | null } | null;
  store_visits?: { scheduled_at: string; store: { name: string } }[];
};

export default function ScoutingMapClient({ leads }: { leads: Lead[] }) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const layerRef = useRef<LayerGroup | null>(null);
  const [selected, setSelected] = useState<Lead | null>(null);
  const [mapError, setMapError] = useState("");
  const plottedLeads = leads.filter(lead => Number.isFinite(Number(lead.lat)) && Number.isFinite(Number(lead.lng)) && lead.lat != null && lead.lng != null);
  const unlocatedCount = leads.length - plottedLeads.length;

  useEffect(() => {
    if (!container.current || mapRef.current) return;
    try {
      const map = L.map(container.current, { center: [20.59, 78.96], zoom: 5, zoomControl: true });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "© OpenStreetMap contributors", maxZoom: 19,
      }).addTo(map);
      mapRef.current = map;
      layerRef.current = L.layerGroup().addTo(map);
      window.setTimeout(() => map.invalidateSize(), 250);
    } catch (error) {
      setMapError(error instanceof Error ? error.message : "Unable to initialize map");
    }
    return () => { mapRef.current?.remove(); mapRef.current = null; layerRef.current = null; };
  }, []);

  useEffect(() => {
    const map = mapRef.current, layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    const markers = plottedLeads.map(lead => {
      const marker = L.circleMarker([lead.lat, lead.lng], { radius: 8, color: "#ea580c", fillColor: "#fb923c", fillOpacity: 0.9, weight: 2 });
      marker.bindTooltip(`${lead.scouting_code || lead.company_name} · ${lead.pin_code || "No PIN"}`);
      marker.on("click", () => setSelected(lead));
      return marker;
    });
    markers.forEach(marker => marker.addTo(layer));
    if (markers.length) map.fitBounds(L.latLngBounds(plottedLeads.map(lead => [lead.lat, lead.lng] as [number, number])), { padding: [30, 30], maxZoom: 14 });
    window.setTimeout(() => map.invalidateSize(), 100);
  }, [plottedLeads]);

  return <div className="space-y-3">
    {mapError && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Map initialization failed: {mapError}</p>}
    <div className="overflow-hidden rounded-2xl border border-slate-300 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <strong>Scouting map</strong>
        <span className="text-sm text-slate-600">{plottedLeads.length} plotted · {unlocatedCount} without location</span>
      </div>
      <div ref={container} className="h-[70vh] min-h-[500px] w-full bg-[#e8f1f5]" />
      {unlocatedCount > 0 && <p className="border-t border-slate-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">{unlocatedCount} scouting lead{unlocatedCount === 1 ? " has" : "s have"} no usable coordinates. Open a lead below and add its PIN or location to plot it.</p>}
    </div>
    <div className="workspace-card"><h2 className="font-bold">Scouting points ({leads.length})</h2><div className="mt-2 grid gap-2 md:grid-cols-2">{leads.map(lead => <button key={lead.id} type="button" className="rounded-lg border p-3 text-left hover:bg-orange-50" onClick={() => setSelected(lead)}><strong>{lead.scouting_code || lead.company_name}</strong><span className="block text-sm text-slate-600">{lead.company_name} · PIN {lead.pin_code || "Not recorded"}</span></button>)}</div>{!leads.length && <p className="mt-2 text-sm text-slate-500">No scouting points are available in your current scope.</p>}</div>
    {selected && <aside className="fixed right-4 top-24 z-[1000] max-h-[70vh] w-80 overflow-auto rounded-2xl bg-white p-4 shadow-xl"><button className="float-right" onClick={() => setSelected(null)}>Close</button><h2 className="font-bold">{selected.scouting_code || selected.company_name}</h2><p className="text-sm">{selected.company_name}</p><p className="text-sm">{selected.owner_name || ""} · {selected.phone_no || ""}</p><p className="text-sm">PIN: {selected.pin_code || "Not recorded"}</p><p className="text-sm">Interest: {selected.consultations?.[0]?.interest_level || "Not recorded"}</p>{selected.store_visits?.[0] && <p className="text-sm text-orange-700">Store visit: {new Date(selected.store_visits[0].scheduled_at).toLocaleString("en-IN")} · {selected.store_visits[0].store.name}</p>}{selected.follow_up?.active && <p className="text-sm text-blue-700">Follow-up: {selected.follow_up.due_date}</p>}<div className="mt-3 grid grid-cols-2 gap-2">{selected.photo_urls?.map(url => <img key={url} src={url} alt="Scouting site" className="rounded-lg object-cover" />)}</div></aside>}
  </div>;
}
