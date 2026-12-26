"use client";
import { flow } from "@/lib/scouting/territories";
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

  const [inventory,setInventory]=useState(false);
  const canImport = role === "b2b_head" || role === "super_admin";

  const loadData = useCallback(async (signal?: AbortSignal) => {
    async function read<T>(url: string, apply: (data: T) => void) {
      const response = await fetch(url, { signal, cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw Error(data.error || "Unable to load " + url);
      if (!signal?.aborted) apply(data);
    }
    const results = await Promise.allSettled([
      read<{ leads: ScoutingMapLead[] }>("/api/scouting-map", data => setLeads(data.leads)),
      read<ScoutingOverlaysPayload>(inventory?"/api/scouting-map/overlays":"/api/scouting-map/overlays?layers=stores,metro,localities", setOverlays),
    ]);
    if (signal?.aborted) return;
    setError(results.flatMap(r => r.status === "rejected" ? [String(r.reason)] : []).join(" · "));
    setLoading(false);
  }, [inventory]);

  useEffect(() => {
    const controller = new AbortController();
    // Avoid duplicate requests during the development mount/unmount cycle.
    queueMicrotask(() => {
      if (!controller.signal.aborted) void loadData(controller.signal);
    });
    return () => controller.abort();
  }, [loadData]);

  const refresh = () => {
    setLoading(true);
    setError("");
    void loadData();
  };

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
        if (flow(c.interest_level).level === "High") hot++;
        else if (flow(c.interest_level).level === "Medium") warm++;
        else if (flow(c.interest_level).level === "Low") cold++;
      }
      if (lead.location_source !== "assigned_store" && lead.location_source !== "unlocated" && lead.lat != null) {
        located++;
      }
      if (lead.catchment?.inside) insideCatchment++;
      if (lead.metro && lead.metro.distanceKm <= 1.5) nearMetro++;
    }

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

    };
  }, [leads]);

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
        if (flow(c.interest_level).level === "High") current.hot++;
        else if (flow(c.interest_level).level === "Medium") current.warm++;
        else if (flow(c.interest_level).level === "Low") current.cold++;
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
      setImportStatus(`Imported ${data.localitiesUpserted} localities and ${data.projectsUpserted} projects. ${data.skipped||0} existing inventory projects skipped.`);
      setImportText("");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to import market data");
    } finally {
      setImportBusy(false);
    }
  };

  return (
    <section className="sc-page">
      <div className="sc-hero">
        <div>
          <div className="sc-kicker"><Compass size={16}/> FLORZY &nbsp; / &nbsp; FIELD SALES</div>
          <h1>Bengaluru scouting</h1>
          <p>{loading ? "Refreshing showroom and lead data…" : "Plan territory visits, resume conversations and book showroom appointments."}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={refresh}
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
            Flatmap <ExternalLink size={13} />
          </a>
          <Link prefetch={false} href="/scouting/dashboard">Project board ↗</Link>
          {canImport && (
            <button
              type="button"
              onClick={() => setShowImport((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#ff4500] bg-orange-50 px-3 py-2 text-xs font-semibold text-[#c2410c]"
            >
              <Upload size={14} /> {showImport ? "Hide market import" : "Import market data"}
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

      <ScoutingMapClient
        loadInventory={setInventory}
        role={role}
        refresh={refresh}
        leads={leads}
        overlays={overlays}
        activePin={activePin}
        onSelectPin={setActivePin}
      />

      <details className="sc-panel p-4 space-y-4">
      <summary className="cursor-pointer font-bold">Citywide report · PIN coverage and metro access</summary>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          ["Scouted leads", `${metrics.total}`, `${metrics.consulted} consulted`],
          ["Hot / Warm / Cold", `${metrics.hot} / ${metrics.warm} / ${metrics.cold}`, "Latest scouting interest"],
          ["Inside store catchment", `${metrics.insideCatchment}`, `${overlays?.stores?.length || 0} active store radii`],
          ["Near Namma Metro", `${metrics.nearMetro}`, "Within 1.5 km of station"],
          ["Needs location",String(metrics.unlocated),"Confirm the field pin"],
        ].map(([label, value, sub]) => (
          <section key={label} className="workspace-card !p-3 border-t-2 border-t-[#ff4500]">
            <p className="text-xs text-slate-500">{label}</p>
            <p className="mt-1 text-xl font-bold text-[#ff4500]">{value}</p>
            <p className="mt-0.5 text-[11px] text-slate-500">{sub}</p>
          </section>
        ))}
      </div>

      <div className="grid gap-4">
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

      </div>
      </details>
    </section>
  );
}
