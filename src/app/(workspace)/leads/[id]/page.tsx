"use client";
import { ScheduleVisitButton } from "@/components/leads/ScheduleVisitButton";
import { ConsultationModal } from "@/components/rep/ConsultationModal";
import { OriginalLead } from "@/components/leads/OriginalLead";
import { AlternateLeadDetails } from "@/components/leads/AlternateLeadDetails";
import { LeadNavigate } from "@/components/leads/LeadNavigate";
import { LeadCall, LeadPhones } from "@/components/leads/LeadCall";
import Link from "next/link";
import { CallHistory } from "@/components/cold/CallHistory";
import { use, useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { CorrectPin } from "@/components/leads/CorrectPin";
import {
  ConsultationCard,
  type ConsultationRow,
} from "@/components/consultations/ConsultationCard";
import { LEAD_SOURCES, type LeadSource } from "@/lib/leads/intake";
type Lead = {
  id: string;
  lead_code?: string;
  scouting_code?: string | null;
  is_scouted?: boolean;
  pin_code?: string | null;
  market_project?: { id: string; name: string; builder_name?: string | null; stage: string } | null;
  market_context?: {
    locality_name?: string | null;
    avg_price_sqft?: number | null;
    price_tier?: string | null;
    nearest_metro_station?: string | null;
    metro_distance_km?: number | null;
    matched_project_name?: string | null;
  } | null;
  company_name: string;
  lead_source: LeadSource;
  lat: number | null;
  lng: number | null;
  address: string | null;
  geocode_source: string | null;
  geocode_status?: string | null;
  location_verified: boolean;
  activity_logs: {
    id: string;
    action: string;
    old_value: string | null;
    new_value: string | null;
    created_at: string;
    actor: { name: string } | null;
  }[];
};
export default function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ context?: string; open?: string }>;
}) {
  const { id } = use(params),
    { context, open } = use(searchParams),
    { user } = useAuth();
  const [consulting, setConsulting] = useState(open === "consultation");
  const [source, setSource] = useState<LeadSource | "">(""), [sourceBusy, setSourceBusy] = useState(false);
  const [lead, setLead] = useState<Lead | null>(null),
    [rows, setRows] = useState<ConsultationRow[]>([]),
    [error, setError] = useState("");
  useEffect(() => {
    Promise.all([
      fetch(`/api/leads/${id}/history`).then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw Error(d.error);
        setLead(d.lead);
        setSource(d.lead.lead_source || "");
      }),
      fetch("/api/consultations?lead_id=" + id).then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw Error(d.error);
        setRows(d.consultations);
      }),
    ]).catch((e) => setError(String(e)));
  }, [id]);
  return (
    <main className="min-w-0 max-w-full overflow-x-hidden p-6 space-y-4">
      <p role="alert">{error}</p>
      {lead && (
        <>
          <ScheduleVisitButton leadId={lead.id} />
          <OriginalLead leadId={id} />
          <AlternateLeadDetails leadId={id} />
          <h1 className="text-2xl font-bold">
            {lead.is_scouted ? (lead.scouting_code || lead.lead_code) : lead.lead_code} {lead.company_name}
          </h1>
          <p>{lead.address}</p>
          {lead.is_scouted && (
            <section className="rounded-xl border border-slate-200 bg-slate-50 p-3 max-w-xl text-sm space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>Scouting Market &amp; Transit Context</strong>
                <a
                  href={`https://flatmap.cloud/${lead.lat != null && lead.lng != null ? `?lat=${lead.lat.toFixed(5)}&lng=${lead.lng.toFixed(5)}${lead.pin_code ? `&pin=${encodeURIComponent(lead.pin_code)}` : ""}` : lead.pin_code ? `?pin=${encodeURIComponent(lead.pin_code)}` : ""}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-semibold text-[#ff4500] hover:underline"
                >
                  Open in Flatmap ↗
                </a>
              </div>
              {lead.market_project && (
                <p className="text-xs text-emerald-800">
                  Tracked Project: {lead.market_project.name} ({lead.market_project.stage})
                </p>
              )}
              {lead.market_context?.locality_name && (
                <p className="text-xs text-slate-700">
                  Locality: {lead.market_context.locality_name}
                  {lead.market_context.price_tier ? ` · ${lead.market_context.price_tier}` : ""}
                </p>
              )}
              {lead.market_context?.nearest_metro_station && (
                <p className="text-xs text-purple-800">
                  Nearest Metro: {lead.market_context.nearest_metro_station} ({lead.market_context.metro_distance_km} km)
                </p>
              )}
            </section>
          )}
          {user?.role === "b2b_head" && <section className="rounded-xl border border-orange-200 bg-orange-50 p-3 max-w-xl space-y-2">
            <label className="block text-sm font-semibold">Lead source
              <select className="block w-full border rounded-lg p-2 mt-1 bg-white" value={source} onChange={e => setSource(e.target.value as LeadSource)}>
                <option value="">Choose source</option>
                {LEAD_SOURCES.map(option => <option key={option} value={option}>{option}</option>)}
              </select>
            </label>
            <button disabled={!source || source === lead.lead_source || sourceBusy} className="rounded-lg bg-orange-600 px-3 py-2 text-sm text-white disabled:opacity-50" onClick={async () => {
              setSourceBusy(true);
              try {
                const response = await fetch(`/api/leads/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lead_source: source }) });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || "Unable to update source");
                setLead(data.lead); setSource(data.lead.lead_source); 
              } catch (error) { setError(error instanceof Error ? error.message : "Unable to update source"); }
              finally { setSourceBusy(false); }
            }}>{sourceBusy ? "Saving…" : "Save source"}</button>
          </section>}
          {user?.role !== "analyst" && <button className="bg-orange-600 text-white rounded px-3 py-2" onClick={() => setConsulting(true)}>Add consultation</button>}
          <ConsultationModal lead={lead} context={context === "calling" ? "calling" : undefined} isOpen={consulting} onClose={() => setConsulting(false)} onSuccess={() => location.reload()} />
          <LeadCall leadId={id} />
          <LeadNavigate lead={lead} />
          <LeadPhones leadId={id} />
          {rows[0]?.outcome === "On-boarding Done" && (
            <Link
              className="inline-block bg-blue-700 text-white rounded px-4 py-2"
              href={`/partners?lead_id=${id}`}
            >
              Start Onboarding
            </Link>
          )}
          <p>
            Location:{" "}
            {lead.location_verified
              ? "Verified"
              : lead.geocode_source === "pincode_dataset"
                ? "Approximate PIN location"
                : "Unverified"}
          </p>
          {["b2b_head", "regional_manager", "store_associate"].includes(user?.role || "") && (
            <CorrectPin lead={lead} onSaved={() => location.reload()} />
          )}
          <h2 className="text-xl">Consultations</h2>
          <div className="grid md:grid-cols-2 gap-3">
            {rows.map((row) => (
              <ConsultationCard key={row.id} row={row} navigation={false} />
            ))}
          </div>
          <h2 className="text-xl">Manager call history</h2>
          <CallHistory leadId={id} />
          <h2 className="text-xl">Full activity history</h2>
          {lead.activity_logs.map((a) => (
            <article key={a.id} className="border p-3 break-words">
              <p>
                {lead.lead_code} · {a.action} • {a.actor?.name || "System"} •{" "}
                {new Date(a.created_at).toLocaleString()}
              </p>
              <p>
                {a.old_value} → {a.new_value}
              </p>
            </article>
          ))}
        </>
      )}
    </main>
  );
}
