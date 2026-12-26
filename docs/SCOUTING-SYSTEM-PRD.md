# Scouting Sales System PRD

Status: proposed implementation specification  
Owner: B2B Head / Product  
Scope: field-scouted leads, scouting consultations, map operations, store visits, follow-ups and reporting

## 1. Objective

Turn field scouting into a first-class on-field sales workflow. A scout captures a basic prospect once, completes a dedicated scouting consultation, works a pin-code/territory map, schedules store visits, receives assigned follow-up tasks, and is measured separately from callers, direct walk-ins and the ground team.

The B2B Head has an unrestricted read view across every scouting lead, consultation, photo, assignment, visit, reminder, audit event and report. Historical lead and consultation identities must never be duplicated or silently overwritten.

## 2. Product principles

1. One prospect, one lead identity. Duplicate mobile numbers are rejected with the existing lead code and a link to open it.
2. A new scouting lead requires a site photo and first consultation in the same submission. Existing records without consultations remain editable.
3. Evidence is first-class. A site photo is mandatory at intake and is linked to the lead, not stored as an untraceable upload.
4. Map operations use the approved Bengaluru polygons. PIN and showroom filters narrow the working set.
5. Every handoff creates a task. A scheduled store visit creates a follow-up for the scout who captured the lead.
6. Assignment is explicit and auditable. Reassignment is B2B Head-only and records actor, previous owner, new owner and timestamp.
7. Reporting separates BGR and SJR attribution without changing historical source data.

## 3. Roles and access

| Role | Create scouting lead | Complete consultation | See own scouting | See all scouting | Reassign | Report |
|---|---:|---:|---:|---:|---:|---:|
| Ground Rep | Yes | Yes | Yes | No | No | Own work |
| Store Associate | Yes | Yes | Yes | Store scope | No | Store scope |
| Regional Manager | Yes | Yes | Team scope | Region scope | No | Region |
| B2B Head | Yes | Yes | Yes | Yes | Yes | All |
| Super Admin | Yes | Yes | Yes | Yes | Yes | All |
| Analyst | Read/create per business policy | Read | Read | All read | No | All read |

## 4. End-to-end workflow

### 4.1 Combined scouting intake

Required: phone number, decision-maker name, Google Maps/location text, one site photo and completed scouting consultation. Optional: project/society name. The map field accepts pasted text, short links, coordinates or a natural location description; valid coordinates are resolved when possible, otherwise the lead enters a location-review queue.

On save:

- normalize the phone and reject an existing primary/alternate mobile;
- create one Lead with `intake_team=scouting`, `is_scouted=true`, creator ownership and selected store;
- generate a scouting code (`SLD-######`) while retaining the immutable legacy `LD-######` for backward compatibility;
- attach the site photo to `photo_assets` and mark the evidence requirement complete;
- write `SCOUTING_LEAD_CREATED` with creator, store, coordinate status and photo asset ID;
- save the consultation, follow-up and optional appointment in the same database transaction, then open Journey. A failed transaction removes the staged photo.

### 4.2 Scouting consultation

First and repeat consultations use the same form. Capture project type, size, stage, requirement timing, residential locality, partner involvement, interest (Hot, Warm or Cold), samples required and optional general notes. A Yes answer for samples reveals a required sample notes field. No omits any previously typed sample notes. New submissions omit rooms, visitors, website visits, social media and both discovery questions. Existing answers remain readable.

Open a right-side drawer on pin selection and use the same Journey tab on the full record. Show the earliest recorded consultation or answered call as first contact. Keep creation separate. Use Lead details for source data, photos and complete history. Use Actions for edits and follow-up tasks. Show a newest-first trail of consultations, revisits, follow-up calls and store visits. Show staff, IST dates, answers, samples, notes, original outcomes and lead photos. Modifications shows the editor, timestamp and before/after values for each consultation edit. Repeat consultations create new entries. Preserve original consultation identifiers on revisits.

The consultation must show the scouting code, site photo gallery and lead summary. Saving creates a consultation, updates the lead funnel state, optionally creates a dated follow-up, and writes `SCOUTING_CONSULTATION_CREATED`.

### 4.3 Store visit handoff

Scheduling is optional. Select an active showroom and future IST date and time to book with the consultation. Save both in one transaction. Reject duplicate appointments. Staff can also schedule later from the record without repeating the consultation.

When a store visit is scheduled for a scouting lead, create or upsert an active follow-up assigned to the current lead owner. The task text should be actionable: “Follow up on SLD-###### — store visit scheduled for [date/time] at [store].” It remains visible until completed by successful contact, visit completion, onboarding, or explicit manager closure. Rescheduling updates the existing task rather than creating duplicates.

### 4.4 Assigned subzones and caller dashboards

Store associates and ground reps see their own assigned subzones on their dashboard and My leads. Sort by due personal callbacks and accessible site pins. Each card opens the selected polygon. Territory assignment does not transfer customer ownership or grant new lead access.

Caller dashboards show personal CRM activity for today, seven days or 30 days in IST. Count attempts by actor, answered calls by recorded outcome, unique leads reached and new consultations by author. Exclude scouting records. Show the current assigned pipeline separately and scope personal reminders to the signed-in rep.

## 5. Scouting map

