"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/workspace/PageHeader";
import type {
  ScoutingMapLead,
  ScoutingOverlaysPayload,
} from "@/lib/scouting/overlay-types";

const Map = dynamic(() => import("./ScoutingMapClient"), {
  ssr: false,
  loading: () => <div className="workspace-card h-[70vh]">Loading scouting map…</div>,
});

export function ScoutingMap() {
  const [leads, setLeads] = useState<ScoutingMapLead[]>([]);
  const [overlays, setOverlays] = useState<ScoutingOverlaysPayload | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([
      fetch("/api/scouting-map").then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw Error(d.error);
        return d.leads || [];
      }),
      fetch("/api/scouting-map/overlays").then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw Error(d.error);
        return d as ScoutingOverlaysPayload;
      }),
    ])
      .then(([loadedLeads, loadedOverlays]) => {
        setLeads(loadedLeads);
        setOverlays(loadedOverlays);
      })
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);

  return (
    <main className="workspace-page space-y-4">
      <PageHeader
        title="Scouting map"
        description="PIN-wise scouting points, showroom catchments, Namma Metro corridors, and Flatmap companion links."
      />
      {error && <p className="text-red-700">{error}</p>}
      <Map leads={leads} overlays={overlays} />
    </main>
  );
}
