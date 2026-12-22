"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/workspace/PageHeader";
const Map = dynamic(() => import("./ScoutingMapClient"), { ssr: false, loading: () => <div className="workspace-card h-[70vh]">Loading scouting map…</div> });
export function ScoutingMap() { const [leads, setLeads] = useState<any[]>([]); const [error, setError] = useState(""); useEffect(() => { fetch("/api/scouting-map").then(async r => { const d = await r.json(); if (!r.ok) throw Error(d.error); setLeads(d.leads || []); }).catch(e => setError(e.message)); }, []); return <main className="workspace-page space-y-4"><PageHeader title="Scouting map" description="PIN-wise scouting points, site evidence and follow-up status." />{error && <p className="text-red-700">{error}</p>}<Map leads={leads} /></main>; }
