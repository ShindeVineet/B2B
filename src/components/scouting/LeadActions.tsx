import { VisitActions } from "./VisitActions";
import { useEffect, useState } from "react";
import type { ScoutingMapLead } from "@/lib/scouting/overlay-types";
import { LeadCall } from "@/components/leads/LeadCall";
import { CorrectPin } from "@/components/leads/CorrectPin";
import { ScheduleVisitButton } from "@/components/leads/ScheduleVisitButton";
import { flow, openLead } from "@/lib/scouting/territories";
import { SCOUTING_OPTIONS } from "@/lib/scouting/options";

export function LeadActions({
  lead,
  role,
  saved,
  initial = false,
}: {
  lead: ScoutingMapLead;
  role: string;
  saved: () => void;
  initial?: boolean;
}) {
  const [people, setPeople] = useState<
    { id: string; name: string; store_id: string }[]
  >([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const manage = role === "b2b_head" || role === "super_admin";
  const latest = lead.consultations?.[0];
  const interest = flow(latest?.interest_level).level;
  const [level, setLevel] = useState(interest);
  useEffect(() => {
    if (manage)
      fetch("/api/scouting-map/territories")
        .then(async (r) => {
          if (!r.ok) throw Error();
          setPeople((await r.json()).people);
        })
        .catch(() => setError("Unable to load owners"));
  }, [manage]);

  async function save(event: React.FormEvent<HTMLFormElement>, edit: boolean) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      const res = await fetch(
        "/api/scouting-leads/" + lead.id + (edit ? "/consultation" : ""),
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...fields,
            consultation_id: latest?.id,
            confirmed: fields.confirmed === "on",
          }),
        },
      );
      if (!res.ok) throw Error((await res.json()).error);
      saved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 text-sm">
      <VisitActions initial={initial} lead={lead} saved={saved} />
      <div className="flex flex-wrap gap-2">
        {[
          "b2b_head",
          "regional_manager",
          "store_associate",
          "super_admin",
        ].includes(role) && (
          <CorrectPin
            field
            lead={
              lead.approximate_location
                ? { ...lead, lat: null, lng: null }
                : lead
            }
            onSaved={saved}
          />
        )}
        {openLead(lead) && role !== "analyst" && lead.phone_no && (
          <a
            className="sc-action"
            href={"tel:" + lead.phone_no.replace(/[^+0-9]/g, "")}
          >
            Call
          </a>
        )}
        {openLead(lead) && role !== "analyst" && (
          <LeadCall
            leadId={lead.id}
            showHistory
            onSuccess={saved}
            className="sc-soft"
          />
        )}
        {openLead(lead) && (
          <ScheduleVisitButton leadId={lead.id} onSaved={saved} />
        )}
      </div>
      <p>Owner · {lead.calling_associate?.name || "Unassigned"}</p>
      {manage && (
        <form className="flex gap-1" onSubmit={(e) => save(e, false)}>
          <select
            name="calling_associate_id"
            aria-label="New lead owner"
            className="min-w-0 flex-1 rounded border p-2"
            required
            defaultValue=""
          >
            <option value="">Choose owner</option>
            {people
              .filter(
                (p) =>
                  !lead.assigned_store_id ||
                  p.store_id === lead.assigned_store_id,
              )
              .map((p) => (
                <option value={p.id} key={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
          <button
            disabled={busy}
            className="rounded bg-teal-700 px-3 text-white"
          >
            Assign
          </button>
        </form>
      )}
      {role !== "analyst" && latest?.responses?.kind === "scouting" && (
        <details>
          <summary className="cursor-pointer font-semibold">
            Edit consultation
          </summary>
          <form onSubmit={(e) => save(e, true)} className="mt-2 grid gap-2">
            <label>
              Project stage
              <select
                name="stage"
                required
                defaultValue={latest.responses.project_stage ?? ""}
                className="w-full rounded border p-2"
              >
                <option value="">Choose stage</option>
                {SCOUTING_OPTIONS.projectStages.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label>
              Research source
              <input
                type="url"
                name="source"
                placeholder="https://…"
                defaultValue={latest.responses.research_url}
                className="w-full rounded border p-2"
              />
            </label>
            <label>
              Notes
              <textarea
                name="notes"
                maxLength={4000}
                defaultValue={latest.notes ?? ""}
                className="w-full rounded border p-2"
              />
            </label>
            <label>
              Customer interest
              <select
                required
                name="interest"
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                className="w-full rounded border p-2"
              >
                <option value="High">Hot</option>
                <option value="Medium">Warm</option>
                <option value="Low">Cold</option>
              </select>
            </label>
            {interest !== level && (
              <label>
                <input type="checkbox" required name="confirmed" /> Confirmed
                with the customer
              </label>
            )}
            <p className="text-xs">
              Existing follow-up dates will stay unchanged.
            </p>
            <button
              disabled={busy}
              className="rounded bg-teal-700 p-2 text-white"
            >
              Save consultation
            </button>
          </form>
        </details>
      )}
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