Use the road-aligned layer of [Adorzy Field Scouting](https://www.google.com/maps/d/viewer?mid=1RPdThChb6DzCY9GozB2VkAcHPQQWhFM). Each colour defines one zone. Preserve all 24 named polygons as assignable subzones. Orange and gold split Z1 into A–C and D–F. Green and teal split Z2 the same way. Blue, pink and grey cover Z3, Z4 and Z5 respectively. Match pins by polygon containment in source order. Outside points remain visible for review. Showroom filters retain the same subzone codes and owners. The manual project board excludes imports.

Route: `/scouting/map`  
API: `/api/scouting-map`

The API returns a scoped GeoJSON FeatureCollection plus summary counts. Each feature includes scouting code, legacy code, PIN, coordinates/status, owner, store, Interest Level, consultation status, latest contact, next follow-up, visit status and photo thumbnails. B2B Head receives all features; other roles receive their permitted scope.

Map behavior:

- PIN filter, store filter, owner filter, Interest Level filter, consultation-status filter and date range;
- cluster points at low zoom and expand on click; show a PIN cluster count and Hot/Warm/Cold mix;
- individual point color follows Interest Level, with a separate location-review style;
- clicking a point opens a detail drawer with site-photo gallery, lead fields, consultation answers, activity timeline, scheduled visits and follow-up actions;
- “Open in Google Maps” is a convenience link, never the source of truth for stored coordinates;
- use a server-side bounding-box/viewport query once the dataset is large; do not send the entire database to the browser.

The existing Leaflet marker-cluster implementation can be reused for the first release. GeoJSON/source-layer clustering is the preferred long-term shape because it keeps map data and styling separate and supports viewport loading.

## 6. PIN-code operations

The map has a PIN summary panel showing lead count, consulted count, open follow-ups, scheduled visits, Hot/Warm/Cold counts and missing-location count. Selecting a PIN zooms to its points and exposes a list view. B2B Head can export the filtered PIN set and assign/reassign owners in bulk with an audit record.

## 7. Reporting

Analytical Report must expose separate rows for:

- all scouting;
- BGR walk-ins / Sriyansh;
- SJR walk-ins / Sonu;
- scouting consultation conversion;
- scouting visit scheduled, visit completed and follow-up completion;
- scouting onboarding attribution.

The staff-to-store mapping must be configuration, not name matching. Initial seed: Sriyansh → BGR, Sonu → SJR. Historical records retain their original author and source; report attribution uses the recorded author/store at event time.

## 8. Data model additions

Preferred additive fields/tables:

- `leads.scouting_code` unique nullable, `leads.is_scouted` indexed;
- `scouting_lead_meta` (lead ID, capture GPS, evidence status, last map review, visit handoff status);
- `scouting_activity` for immutable stage transitions and owner/store changes;
- `scouting_follow_up` only if the existing follow-up table cannot represent reason/type/visit linkage;
- `store_visits.scouting_follow_up_id` or a metadata link when the existing follow-up row is reused.

Avoid duplicating Lead or Consultation tables. Existing `photo_assets`, `consultations.responses`, `follow_ups`, `store_visits` and `activity_log` remain the system of record where they satisfy the requirements.

## 9. Validation and reliability

- normalize phones before duplicate checks, including alternate phone rows;
- require JPEG/PNG/WebP site photo under the existing upload limit;
- preserve raw location text even when coordinate resolution fails;
- never silently downgrade a verified location;
- all mutations are transactional where possible and idempotent on retry;
- every API is scoped server-side; UI hiding is not authorization;
- B2B Head views use pagination and no-store responses;
- include audit before/after values for reassignment, deletion, consultation edits and visit completion.

## 10. Phased delivery

### Phase 1 — foundation

Dedicated basic intake, scouting consultation, duplicate prevention, scouting code, mandatory photo, B2B Head scope and store-visit follow-up.

### Phase 2 — map operations

Scouting map, PIN filters, clustered points, photo/detail drawer, viewport API, map review queue and export.

### Phase 3 — sales execution

Bulk PIN assignment, route/day planning for scouts, visit completion workflow, task aging, reminders and notifications.

### Phase 4 — intelligence

Conversion funnels, BGR/SJR configuration, cohort reporting, photo/evidence completeness, stale-lead alerts and territory performance.

## 11. Acceptance criteria

- A duplicate mobile cannot create a second scouting lead.
- Reject a new scouting lead without both a photo and complete first consultation.
- A scouting lead opens the dedicated consultation form, not the generic form.
- The lead and consultation show the SLD code everywhere in scouting views.
- A scheduled store visit creates exactly one actionable follow-up for the scout.
- B2B Head can search, map, inspect, reassign and audit every scouting record.
- Map point click exposes lead details, consultation answers and photos.
- PIN filters and cluster counts agree with the list view.
- Sriyansh/BGR and Sonu/SJR totals are separate and drillable.
- Existing non-scouting lead, calling and revisit behavior remains unchanged.

## 12. Research notes

- Google’s MarkerClusterer documentation recommends clustering markers to keep dense maps usable and supports custom renderers for cluster styling: https://developers.google.com/maps/documentation/javascript/marker-clustering
- Mapbox documents GeoJSON sources with clustering and custom aggregated cluster properties, while warning that sending a very large GeoJSON collection to the browser does not scale: https://docs.mapbox.com/mapbox-gl-js/style-spec/sources/
- Google Maps’ quick reference distinguishes live asset markers/routes from simple outbound map links; this supports keeping stored coordinates authoritative and using links only as a convenience: https://developers.google.com/maps/documentation/javascript/quick-reference
- CRM field-sales patterns consistently combine owner assignment, next task/follow-up, activity history and reporting attribution; the system above makes those explicit rather than relying on a single status field.
