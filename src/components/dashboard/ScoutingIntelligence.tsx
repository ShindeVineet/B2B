"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Compass, ExternalLink, MapPin, RefreshCw, Upload } from "lucide-react";
import {
  parseMarketImportText,
  type ScoutingMapLead,
  type ScoutingOverlaysPayload,
} from "@/lib/scouting/overlay-types";

const ScoutingMapClient = dynamic(() => import("@/components/scouting/ScoutingMapClient"), {
  ssr: false,
  loading: () => <div className="workspace-card h-[460px]">Loading scouting intelligence map…</div>,
});

export function ScoutingIntelligence({ role }: { role: string }) {
  const [leads, setLeads] = useState<ScoutingMapLead[]>([]);
  const [overlays, setOverlays] = useState<ScoutingOverlaysPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activePin, setActivePin] = useState("");

  const [showImport, setShowImport] = useState(false);
  const [importText, setImportText] = useState("");
  const [importBusy, setImportBusy] = useState(false);
  const [importStatus, setImportStatus] = useState("");

  const canImport = role === "b2b_head" || role === "super_admin";

  const fetchAll = useCallback(async () => {
    const [mapRes, overlayRes] = await Promise.all([
      fetch("/api/scouting-map"),
      fetch("/api/scouting-map/overlays"),
    ]);
    const mapData = await mapRes.json();
    if (!mapRes.ok) throw new Error(mapData.error || "Failed to load scouting leads");
    const overlayData = await overlayRes.json();
    if (!overlayRes.ok) throw new Error(overlayData.error || "Failed to load map overlays");
    return {
      leads: (mapData.leads || []) as ScoutingMapLead[],
      overlays: overlayData as ScoutingOverlaysPayload,
    };
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const next = await fetchAll();
      setLeads(next.leads);
      setOverlays(next.overlays);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load scouting intelligence");
    } finally {
      setLoading(false);
    }
  }, [fetchAll]);

  useEffect(() => {
    let active = true;
    fetchAll()
      .then((next) => {
        if (!active) return;
        setLeads(next.leads);
        setOverlays(next.overlays);
        setError("");
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Unable to load scouting intelligence");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchAll]);

  const metrics = useMemo(() => {
    let consulted = 0;
    let hot = 0;
    let warm = 0;
    let cold = 0;
    let located = 0;
    let insideCatchment = 0;
    let nearMetro = 0;

    for (const lead of leads) {
      const c = lead.consultations?.[0];
      if (c) {
        consulted++;
        if (c.interest_level === "High") hot++;
        else if (c.interest_level === "Medium") warm++;
        else if (c.interest_level === "Low" || c.interest_level === "Not Interested") cold++;
      }
      if (lead.location_source !== "assigned_store" && lead.location_source !== "unlocated" && lead.lat != null) {
        located++;
      }
      if (lead.catchment?.inside) insideCatchment++;
      if (lead.metro && lead.metro.distanceKm <= 1.5) nearMetro++;
    }

    const projects = overlays?.projects || [];
    const unscoutedProjects = projects.filter((p) => p.scouted_count === 0).length;

    return {
      total: leads.length,
      consulted,
      hot,
      warm,
      cold,
      located,
      unlocated: leads.length - located,
      insideCatchment,
      nearMetro,
      trackedProjects: projects.length,
      unscoutedProjects,
    };
  }, [leads, overlays?.projects]);

  const pinSummary = useMemo(() => {
    const groups = new Map<
      string,
      {
        pin: string;
        total: number;
        consulted: number;
        hot: number;
        warm: number;
        cold: number;
        visits: number;
        nearestStore: string | null;
        nearestMetro: string | null;
      }
    >();

    for (const lead of leads) {
      const pin = lead.pin_code || "No PIN";
      const current = groups.get(pin) || {
        pin,
        total: 0,
        consulted: 0,
        hot: 0,
        warm: 0,
        cold: 0,
        visits: 0,
        nearestStore: null,
        nearestMetro: null,
      };
      current.total++;
      const c = lead.consultations?.[0];
      if (c) {
        current.consulted++;
        if (c.interest_level === "High") current.hot++;
        else if (c.interest_level === "Medium") current.warm++;
        else if (c.interest_level === "Low" || c.interest_level === "Not Interested") current.cold++;
      }
      if (lead.store_visits?.length) current.visits++;
      if (!current.nearestStore && lead.catchment?.storeName) current.nearestStore = lead.catchment.storeName;
      if (!current.nearestMetro && lead.metro?.name) current.nearestMetro = `${lead.metro.name} (${lead.metro.distanceKm} km)`;
      groups.set(pin, current);
    }

    return [...groups.values()].sort((a, b) => b.total - a.total || a.pin.localeCompare(b.pin));
  }, [leads]);

  const submitMarketImport = async (event: React.FormEvent) => {
    event.preventDefault();
    setImportBusy(true);
    setImportStatus("");
    setError("");
    try {
      const payload = parseMarketImportText(importText);
      const res = await fetch("/api/scouting-map/market-import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Import failed");
      setImportStatus(`Imported ${data.localitiesUpserted} localities and ${data.projectsUpserted} projects.`);
      setImportText("");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to import market data");
    } finally {
      setImportBusy(false);
    }
  };

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <Compass size={19} className="text-[#ff4500]" /> Scouting Territory &amp; Flatmap Intelligence
          </h2>
          <p className="text-xs text-slate-600">
            Live CRM scouted leads, BGR/SJR showroom catchments, Namma Metro corridors, and Flatmap companion links.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
          <a
            href="https://flatmap.cloud/"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            Open Flatmap.cloud <ExternalLink size={13} />
          </a>
          {canImport && (
            <button
              type="button"
              onClick={() => setShowImport((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#ff4500] bg-orange-50 px-3 py-2 text-xs font-semibold text-[#c2410c]"
            >
              <Upload size={14} /> {showImport ? "Hide market import" : "Import projects / localities"}
            </button>
          )}
        </div>
      </div>

      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {importStatus && <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{importStatus}</p>}

      {showImport && canImport && (
        <form onSubmit={submitMarketImport} className="workspace-card space-y-3 border border-orange-200 bg-orange-50/40">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-slate-900">Import Target Projects or Localities (CSV / GeoJSON)</h3>
              <p className="text-xs text-slate-600">
                CSV headers for projects: <code>name,builder_name,stage,lat,lng,pin_code,locality_name,price_sqft_min,price_sqft_max</code>
              </p>
            </div>
            <label className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold">
              Choose file
              <input
                type="file"
                accept=".csv,.json,.geojson"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) setImportText(await file.text());
                }}
              />
            </label>
          </div>
          <textarea
            rows={5}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            placeholder="Paste CSV or GeoJSON FeatureCollection here…"
            className="w-full rounded-xl border border-slate-300 bg-white p-3 font-mono text-xs"
          />
          <button
            type="submit"
            disabled={importBusy || !importText.trim()}
            className="rounded-lg bg-[#ff4500] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            {importBusy ? "Importing…" : "Import into Neon overlays"}
          </button>
        </form>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          ["Scouted leads", `${metrics.total}`, `${metrics.consulted} consulted`],
          ["Hot / Warm / Cold", `${metrics.hot} / ${metrics.warm} / ${metrics.cold}`, "Latest scouting interest"],
          ["Inside store catchment", `${metrics.insideCatchment}`, `${overlays?.stores?.length || 0} active store radii`],
          ["Near Namma Metro", `${metrics.nearMetro}`, "Within 1.5 km of station"],
          [
            "Tracked projects",
            `${metrics.trackedProjects}`,
            metrics.trackedProjects ? `${metrics.unscoutedProjects} unscouted targets` : `${metrics.unlocated} leads need location`,
          ],
        ].map(([label, value, sub]) => (
          <section key={label} className="workspace-card !p-3 border-t-2 border-t-[#ff4500]">
            <p className="text-xs text-slate-500">{label}</p>
            <p className="mt-1 text-xl font-bold text-[#ff4500]">{value}</p>
            <p className="mt-0.5 text-[11px] text-slate-500">{sub}</p>
          </section>
        ))}
      </div>

      <ScoutingMapClient
        leads={leads}
        overlays={overlays}
        activePin={activePin}
        onSelectPin={setActivePin}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="workspace-card space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 font-bold">
              <MapPin size={16} className="text-[#ff4500]" /> PIN-Code Coverage ({pinSummary.length})
            </h3>
            {activePin && (
              <button
                type="button"
                onClick={() => setActivePin("")}
                className="text-xs font-semibold text-[#ff4500] hover:underline"
              >
                Clear PIN filter ({activePin})
              </button>
            )}
          </div>
          <div className="max-h-80 overflow-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2">PIN</th>
                  <th className="px-3 py-2">Leads</th>
                  <th className="px-3 py-2">H / W / C</th>
                  <th className="px-3 py-2">Store / Metro</th>
                  <th className="px-3 py-2">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pinSummary.map((row) => (
                  <tr key={row.pin} className={activePin === row.pin ? "bg-orange-50" : "hover:bg-slate-50"}>
                    <td className="px-3 py-2 font-semibold">{row.pin}</td>
                    <td className="px-3 py-2">{row.total} ({row.consulted} consult)</td>
                    <td className="px-3 py-2">{row.hot} / {row.warm} / {row.cold}</td>
                    <td className="px-3 py-2 text-slate-600">
                      {row.nearestStore || "—"}
                      {row.nearestMetro ? ` · ${row.nearestMetro}` : ""}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex gap-2">
                        {row.pin !== "No PIN" && (
                          <button
                            type="button"
                            onClick={() => setActivePin(activePin === row.pin ? "" : row.pin)}
                            className="font-semibold text-[#ff4500] hover:underline"
                          >
                            {activePin === row.pin ? "Show all" : "Filter"}
                          </button>
                        )}
                        <a
                          href={`https://flatmap.cloud/${row.pin !== "No PIN" ? `?pin=${encodeURIComponent(row.pin)}` : ""}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-slate-600 hover:underline"
                        >
                          Flatmap ↗
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
                {!pinSummary.length && (
                  <tr>
                    <td colSpan={5} className="px-3 py-4 text-center text-slate-500">
                      No scouted leads in current scope yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="workspace-card space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold">Tracked Target Projects ({overlays?.projects?.length || 0})</h3>
            <Link href="/scouting" className="text-xs font-semibold text-[#ff4500] hover:underline">
              + Add scouted lead
            </Link>
          </div>
          {overlays?.projects?.length ? (
            <div className="max-h-80 divide-y overflow-auto rounded-xl border border-slate-200">
              {overlays.projects.map((proj) => (
                <div key={proj.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs">
                  <div>
                    <strong className="text-sm text-slate-900">{proj.name}</strong>
                    <p className="text-slate-600">
                      {proj.builder_name || "Builder"} · {proj.stage} · PIN {proj.pin_code || "—"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 font-semibold ${
                        proj.scouted_count > 0 ? "bg-emerald-100 text-emerald-800" : "bg-violet-100 text-violet-800"
                      }`}
                    >
                      {proj.scouted_count > 0 ? `${proj.scouted_count} scouted` : "Unscouted"}
                    </span>
                    <Link
                      href={`/scouting?project_name=${encodeURIComponent(proj.name)}&google_map_link=${encodeURIComponent(`${proj.lat},${proj.lng}`)}&pincode=${encodeURIComponent(proj.pin_code || "")}&market_project_id=${encodeURIComponent(proj.id)}`}
                      className="rounded-lg bg-[#ff4500] px-2.5 py-1 font-semibold text-white"
                    >
                      Scout
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-slate-300 p-4 text-xs text-slate-600">
              Currently running in CRM-only mode (showing your live <code>SLD</code> leads, BGR/SJR showroom catchments, and Namma Metro corridors).{" "}
              {canImport
                ? "Use “Import projects / localities” above whenever you want to track specific builder projects."
                : "B2B Head can import target builder projects here."}
            </p>
          )}
        </section>
      </div>
    </section>
  );
}
