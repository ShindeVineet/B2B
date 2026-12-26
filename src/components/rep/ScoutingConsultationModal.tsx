"use client";
import { StoreVisitFields } from "@/components/consultations/StoreVisitFields";
import { useState } from "react";
import { DialogOverlay } from "@/components/shared/DialogOverlay";
import { SCOUTING_OPTIONS } from "@/lib/scouting/options";
type Props = {
  repeat?: boolean;
  needsPhoto?: boolean;
  lead: {
    id: string;
    scouting_code?: string | null;
    lead_code?: string | null;
    company_name: string;
    phone_no?: string | null;
  };
  onClose: () => void;
  onSuccess?: () => void;
};
export function ScoutingConsultationModal({
  lead,
  onClose,
  onSuccess,
  repeat = false,
  needsPhoto = false,
}: Props) {
  const [visit, setVisit] = useState<Record<string, string>>({}),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [uploaded, setUploaded] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");

    setBusy(true);
    try {
      const form = new FormData(event.currentTarget);
      const photo = form.get("site_photo");
      form.delete("site_photo");
      if (photo instanceof File && photo.size && !uploaded) {
        const data = new FormData();
        data.set("lead_id", lead.id);
        data.set("file", photo);
        const result = await fetch("/api/photos", {
          method: "POST",
          body: data,
        });
        if (!result.ok)
          throw Error(
            (await result.json()).error || "Unable to save site photo",
          );
        setUploaded(true);
      }
      const body = {
        ...Object.fromEntries(form),
        ...visit,
        samples_required: form.get("samples_required") === "Yes",
        partner_involved: form.get("partner_involved") === "Yes",
      };
      const response = await fetch(
        "/api/scouting-leads/" + lead.id + "/consultation",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      if (!response.ok)
        throw Error(
          (await response.json()).error || "Unable to save consultation",
        );
      if (visit.visit_scheduled === "true")
        window.dispatchEvent(new Event("store-visits-updated"));
      onSuccess?.();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save consultation");
    } finally {
      setBusy(false);
    }
  }
  return (
    <DialogOverlay
      role="dialog"
      aria-modal="true"
      aria-label="Scouting consultation form"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
    >
      <form
        onSubmit={submit}
        className="max-h-[92dvh] w-full max-w-3xl space-y-4 overflow-y-auto rounded-2xl bg-white p-5"
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-xl font-bold">
              {repeat ? "Log re-consultation" : "Log consultation"}
            </h2>
            <p className="text-sm text-slate-500">
              {lead.scouting_code || lead.lead_code} · {lead.company_name}
            </p>
          </div>
          <button type="button" disabled={busy} onClick={onClose}>
            Close
          </button>
        </div>
        {uploaded ? (
          <p>Site photo attached</p>
        ) : (
          <label className="block text-sm font-semibold">
            Site photo{" "}
            {needsPhoto ? "(required)" : "(optional if already attached)"}
            <input
              name="site_photo"
              type="file"
              required={needsPhoto}
              accept="image/png,image/jpeg,image/webp"
              className="block mt-2 w-full"
            />
          </label>
        )}
        <ScoutingFields visit={visit} setVisit={setVisit} />
        {error && (
          <p className="rounded bg-red-50 p-3 text-sm text-red-700">{error}</p>
        )}
        <button
          disabled={busy}
          className="w-full rounded-lg bg-orange-600 p-3 font-semibold text-white"
        >
          {busy ? "Saving…" : "Save scouting consultation"}
        </button>
      </form>
    </DialogOverlay>
  );
}

export function ScoutingFields({
  visit,
  setVisit,
}: {
  visit: Record<string, string>;
  setVisit: React.Dispatch<React.SetStateAction<Record<string, string>>>;
}) {
  const [samples, setSamples] = useState("");
  const select = (name: string, label: string, values: readonly string[]) => (
    <label className="block text-sm font-semibold">
      {label}
      <select
        required
        name={name}
        className="mt-1 w-full rounded-lg border p-2"
      >
        <option value="">Choose…</option>
        {values.map((value) => (
          <option key={value}>{value}</option>
        ))}
      </select>
    </label>
  );
  return (
    <>
      {" "}
      <div className="grid gap-3 md:grid-cols-2">
        {select("project_type", "Project type", SCOUTING_OPTIONS.projectTypes)}
        {select("project_size", "Project size", SCOUTING_OPTIONS.projectSizes)}
        {select(
          "project_stage",
          "Project stage",
          SCOUTING_OPTIONS.projectStages,
        )}
        {select(
          "requirement_time",
          "Requirement time",
          SCOUTING_OPTIONS.requirementTimes,
        )}
        <label className="block text-sm font-semibold">
          Current residential locality
          <input
            required
            name="current_residential_locality"
            className="mt-1 w-full rounded-lg border p-2"
          />
        </label>
        {select("hotness", "Interest level", ["Hot", "Warm", "Cold"])}
        {select("partner_involved", "Partner involved?", ["Yes", "No"])}
        <label className="block text-sm font-semibold">
          Samples required?
          <select
            required
            name="samples_required"
            value={samples}
            onChange={(e) => setSamples(e.target.value)}
            className="mt-1 w-full rounded-lg border p-2"
          >
            <option value="">Choose…</option>
            <option>Yes</option>
            <option>No</option>
          </select>
        </label>
      </div>
      {samples === "Yes" && (
        <label className="block text-sm font-semibold">
          Sample notes
          <textarea
            required
            name="sample_notes"
            placeholder="Which samples, finishes and quantities?"
            rows={2}
            className="mt-1 w-full rounded-lg border p-2"
          />
        </label>
      )}
      <StoreVisitFields
        values={visit}
        onChange={(key, value) => setVisit((v) => ({ ...v, [key]: value }))}
      />
      <p className="text-xs text-slate-500">
        Optional. You can schedule a visit later from the scouting record.
      </p>
      <label className="block text-sm font-semibold">
        Additional notes (optional)
        <textarea
          name="additional_notes"
          rows={3}
          className="mt-1 w-full rounded-lg border p-2"
        />
      </label>
    </>
  );
}
