import { useEffect, useMemo, useState } from "react";
import type {
  OverlayProject,
  ScoutingMapLead,
} from "@/lib/scouting/overlay-types";
import {
  territory,
  areaLabel,
  zones,
  type rankAreas,
} from "@/lib/scouting/territories";

type Roster = {
  manage: boolean;
  people: { id: string; name: string; store_id?: string }[];
  assignments: { code: string; owner_id: string }[];
};

export function TerritoryPanel({
  leads,
  areas,
  selected,
  choose,
  projects,
}: {
  leads: ScoutingMapLead[];
  projects: OverlayProject[];
  areas: ReturnType<typeof rankAreas>;
  selected: string;
  choose: (code: string) => void;
}) {
  const localities = useMemo(() => {
    const byArea = new Map<string, Set<string>>();
    for (const project of projects) {
      const code = territory(project, areas)?.code;
      const name = project.area || project.locality?.name;
      if (!code || !name) continue;
      if (!byArea.has(code)) byArea.set(code, new Set());
      byArea.get(code)!.add(name);
    }
    for (const lead of leads) {
      const code = territory(lead, areas)?.code;
      const name =
        lead.locality_label ||
        lead.market_context?.locality_name ||
        lead.pin_code ||
        lead.company_name;
      if (!code || !name) continue;
      if (!byArea.has(code)) byArea.set(code, new Set());
      byArea.get(code)!.add(name);
    }
    return byArea;
  }, [areas, projects, leads]);
  const [zone, setZone] = useState("");
  const [roster, setRoster] = useState<Roster>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const url = "/api/scouting-map/territories";
  useEffect(() => {
    fetch(url)
      .then(async (r) => {
        if (!r.ok) throw Error();
        setRoster(await r.json());
      })
      .catch(() => setError("Unable to load territory owners."));
  }, []);

  async function assign(code: string, owner_id: string) {
    if (!roster) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, owner_id }),
      });
      if (!res.ok) throw Error((await res.json()).error);
      setRoster({
        ...roster,
        assignments: [
          ...roster.assignments.filter((a) => a.code !== code),
          { code, owner_id },
        ],
      });
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not save territory owner",
      );
    } finally {
      setBusy(false);
    }
  }

  const mine = new Set(
    roster?.manage ? [] : roster?.assignments.map((a) => a.code),
  );
  return (
    <section>
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <b className="text-sm">
          {roster?.manage ? "Assign territories" : "Visit areas"}
        </b>
        <select
          aria-label="Zone"
          value={zone}
          onChange={(e) => setZone(e.target.value)}
        >
          <option value="">All zones</option>
          {zones.map((z) => (
            <option key={z}>{z}</option>
          ))}
        </select>
      </div>
      <details className="px-4 pb-3 text-xs text-slate-500">
        <summary className="cursor-pointer font-semibold">
          How priority works
        </summary>
        <p className="pt-2">
          35% demand, 25% showroom proximity, 20% lead volume and 20% project
          activity. Hot weighs four, Warm two and pending one. Bookings leave
          the demand count. Each indicator has diminishing returns. Scores use
          all located leads in this view, including approximate PINs.
        </p>
        <p className="pt-2">
          Assigning a territory sets the field owner. Assign specific leads in
          the worklist below.
        </p>
      </details>
      {error && (
        <p className="px-4 text-red-700" role="alert">
          {error}
        </p>
      )}
      {[...areas]
        .sort(
          (a, b) =>
            Number(b.code === selected) - Number(a.code === selected) ||
            Number(mine.has(b.code)) - Number(mine.has(a.code)),
        )
        .map((area) => {
          const i = areas.indexOf(area);
          if (zone && area.zone !== zone && area.code !== selected) return null;
          const owner = roster?.assignments.find(
            (a) => a.code === area.code,
          )?.owner_id;
          const names = [...(localities.get(area.code) ?? [])];
          return (
            <div
              key={area.code}
              className="sc-rank"
              data-selected={selected === area.code}
            >
              <button
                className="sc-rank-main"
                onClick={() => choose(area.code === selected ? "" : area.code)}
              >
                <span
                  className="sc-index"
                  style={{ borderLeft: "4px solid " + area.color }}
                >
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span>
                  <b>{areaLabel(area.code)}</b>
                  <small>
                    {area.zone}
                    {names.length ? " · " + names[0] : ""}
                  </small>
                </span>
                <span className="sc-score">{area.score.toFixed(1)}</span>
              </button>
              <div className="sc-track">
                <div style={{ width: area.score + "%" }} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span>
                  {area.count} leads · {area.hot} hot ·{" "}
                  {area.projects
                    ? area.projects + " sites"
                    : area.visits + " visits"}
                </span>
                {roster?.manage ? (
                  <select
                    disabled={busy}
                    aria-label={areaLabel(area.code) + " owner"}
                    value={owner ?? ""}
                    onChange={(e) => assign(area.code, e.target.value)}
                  >
                    <option disabled value="">
                      Assign owner
                    </option>
                    {roster.people
                      .filter(
                        (p) =>
                          !area.code.includes(":") ||
                          p.store_id === area.code.split(":")[0],
                      )
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ·{" "}
                          {
                            roster.assignments.filter(
                              (a) => a.owner_id === p.id,
                            ).length
                          }{" "}
                          areas
                        </option>
                      ))}
                  </select>
                ) : (
                  owner && <strong className="text-teal-700">Your area</strong>
                )}
              </div>
            </div>
          );
        })}
    </section>
  );
}
