import { useState } from "react";
import {
  ArrowUpRight,
  Check,
  MapPinned,
  Plus,
  Route,
  Search,
  X,
} from "lucide-react";
import { Badge } from "./FieldPins";
import { directions } from "@/lib/scouting/worklist";
import type {
  OverlayProject,
  ScoutingMapLead,
} from "@/lib/scouting/overlay-types";
import {
  areaLabel,
  territory,
  type rankAreas,
} from "@/lib/scouting/territories";
import { TerritoryPanel } from "./TerritoryPanel";

export function FieldDesk({
  inspect,
  peek,
  leads,
  showProjects,
  areas,
  projects,
  area,
  choose,
  open,
}: {
  inspect: (l: ScoutingMapLead) => void;
  peek: (l: ScoutingMapLead | null) => void;
  leads: ScoutingMapLead[];
  showProjects: boolean;
  areas: ReturnType<typeof rankAreas>;
  projects: OverlayProject[];
  area: string;
  choose: (code: string) => void;
  open: (p: OverlayProject) => void;
}) {
  const [tab, setTab] = useState("Priority");
  const [query, setQuery] = useState("");
  const [uncovered, setUncovered] = useState(true);
  const [stops, setStops] = useState<string[]>([]);
  const route = stops.flatMap((id) => projects.find((p) => p.id === id) ?? []);
  const targets = projects.filter(
    (p) =>
      (!uncovered || (!p.scouted_count && !p.site_interest)) &&
      (!area || territory(p, areas)?.code === area) &&
      [p.name, p.area, p.locality?.name, p.builder_name, p.pin_code]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const unlocated = leads.filter((l) => l.lat == null || l.lng == null);
  const active = areas.find((a) => a.code === area);
  return (
    <aside className="sc-desk">
      <div className="sc-tabs">
        {(showProjects
          ? ["Priority", "Projects", "Field plan"]
          : ["Priority", "Needs location"]
        ).map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t}
            {t === "Needs location" ? " · " + unlocated.length : ""}
          </button>
        ))}
      </div>
      {tab === "Needs location" && (
        <div className="sc-scroll">
          <p className="p-3 text-xs text-slate-600">
            Choose a record to confirm its pin. Shared links stay private.
          </p>
          {unlocated.map((l) => (
            <button
              className="sc-review-row"
              key={l.id}
              onMouseEnter={() => peek(l)}
              onMouseLeave={() => peek(null)}
              onFocus={() => peek(l)}
              onBlur={() => peek(null)}
              onClick={() => inspect(l)}
            >
              <Badge interest={l.consultations?.[0]?.interest_level} />
              <span>
                {l.company_name}
                <small>
                  {l.calling_associate?.name || "Unassigned"} ·{" "}
                  {l.scouting_code}
                </small>
              </span>
            </button>
          ))}
          {!unlocated.length && (
            <p className="p-3">All records in this view have a position.</p>
          )}
        </div>
      )}
      {active && tab !== "Needs location" && (
        <div className="sc-focus">
          <div className="flex items-center justify-between">
            <b>{areaLabel(active.code)}</b>
            <button aria-label="Clear territory" onClick={() => choose("")}>
              <X size={15} />
            </button>
          </div>
          <div>
            {active.count} leads · {active.projects} sites · {active.visits}{" "}
            booked
          </div>
          <div className="flex gap-2 mt-2">
            {showProjects && (
              <button onClick={() => setTab("Projects")}>Scout sites</button>
            )}
            <a href="#scouting-points">View leads ↓</a>
          </div>
        </div>
      )}
      <div hidden={tab !== "Priority"} className="sc-scroll">
        <TerritoryPanel
          leads={leads}
          areas={areas}
          selected={area}
          choose={choose}
          projects={projects}
        />
      </div>
      {tab === "Projects" && (
        <div className="sc-scroll">
          <div className="sc-find">
            <Search size={15} />
            <input
              aria-label="Search projects"
              placeholder="Locality, builder or project"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <label className="flex gap-2 items-center px-4 pb-2">
            <input
              type="checkbox"
              checked={uncovered}
              onChange={(e) => setUncovered(e.target.checked)}
            />
            Unscouted only · {targets.length}
          </label>
          <p className="px-4 pb-2 text-xs text-slate-500">
            Use + to plan up to four stops in visit order. Verify project pins
            before travelling.
          </p>
          {targets.slice(0, 60).map((p) => {
            const included = stops.includes(p.id);
            return (
              <div key={p.id} className="sc-site">
                <button onClick={() => open(p)}>
                  <b>{p.name}</b>
                  <small>
                    {p.area || p.locality?.name || p.stage} ·{" "}
                    {p.scouted_count
                      ? p.scouted_count + " leads"
                      : p.site_interest ||
                        (p.assigned ? "Assigned" : "Unassigned")}
                  </small>
                </button>
                <button
                  aria-label={
                    (included ? "Remove " : "Add ") + p.name + " stop"
                  }
                  aria-pressed={included}
                  disabled={!included && route.length >= 4}
                  onClick={() =>
                    setStops(
                      included
                        ? stops.filter((id) => id !== p.id)
                        : [...route.map((s) => s.id), p.id],
                    )
                  }
                >
                  {included ? <Check size={16} /> : <Plus size={16} />}
                </button>
              </div>
            );
          })}
          {targets.length > 60 && (
            <a className="block p-4 underline" href="/scouting/dashboard">
              Showing 60 · Browse all projects ↗
            </a>
          )}
          {!targets.length && (
            <p className="p-4 text-sm">
              No sites match. Clear the area or change the project filter.
            </p>
          )}
        </div>
      )}
      {tab === "Field plan" && (
        <div className="sc-scroll p-4 space-y-4 text-sm">
          <h3 className="flex items-center gap-2 font-bold">
            <Route size={17} /> Visit order · {route.length}/4
          </h3>
          {route.map((p, i) => (
            <div key={p.id} className="flex gap-2 items-center justify-between">
              <span>
                {i + 1}. {p.name}
              </span>
              <button
                aria-label={"Remove " + p.name}
                onClick={() => setStops(stops.filter((id) => id !== p.id))}
              >
                <X size={15} />
              </button>
            </div>
          ))}
          {route.length > 0 && (
            <a
              className="sc-action"
              href={directions(route)}
              target="_blank"
              rel="noreferrer"
            >
              Open in Google Maps <ArrowUpRight size={15} />
            </a>
          )}
          <button className="sc-soft" onClick={() => setTab("Projects")}>
            Choose project stops
          </button>
          <p className="text-xs text-slate-500">
            This draft lasts until you change showroom or leave the map. Only
            project coordinates go to Maps when you open directions.
          </p>
          <hr className="border-slate-200" />
          <h3 className="flex gap-2 font-bold">
            <MapPinned size={17} /> From site to showroom
          </h3>
          <ol className="list-decimal pl-4 space-y-3 text-slate-600">
            <li>
              Check the developer and{" "}
              <a
                className="underline"
                target="_blank"
                rel="noreferrer"
                href="https://rera.karnataka.gov.in/"
              >
                Karnataka RERA
              </a>
              . Confirm the tower, handover window and access with site staff.
            </li>
            <li>
              Ask permission to speak with the buyer or contractor. Record the
              room, finish and decision date.
            </li>
            <li>
              Use Scout this project. Confirm GPS on site and attach an approved
              site photo.
            </li>
            <li>
              Offer a showroom slot for interested buyers. Confirm the
              appointment or agree on a callback date.
            </li>
          </ol>
        </div>
      )}
    </aside>
  );
}
