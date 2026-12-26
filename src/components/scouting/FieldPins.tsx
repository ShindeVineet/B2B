import { Ban, Clock3, Flame, Snowflake, Sun } from "lucide-react";
import { renderToStaticMarkup } from "react-dom/server";
import L from "leaflet";
import {
  fieldLocation,
  markerLevel,
  separatePins,
  styles,
} from "@/lib/scouting/field-map";
import type { ScoutingMapLead } from "@/lib/scouting/overlay-types";
import { areaLabel, territory, type cells } from "@/lib/scouting/territories";

const icons = {
  flame: Flame,
  sun: Sun,
  snowflake: Snowflake,
  ban: Ban,
  clock: Clock3,
};
export function Badge({
  interest,
  estimate = false,
}: {
  interest?: string | null;
  estimate?: boolean;
}) {
  const level = markerLevel(interest),
    style = styles[level],
    Icon = icons[style.icon];
  return (
    <span
      className={"sc-pin-badge" + (estimate ? " estimate" : "")}
      style={{ backgroundColor: style.color }}
    >
      <Icon size={17} strokeWidth={2.5} aria-label={level} />
    </span>
  );
}

export function FieldPreview({
  lead,
  grid,
}: {
  lead: ScoutingMapLead;
  grid: typeof cells;
}) {
  const c = lead.consultations?.[0],
    latest = c?.responses?.revisits?.at(-1),
    visit = lead.store_visits?.[0],
    due = lead.follow_up;
  const level = markerLevel(c?.interest_level);
  const area = territory(lead, grid);
  return (
    <div className="sc-field-preview" role="tooltip">
      <div style={{ color: styles[level].color }}>
        <Badge interest={c?.interest_level} />
        {level} · {lead.scouting_code || lead.lead_code}
      </div>
      <h3>{lead.company_name}</h3>
      <p>{[lead.owner_name, lead.phone_no].filter(Boolean).join(" · ")}</p>
      <p>
        {lead.address ||
          (lead.location_hint?.includes("://")
            ? "Private map link · verify on site"
            : lead.location_hint)}{" "}
        {lead.pin_code}
      </p>
      <p>
        {fieldLocation(lead)}
        {area && " · " + areaLabel(area.code)}
      </p>
      {lead.created_at && (
        <p>
          Created{" "}
          {new Date(lead.created_at).toLocaleDateString("en-IN", {
            timeZone: "Asia/Kolkata",
          })}
        </p>
      )}
      <hr />
      <p>
        Assigned to <b>{lead.calling_associate?.name || "Unassigned"}</b> ·{" "}
        {lead.store?.name}
      </p>
      {c ? (
        <>
          <p>
            {latest
              ? "Revisit " +
                new Date(latest.visited_at).toLocaleDateString("en-IN", {
                  timeZone: "Asia/Kolkata",
                })
              : c.visit_date?.slice(0, 10)}{" "}
            · {c.interest_level} {c.outcome}
          </p>
          <p>{latest ? latest.notes : c.notes}</p>
        </>
      ) : (
        <p>Awaiting first consultation</p>
      )}
      {due?.active && (
        <p>
          Follow-up · {due.due_date.slice(0, 10)} {due.due_time}
        </p>
      )}
      {visit && (
        <p>
          {visit.store.name} ·{" "}
          {new Date(visit.scheduled_at).toLocaleString("en-IN", {
            timeZone: "Asia/Kolkata",
          })}
        </p>
      )}
    </div>
  );
}

export function drawFieldPins(
  map: L.Map,
  layer: L.LayerGroup,
  leads: ScoutingMapLead[],
  open: (lead: ScoutingMapLead) => void,
  preview: (lead: ScoutingMapLead | null, left?: boolean) => void,
) {
  const anchors = leads.map((l) => map.latLngToLayerPoint([l.lat!, l.lng!]));
  const positions = separatePins(anchors);
  leads.forEach((lead, i) => {
    const point = L.point(positions[i].x, positions[i].y);
    const position = map.layerPointToLatLng(point);
    if (point.distanceTo(anchors[i]) > 1) {
      L.polyline([[lead.lat!, lead.lng!], position], {
        color: "#344255",
        weight: 1.3,
        opacity: 0.8,
        interactive: false,
      }).addTo(layer);
      L.circleMarker([lead.lat!, lead.lng!], {
        radius: 2,
        interactive: false,
        color: "#344255",
      }).addTo(layer);
    }
    const interest = lead.consultations?.[0]?.interest_level;
    const marker = L.marker(position, {
      icon: L.divIcon({
        className: "sc-field-pin",
        iconSize: [28, 28],
        html: renderToStaticMarkup(
          <Badge interest={interest} estimate={lead.approximate_location} />,
        ),
      }),
      zIndexOffset: 900,
      riseOnHover: true,
    }).addTo(layer);
    const el = marker.getElement()!;
    el.setAttribute(
      "aria-label",
      lead.company_name + " · " + markerLevel(interest),
    );
    const show = () =>
      preview(
        lead,
        map.latLngToContainerPoint(position).x > map.getSize().x / 2,
      );
    const hide = () => preview(null);
    marker
      .on("mouseover", show)
      .on("mouseout", hide)
      .on("click", () => {
        hide();
        open(lead);
      });
    el.onfocus = show;
    el.onblur = hide;
    el.onkeydown = (e) => {
      if (e.key === "Escape") hide();
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        hide();
        open(lead);
      }
    };
  });
}
