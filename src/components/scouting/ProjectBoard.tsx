"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowUpRight,
  MapPinned,
  Navigation,
  Search,
  CheckCircle2,
} from "lucide-react";
import {
  dueNow,
  onHold,
  outcomes,
  type Site,
} from "@/lib/scouting/project-board";
import { indiaDate } from "@/lib/scouting/worklist";
import { flow } from "@/lib/scouting/territories";
import "./project-board.css";

type Props = {
  sites: Site[];
  people: { id: string; name: string }[];
  role: string;
  userId: string;
  initial?: string;
  pin?: string;
  owners: Record<string, string>;
};
type EventRow = {
  id: string;
  actor: { name: string };
  kind: string;
  owner_id: string;
  interest: string;
  notes: string;
  created_at: string;
  follow_up?: string;
};
const total = (n: number) => n.toLocaleString("en-IN");
const coord = (p: Site) => p.lat + "," + p.lng;
const unique = (s: string[]) => [...new Set(s)].sort();
const size = 25;
export function ProjectBoard({
  sites,
  people,
  role,
  userId,
  initial,
  pin,
  owners,
}: Props) {
  const router = useRouter();
  const manager = ["b2b_head", "super_admin"].includes(role);
  const today = indiaDate();
  const [queue, setQueue] = useState(
    initial || pin ? "All projects" : manager ? "Unassigned" : "All projects",
  );
  const [search, setSearch] = useState("");
  const [zone, setZone] = useState("");
  const [area, setArea] = useState("");
  const [outcome, setOutcome] = useState("");
  const [stage, setStage] = useState("");
  const [staff, setStaff] = useState("");
  const [point, setPoint] = useState(pin || "");
  const [focus, setFocus] = useState(initial || "");
  const [page, setPage] = useState(() =>
    Math.max(0, Math.floor(sites.findIndex((p) => p.id === initial) / size)),
  );
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [pending, transition] = useTransition();
  const [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);
  const roster = new Map(people.map((p) => [p.id, p.name]));
  const tabs: [string, (p: Site) => boolean][] = [
    ["All projects", () => true],
    ["Unassigned", (p) => !p.owner && !onHold(p.stage)],
    ["Assigned", (p) => !!p.owner],
    ["My sites", (p) => p.owner === userId],
    ["Consulted", (p) => !!p.interest],
    ["Due today & overdue", (p) => dueNow(p, today)],
    ["On hold", (p) => onHold(p.stage)],
  ];
  const matches = tabs.find((t) => t[0] === queue)![1];
  const term = search.trim().toLowerCase();
  const inScope = (p: Site) =>
    (!point || coord(p) === point) &&
    (!zone || zone === p.zone) &&
    (!area || area === p.code) &&
    (!stage || stage === p.stage) &&
    (!term ||
      [p.name, p.builder, p.locality, p.pin, p.code]
        .join(" ")
        .toLowerCase()
        .includes(term));
  const filtered = sites.filter(
    (p) =>
      matches(p) &&
      (!outcome || outcome === p.interest) &&
      (!staff || staff === p.owner) &&
      inScope(p),
  );
  const index = Math.min(
    page,
    Math.max(0, Math.ceil(filtered.length / size) - 1),
  );
  const visible = filtered.slice(index * size, (index + 1) * size);
  const current = visible.find((p) => p.id === focus) ?? visible[0];
  const selectable = visible.filter((p) => !p.owner && !onHold(p.stage));
  const coverage = useMemo(
    () =>
      unique(sites.map((p) => p.zone))
        .map((name) => {
          const group = sites.filter(
            (p) => p.zone === name && !onHold(p.stage),
          );
          return {
            name,
            n: group.length,
            free: group.filter((p) => !p.owner).length,
          };
        })
        .sort((a, b) => b.free - a.free),
    [sites],
  );
  function reset() {
    setPage(0);
    setFocus("");
    setSelected([]);
    setNotice("");
  }
  function clear() {
    reset();
    setZone("");
    setArea("");
    setStage("");
    setOutcome("");
    setSearch("");
    setPoint("");
    setStaff("");
  }
  async function save(payload: Record<string, unknown>, message: string) {
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch("/api/scouting-projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) throw Error((await response.json()).error);
      setSelected([]);
      setNotice(message);
      setRevision((r) => r + 1);
      if (payload.kind === "assignment") setFocus("");
      else {
        setQueue("All projects");
        setOutcome("");
        setStaff("");
        setFocus(current.id);
        setPage(
          Math.floor(
            sites.filter(inScope).findIndex((p) => p.id === current.id) / size,
          ),
        );
      }
      transition(() => router.refresh());
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Unable to save");
    } finally {
      setBusy(false);
    }
  }
  const disabled = busy || pending;
  const actionIds = selected.length ? selected : current ? [current.id] : [];
  const suggestion = selected.length ? owners[area] : owners[current?.code];
  return (
    <div className="dev-desk pb-desk">
      <div className="dev-banner">
        <div>
          <span className="dev-overline">BENGALURU / PROJECT SCOUTING</span>
          <h1>Field assignments</h1>
          <p>
            {total(sites.length)} projects ·{" "}
            {unique(sites.map((p) => p.locality)).length} localities ·{" "}
            {unique(sites.map((p) => p.code)).length} populated subzones
          </p>
        </div>
        <div className="dev-actions">
          <Link href="/scouting/developers">Field records</Link>
          <Link className="brand-action" href="/scouting/map">
            <MapPinned size={16} />
            Scouting map
          </Link>
        </div>
      </div>
      <nav className="pb-kpis" aria-label="Project queues">
        {tabs.map(([name, test]) => (
          <button
            key={name}
            aria-pressed={queue === name}
            onClick={() => {
              clear();
              setQueue(name);
            }}
          >
            {name}
            <b>{total(sites.filter(test).length)}</b>
          </button>
        ))}
      </nav>
      <div className="pb-zones">
        <strong>Open sites by zone</strong>
        {coverage.map((z) => (
          <button
            key={z.name}
            aria-pressed={zone === z.name}
            onClick={() => {
              clear();
              setQueue("Unassigned");
              setZone(zone === z.name ? "" : z.name);
            }}
          >
            {z.name} <b>{total(z.free)}</b>
            <i
              style={{
                width: (z.free / Math.max(1, coverage[0].free)) * 100 + "%",
              }}
            />
          </button>
        ))}
      </div>
      <div className="pb-filters">
        <label>
          <Search size={16} />
          <input
            placeholder="Project, builder, locality or PIN"
            aria-label="Search projects"
            value={search}
            onChange={(e) => {
              reset();
              setSearch(e.target.value);
            }}
          />
        </label>
        <select
          aria-label="Zone"
          value={zone}
          onChange={(e) => {
            reset();
            setZone(e.target.value);
            setArea("");
          }}
        >
          <option value="">All zones</option>
          {coverage.map((z) => (
            <option key={z.name}>{z.name}</option>
          ))}
        </select>
        <select
          aria-label="Subzone"
          value={area}
          onChange={(e) => {
            reset();
            setArea(e.target.value);
          }}
        >
          <option value="">All subzones</option>
          {unique(
            sites.filter((p) => !zone || p.zone === zone).map((p) => p.code),
          ).map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select
          aria-label="Stage"
          value={stage}
          onChange={(e) => {
            reset();
            setStage(e.target.value);
          }}
        >
          <option value="">All stages</option>
          {unique(sites.map((p) => p.stage)).map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select
          aria-label="Visit outcome"
          value={outcome}
          onChange={(e) => {
            reset();
            setOutcome(e.target.value);
            if (e.target.value) setQueue("Consulted");
          }}
        >
          <option value="">All outcomes</option>
          {outcomes.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
        {manager && (
          <select
            aria-label="Owner"
            value={staff}
            onChange={(e) => {
              reset();
              setStaff(e.target.value);
              if (e.target.value) setQueue("Assigned");
            }}
          >
            <option value="">All owners</option>
            {people.map((p) => (
              <option value={p.id} key={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
        <button
          onClick={() => {
            clear();
            setQueue("All projects");
          }}
        >
          {point ? "Clear shared pin" : "Reset"}
        </button>
      </div>
      {notice && (
        <p className="pb-notice" role="status">
          {notice}
        </p>
      )}
      <div className="pb-columns">
        <section>
          <div className="pb-pager">
            <strong>
              {total(filtered.length)} results {point && "at this pin"}
            </strong>
            <button
              disabled={!index}
              onClick={() => {
                reset();
                setPage(index - 1);
              }}
            >
              ←
            </button>
            {index + 1} / {Math.max(1, Math.ceil(filtered.length / size))}
            <button
              disabled={(index + 1) * size >= filtered.length}
              onClick={() => {
                reset();
                setPage(index + 1);
              }}
            >
              →
            </button>
          </div>
          {manager && !!selectable.length && (
            <label className="pb-all">
              <input
                type="checkbox"
                checked={selected.length === selectable.length}
                onChange={(e) =>
                  setSelected(
                    e.target.checked ? selectable.map((p) => p.id) : [],
                  )
                }
              />{" "}
              Select {selectable.length} unassigned on this page
            </label>
          )}
          {!visible.length && (
            <p className="p-6">
              No matching projects. Try another queue or reset filters.
            </p>
          )}
          {visible.map((p) => (
            <div
              key={p.id}
              className="pb-row"
              data-active={current?.id === p.id}
            >
              {manager && !p.owner && !onHold(p.stage) && (
                <input
                  aria-label={"Select " + p.name}
                  type="checkbox"
                  checked={selected.includes(p.id)}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? [...selected, p.id]
                        : selected.filter((id) => id !== p.id),
                    )
                  }
                />
              )}
              <button
                onClick={() => {
                  setSelected([]);
                  setFocus(p.id);
                  setNotice("");
                  if (window.innerWidth < 980)
                    document
                      .getElementById("project-inspector")
                      ?.scrollIntoView();
                }}
              >
                <span>
                  <strong>{p.name}</strong>
                  <small>{p.builder}</small>
                </span>
                <span>
                  {p.locality}
                  <small>
                    {p.code} · {p.pin}
                  </small>
                </span>
                <span>
                  <b className={p.owner ? "owned" : "free"}>
                    {onHold(p.stage)
                      ? "On hold"
                      : p.owner
                        ? roster.get(p.owner) || "Assigned"
                        : "Unassigned"}
                  </b>
                  <small>
                    {p.interest || p.stage}
                    {p.due && " · " + p.due}
                  </small>
                </span>
              </button>
            </div>
          ))}
        </section>
        <aside id="project-inspector">
          {manager &&
            current &&
            (selected.length > 0 || !onHold(current.stage)) && (
              <form
                key={selected.length ? "bulk" : current.id + current.owner}
                className="pb-assign"
                onSubmit={(e) => {
                  e.preventDefault();
                  const owner = String(
                    new FormData(e.currentTarget).get("owner"),
                  );
                  void save(
                    {
                      kind: "assignment",
                      ids: actionIds,
                      owner,
                      previous: selected.length ? null : current.owner,
                    },
                    actionIds.length + " assigned to " + roster.get(owner),
                  );
                }}
              >
                <strong>
                  {selected.length
                    ? selected.length + " selected"
                    : current.owner
                      ? "Reassign this project"
                      : "Assign this project"}
                </strong>
                {!selected.length && <small>{current.name}</small>}
                {suggestion && (
                  <small>Subzone owner · {roster.get(suggestion)}</small>
                )}
                <div>
                  <select
                    name="owner"
                    aria-label="Assign to"
                    required
                    defaultValue=""
                  >
                    <option value="" disabled>
                      Choose teammate
                    </option>
                    {people.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <button disabled={disabled}>Assign</button>
                </div>
                {!selected.length && current.owner && (
                  <button
                    type="button"
                    className="pb-release"
                    disabled={disabled}
                    onClick={() =>
                      void save(
                        {
                          kind: "assignment",
                          ids: [current.id],
                          owner: null,
                          previous: current.owner,
                        },
                        "Returned to Unassigned",
                      )
                    }
                  >
                    Return to unassigned
                  </button>
                )}
              </form>
            )}
          {selected.length > 0 ? (
            <div className="p-4">
              <button onClick={() => setSelected([])}>Clear selection</button>
              {visible
                .filter((p) => selected.includes(p.id))
                .map((p) => (
                  <p key={p.id}>{p.name}</p>
                ))}
            </div>
          ) : (
            current && (
              <Inspector
                key={current.id + ":" + revision}
                site={current}
                readOnly={role === "analyst"}
                busy={disabled}
                roster={roster}
                submit={(data) =>
                  save(data, "Consultation logged for " + current.name)
                }
              />
            )
          )}
        </aside>
      </div>
    </div>
  );
}

function Inspector({
  site: p,
  readOnly,
  busy,
  roster,
  submit,
}: {
  site: Site;
  readOnly: boolean;
  busy: boolean;
  roster: Map<string, string>;
  submit: (data: Record<string, unknown>) => Promise<void>;
}) {
  const [history, setHistory] = useState<EventRow[]>([]);
  const [error, setError] = useState("");
  const [interest, setInterest] = useState("");
  const [date, setDate] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/scouting-projects?id=" + encodeURIComponent(p.id), {
      signal: controller.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        setHistory((await r.json()).events);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("History unavailable");
      });
    return () => controller.abort();
  }, [p.id]);
  const hold = onHold(p.stage);
  return (
    <article>
      <small>
        {p.code} / {p.stage}
      </small>
      <h2>{p.name}</h2>
      <p>{p.builder}</p>
      <p>
        {p.locality} · {p.pin}
      </p>
      <p>
        {p.owner ? roster.get(p.owner) || "Assigned" : "Unassigned"} ·{" "}
        {p.contacts} linked records {p.due && " · Follow up " + p.due}
      </p>
      {hold ? (
        <p>Verify current project status before scheduling fieldwork.</p>
      ) : (
        <>
          <div className="pb-links">
            <Link
              href={
                "/scouting/map?" +
                new URLSearchParams({ area: p.code, project: p.name })
              }
            >
              View on map <ArrowUpRight size={14} />
            </Link>
            <a
              href={
                "https://www.google.com/maps/dir/?api=1&destination=" + coord(p)
              }
              target="_blank"
              rel="noreferrer"
            >
              <Navigation size={14} />
              Directions
            </a>
          </div>
          <small>
            Approximate pin. Check the site entrance before travelling.
          </small>
          {!readOnly && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit({
                    kind: "consultation",
                    ids: [p.id],
                    interest,
                    notes: new FormData(e.currentTarget).get("notes"),
                    due: date,
                  });
                }}
              >
                <h3>{p.interest?"Log site re-consultation":"Log site consultation"}</h3>
                {!p.owner && (
                  <small>Saving assigns this unassigned project to you.</small>
                )}
                <select
                  aria-label="Consultation outcome"
                  required
                  value={interest}
                  onChange={(e) => {
                    const value = e.target.value;
                    setInterest(value);
                    const days = flow(value).days;
                    setDate(
                      days
                        ? indiaDate(new Date(Date.now() + days * 86400000))
                        : "",
                    );
                  }}
                >
                  <option value="">Interest or visit outcome</option>
                  {outcomes.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
                {flow(interest).level && <small>{flow(interest).action}</small>}
                <textarea
                  name="notes"
                  aria-label="Site notes"
                  placeholder="What happened? Record requirements and next steps."
                  rows={3}
                  required
                  maxLength={2000}
                />
                {interest !== "Not Interested" && (
                  <label>
                    Next follow-up
                    <input
                      type="date"
                      min={indiaDate()}
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    />
                  </label>
                )}
                <button disabled={busy}>
                  <CheckCircle2 size={16} />
                  Save consultation
                </button>
              </form>
              <Link
                className="pb-contact"
                href={
                  "/scouting?" +
                  new URLSearchParams({
                    project_name: p.name,
                    market_project_id: p.id,
                    pincode: p.pin,
                    google_map_link: coord(p),
                    approximate: "1",
                  })
                }
              >
                + Add verified contact & site photo
              </Link>
            </>
          )}
        </>
      )}
      <h3>Field history</h3>
      {error ||
        history.map((e) => (
          <div className="pb-event" key={e.id}>
            <strong>
              {e.interest ||
                (e.owner_id
                  ? "Assigned to " + (roster.get(e.owner_id) || "teammate")
                  : "Returned to unassigned")}
            </strong>
            <small>
              {e.actor.name} ·{" "}
              {new Date(e.created_at).toLocaleString("en-IN", {
                timeZone: "Asia/Kolkata",
              })}
            </small>
            <p>{e.notes}</p>
            {e.follow_up && <small>Follow up {e.follow_up.slice(0, 10)}</small>}
          </div>
        ))}
      {!history.length && !error && <small>No visible activity yet.</small>}
    </article>
  );
}
