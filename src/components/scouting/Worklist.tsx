import {VisitActions} from "./VisitActions";
import { useEffect, useState } from "react";
import { ArrowUpRight, Search } from "lucide-react";
import type { ScoutingMapLead } from "@/lib/scouting/overlay-types";
import {
  areaLabel,
  flow,
  openLead,
  territory,
  type cells,
} from "@/lib/scouting/territories";
import { indiaDate, queueMatch } from "@/lib/scouting/worklist";

export const queues = [
  ["ALL", "All leads"],
  ["RESUME", "Resume"],
  ["NEEDS_CONSULT", "First consultation"],
  ["INVITE", "Invite to store"],
  ["BOOKED", "Booked visits"],
  ["VISITED", "Visited showroom"],
  ["UNLOCATED", "Needs location"],
  ["UNASSIGNED", "Unassigned"],
  ["High", "Hot"],
  ["Medium", "Warm"],
  ["Low", "Cold"],
  ["DECLINED", "Not interested"],
  ["ESTIMATE", "Estimated positions"],
  ["VERIFIED", "Site pins"],
];

type Person = { id: string; name: string; store_id: string };
export function Worklist({
  leads,
  manage,
  open,
  refresh,
  grid,
  group,
  change,
  clear,
  scope,
}: {
  leads: ScoutingMapLead[];
  manage: boolean;
  open: (l: ScoutingMapLead) => void;
  refresh: () => void;
  grid: typeof cells;
  group: string;
  change: (s: string) => void;
  clear: () => void;
  scope: string;
}) {
  const [people, setPeople] = useState<Person[]>([]);
  const [query, setQuery] = useState("");
  const [checked, setChecked] = useState<string[]>([]);
  const [owner, setOwner] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (manage)
      fetch("/api/scouting-map/territories")
        .then(async (r) => {
          if (!r.ok) throw Error();
          setPeople((await r.json()).people);
        })
        .catch(() => setMessage("Could not load eligible owners"));
  }, [manage]);
  const today = indiaDate();
  const rows = leads
    .filter((l) =>
      [
        l.scouting_code,
        l.company_name,
        l.owner_name,
        l.phone_no,
        l.calling_associate?.name,
        l.store?.name,
        l.pin_code,
        l.location_hint,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(queueMatch(b, "RESUME", today)) -
          Number(queueMatch(a, "RESUME", today)) ||
        Number(queueMatch(b, "INVITE", today)) -
          Number(queueMatch(a, "INVITE", today)) ||
        (a.follow_up?.due_date ?? "z").localeCompare(
          b.follow_up?.due_date ?? "z",
        ),
    );
  const selected = rows.filter((l) => checked.includes(l.id));
  const showroom = selected[0]?.assigned_store_id;
  const eligible = people.filter((p) => showroom && p.store_id === showroom);
  async function assign() {
    setBusy(true);
    try {
      const res = await fetch("/api/scouting-leads/assign", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selected.map((l) => l.id), owner }),
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.error);
      setMessage(data.count + " leads reassigned");
      setChecked([]);
      setOwner("");
      refresh();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not assign leads");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section id="scouting-points" className="sc-panel scroll-mt-24">
      <div className="sc-line">
        <div>
          <h2>
            Lead worklist <span>{rows.length}</span>
          </h2>
          <small>
            {scope} · Resume includes active callbacks due today or overdue in
            India.
          </small>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="sc-find">
            <Search size={15} />
            <input
              aria-label="Find leads"
              value={query}
              placeholder="Lead, owner, store, phone…"
              onChange={(e) => {
                setQuery(e.target.value);
                setChecked([]);
              }}
            />
          </div>
          <select
            aria-label="Lead queue"
            value={group}
            onChange={(e) => change(e.target.value)}
          >
            {queues.map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
          <button
            className="sc-soft"
            onClick={() => {
              setQuery("");
              setChecked([]);
              clear();
            }}
          >
            Reset
          </button>
        </div>
      </div>
      {manage && selected.length > 0 && (
        <div className="sc-assign">
          <b>
            {selected.length} selected · {selected[0].store?.name}
          </b>
          <button
            onClick={() =>
              setChecked(
                rows
                  .filter((l) => l.assigned_store_id === showroom)
                  .slice(0, 100)
                  .map((l) => l.id),
              )
            }
          >
            Select matching store (up to 100)
          </button>
          <select
            aria-label="Assign selected leads"
            value={owner}
            onChange={(e) => setOwner(e.target.value)}
          >
            <option value="">Choose owner</option>
            {eligible.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button
            className="sc-action"
            disabled={!eligible.some((p) => p.id === owner) || busy}
            onClick={assign}
          >
            Assign {selected.length}
          </button>
          <button onClick={() => setChecked([])}>Clear</button>
          <small>
            Active callbacks owned by the previous assignee move with these
            leads.
          </small>
        </div>
      )}
      {message && (
        <p role="status" className="p-3 text-sm">
          {message}
        </p>
      )}
      {!rows.length ? (
        <div className="p-8 text-center text-sm text-slate-600">
          No matching leads. Reset filters to see the full showroom list.
        </div>
      ) : (
        <div className="max-h-[490px] overflow-auto">
          <table className="w-full text-left">
            <thead className="sticky top-0">
              <tr>
                {manage && <th>Pick</th>}
                <th>Lead</th>
                <th>Location</th>
                <th>Owner</th>
                <th>Next action</th>
                <th>Due / Visit</th><th>Field actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((l) => {
                const plan = flow(l.consultations?.[0]?.interest_level);
                const visit = l.store_visits?.[0];
                return (
                  <tr key={l.id}>
                    {manage && (
                      <td>
                        <input
                          type="checkbox"
                          aria-label={"Select " + l.scouting_code}
                          checked={checked.includes(l.id)}
                          disabled={
                            busy ||
                            !l.assigned_store_id ||
                            (!!selected.length &&
                              showroom !== l.assigned_store_id) ||
                            (selected.length >= 100 && !checked.includes(l.id))
                          }
                          onChange={(e) => {
                            setMessage("");
                            setChecked(
                              e.target.checked
                                ? [...checked, l.id]
                                : checked.filter((id) => id !== l.id),
                            );
                          }}
                        />
                      </td>
                    )}
                    <td>
                      <button onClick={() => open(l)}>
                        <b>
                          {l.company_name}{" "}
                          <ArrowUpRight size={13} className="inline" />
                        </b>
                        <small>
                          {l.scouting_code || l.lead_code} · {l.owner_name}
                        </small>
                      </button>
                    </td>
                    <td>
                      {areaLabel(
                        territory(l, grid)?.code ??
                          (l.lat == null ? "Needs location" : "Outside grid"),
                      )}
                      <small>
                        {l.pin_code} {l.approximate_location ? "· Approx." : ""}
                      </small>
                    </td>
                    <td>
                      {l.calling_associate?.name || "Unassigned"}
                      <small>
                        {l.store?.name}
                        {l.completed_visits ? " · Visited" : ""}
                      </small>
                    </td>
                    <td>
                      <span data-level={plan.level}>
                        {visit
                          ? "Confirm store visit"
                          : !openLead(l)
                            ? "No outreach"
                            : queueMatch(l, "RESUME", today)
                              ? "Resume callback"
                              : l.completed_visits
                                ? "Review visit outcome"
                                : plan.action}
                      </span>
                    </td>
                    <td
                      className={
                        queueMatch(l, "RESUME", today)
                          ? "text-orange-700 font-semibold"
                          : ""
                      }
                    >
                      {visit
                        ? new Date(visit.scheduled_at).toLocaleString("en-IN", {
                            timeZone: "Asia/Kolkata",
                            dateStyle: "medium",
                            timeStyle: "short",
                          })
                        : l.follow_up?.active
                          ? l.follow_up.due_date.slice(0, 10)
                          : "—"}
                    </td>
                  <td className="min-w-48"><VisitActions compact lead={l} saved={refresh}/></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
