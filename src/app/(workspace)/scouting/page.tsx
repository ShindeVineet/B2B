"use client";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/workspace/PageHeader";
import { useAuth } from "@/context/AuthContext";

type Lead = { id: string; lead_code: string; scouting_code?: string | null; company_name: string };

function ScoutingIntakeContent() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const prefillProject = searchParams.get("project_name") || "";
  const prefillMapLink = searchParams.get("google_map_link") || "";
  const prefillPin = searchParams.get("pincode") || "";
  const prefillMarketProjectId = searchParams.get("market_project_id") || "";

  const [stores, setStores] = useState<{ id: string; name: string }[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const load = () =>
    fetch("/api/scouting-leads?list=true")
      .then((r) => r.json())
      .then((d) => setLeads(d.leads || []));

  useEffect(() => {
    fetch("/api/scouting-leads")
      .then((r) => r.json())
      .then((d) => setStores(d.stores || []));
    void load();
  }, []);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const photo = form.get("site_photo");
    if (!(photo instanceof File) || !photo.size) {
      setError("Site photo is required");
      return;
    }
    const body = Object.fromEntries([...form.entries()].filter(([key]) => key !== "site_photo"));
    const r = await fetch("/api/scouting-leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const d = await r.json();
    if (!r.ok) {
      setError(d.error);
      return;
    }
    const upload = new FormData();
    upload.set("lead_id", d.lead.id);
    upload.set("file", photo);
    const photoResponse = await fetch("/api/photos", { method: "POST", body: upload });
    const photoData = await photoResponse.json();
    if (!photoResponse.ok) {
      setError(photoData.error || "Unable to upload site photo");
      return;
    }
    setMessage(`Lead ${d.lead.scouting_code || d.lead.lead_code} created. Add the consultation below.`);
    event.currentTarget.reset();
    void load();
  };

  return (
    <main className="workspace-page space-y-5">
      <PageHeader
        title="Add a field scouted lead"
        description="Create the basic lead first, then use Add consultation to complete the consultation form."
      />
      {prefillProject && (
        <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-900">
          Pre-filled from tracked project: <strong>{prefillProject}</strong>
        </p>
      )}
      <form
        key={`${prefillProject}|${prefillMapLink}|${prefillPin}|${prefillMarketProjectId}`}
        onSubmit={submit}
        className="workspace-card grid gap-4 md:grid-cols-2"
        encType="multipart/form-data"
      >
        {prefillMarketProjectId && (
          <input type="hidden" name="market_project_id" value={prefillMarketProjectId} />
        )}
        <label>
          Phone number
          <input required name="phone_no" className="mt-1 w-full rounded-xl border p-3" />
        </label>
        <label>
          Decision maker name
          <input required name="decision_maker_name" className="mt-1 w-full rounded-xl border p-3" />
        </label>
        <label>
          Project / society name (optional)
          <input
            name="project_name"
            defaultValue={prefillProject}
            className="mt-1 w-full rounded-xl border p-3"
          />
        </label>
        <label>
          Google Maps link / location text
          <input
            required
            name="google_map_link"
            defaultValue={prefillMapLink}
            className="mt-1 w-full rounded-xl border p-3"
          />
        </label>
        <label>
          PIN code (optional)
          <input
            name="pincode"
            defaultValue={prefillPin}
            inputMode="numeric"
            maxLength={6}
            className="mt-1 w-full rounded-xl border p-3"
          />
        </label>
        <label>
          Site photo (required)
          <input
            required
            accept="image/jpeg,image/png,image/webp"
            type="file"
            name="site_photo"
            className="mt-1 w-full rounded-xl border p-3"
          />
        </label>
        {(user?.role === "b2b_head" || user?.role === "super_admin") && (
          <label>
            Showroom
            <select required name="store_id" className="mt-1 w-full rounded-xl border p-3">
              <option value="">Choose…</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {error && <p className="text-red-700 md:col-span-2">{error}</p>}
        {message && <p className="text-green-700 md:col-span-2">{message}</p>}
        <button className="rounded-xl bg-red-600 px-5 py-3 font-semibold text-white md:col-span-2">
          Add scouted lead
        </button>
      </form>
      <section className="workspace-card">
        <h2 className="font-bold">Scouted leads</h2>
        <div className="mt-3 divide-y">
          {leads.map((lead) => (
            <div key={lead.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span>
                {lead.scouting_code || lead.lead_code} · {lead.company_name}
              </span>
              <div className="flex gap-2">
                <Link className="rounded border px-3 py-2" href={`/leads/${lead.id}`}>
                  Open lead
                </Link>
                <Link className="rounded bg-orange-600 px-3 py-2 text-white" href={`/leads/${lead.id}?open=consultation`}>
                  Add consultation
                </Link>
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}

export default function ScoutingPage() {
  return (
    <Suspense fallback={<div className="workspace-page">Loading scouting intake…</div>}>
      <ScoutingIntakeContent />
    </Suspense>
  );
}
