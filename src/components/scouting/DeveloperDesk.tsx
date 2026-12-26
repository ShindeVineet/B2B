"use client";

import { useState } from "react";
import { VisitActions, type VisitLead } from "./VisitActions";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowUpRight, MapPinned, Plus, Search } from "lucide-react";
import { flow } from "@/lib/scouting/territories";
import { indiaDate } from "@/lib/scouting/worklist";

type RecordRow = {
  lead: VisitLead;
  id: string;
  code: string | null;
  name: string;
  owner?: string;
  creator?: string;
  interest?: string | null;
  due: string | null;
  appointment: string | null;
};
export function DeveloperDesk({
  board = false,
  role,
  records,
}: {
  board?: boolean;
  role: string;
  records: RecordRow[];
}) {
  const router = useRouter();
  const [filter, setFilter] = useState("records");
  const [query, setQuery] = useState("");
  const today = indiaDate();
  const write = role !== "analyst";
  const due = (r: RecordRow) => !!r.due && r.due <= today && !r.appointment;
  const tabs = [
    ["records", "Scouting records", records.length],
    ["due", "Callbacks due", records.filter(due).length],
  ] as const;
  const term = query.trim().toLowerCase();
  const results = records.filter(
    (r) =>
      (filter !== "due" || due(r)) &&
      [r.code, r.name, r.creator, r.owner]
        .join(" ")
        .toLowerCase()
        .includes(term),
  );
  return (
    <div className="dev-desk">
      <div className="dev-banner">
        <div>
          <span className="dev-overline">BENGALURU / FIELD SCOUTING</span>
          <h1>{board ? "Project board" : "Field records"}</h1>
          <p>
            {records.length}{" "}
            {board ? "manually created scouting records" : "scouting records"}
          </p>
        </div>
        <div className="dev-actions">
          <Link href="/scouting/map">
            <MapPinned size={16} />
            Open map
          </Link>
          {write && (
            <Link className="brand-action" href="/scouting">
              <Plus size={16} />
              New record
            </Link>
          )}
        </div>
      </div>
      <div className="dev-toolbar">
        <div role="group" aria-label="Scouting lists">
          {tabs.map(([value, label, total]) => (
            <button
              key={value}
              aria-pressed={filter === value}
              onClick={() => {
                setFilter(value);
                setQuery("");
              }}
            >
              {label} <b>{total}</b>
            </button>
          ))}
        </div>
        <label>
          <Search size={16} />
          <input
            aria-label="Search scouting"
            placeholder={"Record, creator or owner"}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      <div className="dev-log">
        {results.map((r) => (
          <article key={r.id}>
            <Link href={"/scouting/records/" + r.id}>
              <div>
                <strong>{r.name}</strong>
                <small>{r.code}</small>
              </div>
              <div>
                Created by {r.creator || "Unknown"}
                <small>Owner · {r.owner || "Unassigned"}</small>
              </div>
              <div>
                {r.appointment ? "Store appointment" : flow(r.interest).action}
                <small>
                  {r.appointment
                    ? new Date(r.appointment).toLocaleString("en-IN", {
                        timeZone: "Asia/Kolkata",
                      })
                    : r.due
                      ? "Callback · " + r.due
                      : ""}
                </small>
              </div>
              <ArrowUpRight size={17} />
            </Link>
            <div className="px-4 pb-4 empty:hidden">
              <VisitActions
                compact
                lead={r.lead}
                saved={() => router.refresh()}
              />
            </div>
          </article>
        ))}
        {!results.length && <p>No scouting records match this selection.</p>}
      </div>
    </div>
  );
}
