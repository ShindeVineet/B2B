"use client";
import Image from "next/image";
import { useState } from "react";
import { ReadableDetails } from "@/components/shared/ReadableDetails";

type Row = Record<string, unknown>;
function object(value: unknown): Row {
  if (typeof value === "string") {
    try {
      return JSON.parse(value) || {};
    } catch {
      return { value };
    }
  }
  return value && typeof value === "object" ? (value as Row) : {};
}
function list(value: unknown): Row[] {
  return Array.isArray(value) ? value : [];
}
function fields(row: Row, hidden: string[]) {
  return Object.fromEntries(
    Object.entries(row).filter(
      ([k, v]) =>
        !hidden.includes(k) &&
        !k.endsWith("_id") &&
        v != null &&
        v !== "" &&
        k !== "id",
    ),
  );
}
type Entry = {
  date: string;
  title: string;
  person: string;
  data: Row;
  note?: string;
  original?: Row;
};
function changes(log: Row) {
  const before = object(log.old_value),
    after = object(log.new_value),
    answers = object(before.responses);
  const prev: Row = {
    interest: before.interest,
    stage: answers.project_stage,
    notes: before.notes,
    source: answers.research_url,
  };
  const diff: Row = {};
  for (const key of Object.keys(prev)) {
    if ((prev[key] ?? "") !== (after[key] ?? ""))
      diff[key] = [prev[key] || "Empty", after[key] || "Cleared"].join(" → ");
  }
  return diff;
}
export function ConsultationTrail({
  lead,
  view,
}: {
  lead: Row;
  view?: "journey" | "edits" | "info";
}) {
  const [localAudit, setAudit] = useState(false);
  const audit = view ? view === "edits" : localAudit;
  const attachedCalls = new Set<string>();
  const details: Entry[] = [],
    edits: Entry[] = [];
  const consultations = list(lead.consultations);
  for (const [index, c] of consultations.entries()) {
    const answers = object(c.responses),
      original = object(answers.original_consultation);
    const number = consultations.length - index;
    details.push({
      date: String(c.visit_date),
      title: number === 1 ? "First consultation" : "Consultation " + number,
      person: String(object(c.rep).name || c.ground_staff_name || ""),
      data: {
        ...fields(c, [
          "responses",
          "rep",
          "visit_date",
          "created_at",
          "updated_at",
          "notes",
          "site_photos",
          "interaction_channel",
          "direct_store_meeting",
          "ground_staff_name",
          "company_name",
          "lead_type",
        ]),
        ...fields(answers, [
          "kind",
          "revisits",
          "original_consultation",
          "follow_up_calls",
          "additional_notes",
          "hotness",
          "scouting_id",
        ]),
      },
      note: String(c.notes || answers.additional_notes || ""),
      original,
    });
    for (const e of [
      ...list(answers.revisits),
      ...list(answers.follow_up_calls),
    ]) {
      if (e.call_id) attachedCalls.add(String(e.call_id));
      details.push({
        date: String(e.visited_at || e.called_at),
        title: e.visited_at ? "Field revisit" : "Follow-up call",
        person: String(e.staff_name || e.caller || ""),
        data: fields(e, [
          "staff_name",
          "caller",
          "visited_at",
          "called_at",
          "channel",
          "notes",
        ]),
        note: String(e.notes || ""),
      });
    }
  }
  for (const call of list(lead.call_logs)) {
    if (!attachedCalls.has(String(call.id)))
      details.push({
        date: String(call.created_at),
        title: "Phone call",
        person: String(object(call.actor).name || ""),
        data: fields(call, ["created_at", "actor", "notes"]),
        note: String(call.notes || ""),
      });
  }
  if (lead.created_at) {
    const creation = list(lead.activity_logs).find(
      (e) => e.action === "SCOUTING_LEAD_CREATED",
    );
    details.push({
      date: String(lead.created_at),
      title: "Lead created",
      person: String(object(creation?.actor).name || ""),
      data: { showroom: object(lead.store).name },
    });
  }
  for (const visit of list(lead.store_visits))
    details.push({
      date: String(visit.scheduled_at),
      title: "Store visit",
      person: String(object(visit.store).name || ""),
      data: { status: visit.status },
    });
  for (const log of list(lead.activity_logs)) {
    const value = object(log.new_value);
    if (log.action === "REVISIT_SCHEDULED")
      details.push({
        date: String(log.created_at),
        title: "Revisit scheduled",
        person: String(object(log.actor).name || ""),
        data: { visit_date: value.date, notes: value.notes },
      });
    if (log.action !== "SCOUTING_CONSULTATION_EDITED") continue;
    const n = consultations.findIndex((c) => c.id === value.consultation_id);
    edits.push({
      date: String(log.created_at),
      title:
        n < 0
          ? "Consultation edited"
          : "Consultation " + (consultations.length - n) + " edited",
      person: String(object(log.actor).name || ""),
      data: changes(log),
    });
  }
  const events = (audit ? edits : details).sort(
    (a, b) => Date.parse(b.date) - Date.parse(a.date),
  );
  return (
    <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      {!view && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Consultation trail</h2>
          <div className="flex rounded-xl bg-slate-100 p-1">
            {["Details", "Modifications"].map((label, i) => (
              <button
                key={label}
                type="button"
                aria-pressed={audit === !!i}
                onClick={() => setAudit(!!i)}
                className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 aria-pressed:bg-white aria-pressed:text-orange-800 aria-pressed:shadow-sm"
              >
                {label} · {i ? edits.length : details.length}
              </button>
            ))}
          </div>
        </div>
      )}
      {(!view || view === "info") && !audit && list(lead.photos).length > 0 && (
        <div className="mb-5 flex items-center gap-2 overflow-x-auto">
          <span className="shrink-0 text-xs font-semibold text-slate-600">
            Site photos
          </span>
          {list(lead.photos).map((photo, i) => {
            const url = "/api/photos/" + photo.id;
            return (
              <a
                className="shrink-0"
                key={url}
                href={url}
                target="_blank"
                rel="noreferrer"
              >
                <Image
                  unoptimized
                  src={url}
                  width={72}
                  height={54}
                  alt={"Site photo " + (i + 1)}
                  className="h-14 w-20 rounded-lg object-cover"
                />
              </a>
            );
          })}
        </div>
      )}
      {view === "info" ? (
        <>
          <h3 className="mb-3 font-semibold">Contact and site</h3>
          <ReadableDetails
            value={fields(lead, [
              "photos",
              "photo_urls",
              "consultations",
              "call_logs",
              "activity_logs",
              "original_data",
              "partners",
              "store_visits",
              "trip_leads",
              "follow_up",
              "is_scouted",
              "lead_code",
              "scouting_code",
              "company_name",
            ])}
          />
          <h3 className="mb-3 mt-6 font-semibold">Original lead</h3>
          <ReadableDetails value={object(lead.original_data)} />
          {["partners", "trip_leads", "activity_logs"].map((key) => (
            <details key={key} className="mt-4 border-t pt-3">
              <summary className="cursor-pointer text-sm font-semibold capitalize">
                {key.replaceAll("_", " ")} · {list(lead[key]).length}
              </summary>
              {list(lead[key]).map((e, i) => (
                <div key={i} className="border-b py-3">
                  <ReadableDetails value={e} />
                </div>
              ))}
            </details>
          ))}
        </>
      ) : (
        <>
          {!events.length && (
            <p className="text-sm text-slate-500">
              {audit
                ? "No consultation edits recorded."
                : "No visits or consultations yet."}
            </p>
          )}
          <ol className="ml-2 border-l border-orange-200">
            {events.map((e, i) => (
              <li
                key={e.date + i + String(audit)}
                className="relative pb-6 pl-5 last:pb-0"
              >
                <span className="absolute -left-1.5 top-1.5 h-3 w-3 rounded-full bg-[#ff4500] ring-4 ring-orange-50" />
                <div className="mb-3 flex flex-wrap justify-between gap-1">
                  <h3 className="text-sm font-semibold">
                    {e.title}
                    {e.person && " · " + e.person}
                  </h3>
                  <time className="text-xs text-slate-500">
                    {new Date(e.date).toLocaleString("en-IN", {
                      timeZone: "Asia/Kolkata",
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}{" "}
                    IST
                  </time>
                </div>
                <div className="space-y-3 rounded-xl bg-slate-50 p-4">
                  {Object.keys(e.data).length ? (
                    <EventData data={e.data} audit={audit} />
                  ) : audit ? (
                    <p className="text-sm">Saved without field changes</p>
                  ) : null}
                  {e.note && (
                    <p className="whitespace-pre-wrap break-words text-sm">
                      {e.note}
                    </p>
                  )}
                  {e.original && Object.keys(e.original).length > 0 && (
                    <details>
                      <summary className="cursor-pointer text-xs font-semibold">
                        Original consultation outcome
                      </summary>
                      <ReadableDetails value={e.original} />
                    </details>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

const primary = new Set([
  "interest_level",
  "outcome",
  "project_stage",
  "requirement_time",
  "samples_required",
  "sample_notes",
  "next_follow_up_date",
  "status",
  "showroom",
  "visit_date",
  "notes",
]);
function EventData({ data, audit }: { data: Row; audit: boolean }) {
  const entries = Object.entries(data);
  const main = entries.filter(([k]) => primary.has(k));
  const extra = entries.filter(([k]) => !primary.has(k));
  if (audit || !main.length) return <ReadableDetails value={data} />;
  return (
    <>
      <ReadableDetails value={Object.fromEntries(main)} />
      {!!extra.length && (
        <details>
          <summary className="cursor-pointer text-xs font-semibold text-slate-600">
            More details
          </summary>
          <ReadableDetails value={Object.fromEntries(extra)} />
        </details>
      )}
    </>
  );
}
