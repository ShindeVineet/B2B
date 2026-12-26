"use client";
import { ScoutingFields } from "@/components/rep/ScoutingConsultationModal";
import Link from "next/link";
import { Suspense, useEffect, useState, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/workspace/PageHeader";
import { useAuth } from "@/context/AuthContext";

type Lead = {
  id: string;
  lead_code: string;
  scouting_code?: string | null;
  company_name: string;
};

function ScoutingIntakeContent() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const prefillProject = searchParams.get("project_name") || "";
  const prefillMapLink = searchParams.get("google_map_link") || "";
  const prefillPin = searchParams.get("pincode") || "";
  const prefillMarketProjectId = searchParams.get("market_project_id") || "";

  const [error, setError] = useState("");
  const locationInput = useRef<HTMLInputElement>(null);
  const [locating, setLocating] = useState(false);
  function captureLocation() {
    if (!navigator.geolocation)
      return setError("Location unavailable. Enter a map link or coordinates.");
    setLocating(true);
    setError("");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        if (locationInput.current)
          locationInput.current.value =
            coords.latitude + "," + coords.longitude;
      },
      () => {
        setLocating(false);
        setError(
          "Could not get your location. Allow location access or enter coordinates.",
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  }
  const [storeId, setStoreId] = useState(searchParams.get("store_id") || "");
  const [stores, setStores] = useState<{ id: string; name: string }[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [visit, setVisit] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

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
    if (locating) return;
    const element = event.currentTarget;
    const form = new FormData(element);
    if (
      searchParams.get("approximate") === "1" &&
      form.get("google_map_link") === prefillMapLink &&
      !form.has("confirmed_site")
    ) {
      setError(
        "Confirm the project pin or use your current location before saving.",
      );
      return;
    }
    if (saving) return;
    setSaving(true);
    try {
      for (const [key, value] of Object.entries(visit)) form.set(key, value);
      const response = await fetch("/api/scouting-leads", {
        method: "POST",
        body: form,
      });
      const data = await response.json();
      if (!response.ok)
        throw Error(data.error || "Could not save scouting record");
      window.location.assign(data.next);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Unable to save. Please try again.",
      );
      setSaving(false);
    }
  };

  return (
    <main className="workspace-page space-y-5">
      <PageHeader
        title="Add a field scouted lead"
        description="Save the contact, site photo and first consultation together."
      />
      <Link
        href="/scouting/map"
        className="inline-flex rounded-lg border px-3 py-2 text-sm font-semibold text-teal-800"
      >
        View scouting map and assigned subzones →
      </Link>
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
        {searchParams.get("approximate") === "1" && (
          <label className="rounded-xl bg-amber-50 p-3 md:col-span-2">
            <input type="checkbox" name="confirmed_site" /> I verified this
            approximate project pin on site. Otherwise update the location
            below.
          </label>
        )}
        {prefillMarketProjectId && (
          <input
            type="hidden"
            name="market_project_id"
            value={prefillMarketProjectId}
          />
        )}
        <label>
          Phone number
          <input
            required
            name="phone_no"
            className="mt-1 w-full rounded-xl border p-3"
          />
        </label>
        <label>
          Decision maker name
          <input
            required
            name="decision_maker_name"
            className="mt-1 w-full rounded-xl border p-3"
          />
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
            ref={locationInput}
            name="google_map_link"
            defaultValue={prefillMapLink}
            className="mt-1 w-full rounded-xl border p-3"
          />
          <button
            type="button"
            disabled={locating}
            className="mt-2 text-sm font-semibold text-teal-700"
            onClick={captureLocation}
          >
            {locating ? "Locating…" : "Use current location while on site"}
          </button>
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
            <select
              required
              name="store_id"
              value={storeId}
              onChange={(e) => setStoreId(e.target.value)}
              className="mt-1 w-full rounded-xl border p-3"
            >
              <option value="">Choose…</option>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <section className="md:col-span-2 space-y-4 border-t pt-5">
          <h2 className="font-semibold">First consultation</h2>
          <ScoutingFields visit={visit} setVisit={setVisit} />
        </section>
        {error && <p className="text-red-700 md:col-span-2">{error}</p>}

        <button
          disabled={saving || locating}
          className="rounded-xl bg-[#ff4500] px-5 py-3 font-semibold text-white md:col-span-2"
        >
          {saving ? "Saving…" : "Save lead and consultation"}
        </button>
      </form>
      <section className="workspace-card">
        <h2 className="font-bold">Scouted leads</h2>
        <div className="mt-3 divide-y">
          {leads.map((lead) => (
            <div
              key={lead.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <span>
                {lead.scouting_code || lead.lead_code} · {lead.company_name}
              </span>
              <div className="flex gap-2">
                <Link
                  className="rounded border px-3 py-2"
                  href={`/scouting/records/${lead.id}`}
                >
                  Open lead
                </Link>
                <Link
                  className="rounded bg-orange-600 px-3 py-2 text-white"
                  href={`/scouting/records/${lead.id}?open=consultation`}
                >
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
    <Suspense
      fallback={<div className="workspace-page">Loading scouting intake…</div>}
    >
      <ScoutingIntakeContent />
    </Suspense>
  );
}
