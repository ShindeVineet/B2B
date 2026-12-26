"use client";
import { useEffect, useState, useRef } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { X, ArrowUpRight } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import type { ScoutingMapLead } from "@/lib/scouting/overlay-types";
import { ConsultationTrail } from "./ConsultationTrail";
import { LeadActions } from "./LeadActions";
import { LeadPhones } from "@/components/leads/LeadCall";
import { firstContact } from "@/lib/scouting/journey";

type History = Omit<ScoutingMapLead, "store_visits"> & {
  photos: { id: string }[];
  call_logs: { outcome: string; created_at: string }[];
  store_visits: {
    status: string;
    scheduled_at: string;
    store: { name: string };
  }[];
  is_scouted: boolean;
};
export function JourneyDrawer({
  pin,
  close,
  refresh,
}: {
  pin: ScoutingMapLead;
  close: () => void;
  refresh: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const old = document.activeElement;
    const scroll = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.focus();
    return () => {
      document.body.style.overflow = scroll;
      if (old instanceof HTMLElement) old.focus();
    };
  }, []);
  return createPortal(
    <div
      className="fixed inset-0 z-[1800] flex justify-end bg-slate-950/25"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      onKeyDown={(e) => {
        if (
          e.key === "Tab" &&
          !document.querySelector("[data-dialog-overlay]")
        ) {
          const items = e.currentTarget.querySelectorAll<HTMLElement>(
            "a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary",
          );
          const focusable = Array.from(items).filter(
            (el) => el.getClientRects().length,
          );
          const first = focusable[0],
            last = focusable.at(-1);
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault();
            last?.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first?.focus();
          }
        }
        if (
          e.key === "Escape" &&
          !document.querySelector("[data-dialog-overlay]")
        )
          close();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Scouting lead journey"
        className="h-dvh w-full max-w-xl overflow-y-auto overscroll-contain bg-slate-50 shadow-2xl"
        ref={(node) => {
          if (node && !node.dataset.ready) {
            node.dataset.ready = "true";
            if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
              node.animate(
                [
                  { transform: "translateX(100%)" },
                  { transform: "translateX(0)" },
                ],
                { duration: 220, easing: "ease-out" },
              );
          }
        }}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-white px-5 py-3">
          <Link
            href={"/scouting/records/" + pin.id}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600"
          >
            Open full record <ArrowUpRight size={15} />
          </Link>
          <button
            aria-label="Close lead"
            ref={ref}
            onClick={close}
            className="rounded-lg border p-2"
          >
            <X size={17} />
          </button>
        </div>
        <div className="p-4">
          <LeadJourney id={pin.id} pin={pin} refresh={refresh} />
        </div>
      </aside>
    </div>,
    document.body,
  );
}
const sections = {
  journey: "Journey",
  info: "Lead details",
  edits: "Modifications",
  actions: "Actions",
};
export function LeadJourney({
  id,
  pin,
  refresh,
  initial = false,
}: {
  id: string;
  pin?: ScoutingMapLead;
  refresh?: () => void;
  initial?: boolean;
}) {
  const { user } = useAuth();
  const [tab, setTab] = useState<keyof typeof sections>(
    initial ? "actions" : "journey",
  );
  const [record, setRecord] = useState<History>();
  const [error, setError] = useState("");
  const [version, reload] = useState(0);
  const [autoOpen, setAutoOpen] = useState(initial);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/leads/" + id + "/history", {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (r) => {
        const { lead, error } = await r.json();
        if (!r.ok || !lead?.is_scouted)
          throw Error(error || "Scouting record unavailable");
        if (!controller.signal.aborted) {
          setRecord(lead);
          setError("");
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [id, version]);
  if (error)
    return (
      <p role="alert">
        {error}{" "}
        <button className="underline" onClick={() => reload((n) => n + 1)}>
          Retry
        </button>
      </p>
    );
  if (!record || !user) return <p className="p-5 text-sm">Loading journey…</p>;
  const contact = firstContact(record);
  const due = record.follow_up;
  const lead = {
    ...pin,
    ...record,
    store_visits: record.store_visits.filter((v) => v.status === "scheduled"),
    photo_urls: record.photos.map((p) => "/api/photos/" + p.id),
  };
  return (
    <div className="space-y-4 text-slate-900">
      {!pin && (
        <Link href="/scouting/dashboard" className="text-sm text-orange-800">
          ← Project board
        </Link>
      )}
      <header className="space-y-2 px-1 pt-2">
        <p className="text-xs font-semibold text-slate-500">
          {lead.scouting_code || lead.lead_code} ·{" "}
          {lead.calling_associate?.name || "Unassigned"}
        </p>
        <h1 className="break-words text-xl font-semibold">
          {lead.company_name}
        </h1>
        <p className="text-sm">
          {lead.owner_name}{" "}
          {lead.phone_no && (
            <a
              className="ml-2 font-medium text-orange-800"
              href={"tel:" + lead.phone_no.replace(/[^+0-9]/g, "")}
            >
              {lead.phone_no}
            </a>
          )}
        </p>
        <p className="text-xs text-slate-600">
          First contact ·{" "}
          {contact
            ? new Date(contact).toLocaleString("en-IN", {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: "Asia/Kolkata",
              }) + " IST"
            : "Not recorded"}
        </p>
        {due?.active && (
          <p className="text-sm font-medium text-orange-800">
            Next follow-up · {due.due_date.slice(0, 10)} {due.due_time}
          </p>
        )}
      </header>
      <nav aria-label="Lead sections" className="flex flex-wrap gap-1 border-b">
        {(Object.keys(sections) as (keyof typeof sections)[]).map((key) => (
          <button
            type="button"
            key={key}
            onClick={() => {
              setAutoOpen(false);
              setTab(key);
            }}
            aria-pressed={tab === key}
            className="border-b-2 border-transparent px-2 py-3 text-xs font-semibold text-slate-500 aria-pressed:border-[#ff4500] aria-pressed:text-slate-950"
          >
            {sections[key]}
          </button>
        ))}
      </nav>
      {tab === "actions" ? (
        <div className="rounded-xl border bg-white p-4">
          <LeadActions
            key={version}
            lead={lead}
            role={user.role}
            initial={autoOpen && !version}
            saved={() => {
              if (initial)
                window.history.replaceState(null, "", window.location.pathname);
              reload((n) => n + 1);
              setTab("journey");
              refresh?.();
            }}
          />
        </div>
      ) : (
        <>
          <ConsultationTrail lead={{ ...pin, ...record }} view={tab} />
          {tab === "info" && <LeadPhones leadId={id} />}
        </>
      )}
    </div>
  );
}
