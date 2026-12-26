import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { addDays, dateOnly, todayIndia } from "@/lib/phase5/calendar";
import { channelFor, onboardingChannel } from "@/lib/dashboard/metrics";
import { callDirection } from "@/lib/dashboard/daily-inbound";
import { RequestError, failure } from "@/lib/phase5/http";

type Bucket = { high: number; medium: number; low: number; total: number };
type DetailRow = {
  id: string;
  lead_id?: string;
  lead_code?: string;
  company_name?: string;
  source?: string | null;
  actor?: string | null;
  occurred_at: Date | string;
  interest_level?: string | null;
  outcome?: string | null;
  description: string;
};
const empty = (): Bucket => ({ high: 0, medium: 0, low: 0, total: 0 });
const add = (bucket: Bucket, interest?: string | null) => {
  bucket.total++;
  const key = interest?.toLowerCase();
  if (key === "high") bucket.high++;
  else if (key === "medium") bucket.medium++;
  else if (key === "low") bucket.low++;
};
const format = (bucket: Bucket) => `${bucket.high}/${bucket.medium}/${bucket.low} · ${bucket.total}`;
const wasGroupCreated = (row: { action: string; old_value: string | null; new_value: string | null }) => {
  if (row.action === "GROUP_CREATED_UPDATED") return row.old_value !== "true" && row.new_value === "true";
  if (row.action !== "CALLING_CONSULTATION_LOGGED") return false;
  try { const oldValue = JSON.parse(row.old_value || "{}"), nextValue = JSON.parse(row.new_value || "{}"); return oldValue.whatsapp_group_created !== true && nextValue.whatsapp_group_created === true; } catch { return false; }
};

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser(req);
    if (!user || !["b2b_head", "super_admin"].includes(user.role)) throw new RequestError("Forbidden", 403);
    const start = dateOnly(req.nextUrl.searchParams.get("start") || todayIndia());
    const end = dateOnly(req.nextUrl.searchParams.get("end") || start);
    if (start > end || end > todayIndia()) throw new RequestError("Choose a valid report date or timeframe");
    const range = { gte: new Date(`${start}T00:00:00+05:30`), lt: new Date(`${addDays(end, 1)}T00:00:00+05:30`) };
    const [consultations, calls, groupEvents, revisitEvents, visits, partners] = await Promise.all([
      prisma.consultation.findMany({ where: { lead:{is_scouted:false}, created_at: range }, select: { id: true, lead_id: true, created_at: true, visit_date: true, interest_level: true, outcome: true, interaction_channel: true, direct_store_meeting: true, trip_lead_id: true, responses: true, lead: { select: { id: true, lead_code: true, company_name: true, lead_source: true, intake_team: true } }, rep: { select: { name: true, role: true } } } }),
      prisma.callLog.findMany({ where: { lead:{is_scouted:false}, created_at: range }, select: { id: true, lead_id: true, outcome: true, created_at: true, lead: { select: { id: true, lead_code: true, company_name: true, lead_source: true } }, actor: { select: { name: true } } } }),
      prisma.activityLog.findMany({ where: { lead:{is_scouted:false}, created_at: range, action: { in: ["GROUP_CREATED_UPDATED", "CALLING_CONSULTATION_LOGGED"] } }, select: { id: true, action: true, old_value: true, new_value: true, created_at: true, lead: { select: { id: true, lead_code: true, company_name: true, lead_source: true, intake_team: true } }, actor: { select: { name: true } } } }),
      prisma.activityLog.findMany({ where: { lead:{is_scouted:false}, created_at: range, action: "REVISIT_LOGGED" }, select: { id: true, old_value: true, new_value: true, created_at: true, lead: { select: { id: true, lead_code: true, company_name: true, lead_source: true } }, actor: { select: { name: true } } } }),
      prisma.storeVisit.findMany({ where: { lead:{is_scouted:false}, scheduled_at: range }, select: { id: true, lead_id: true, scheduled_at: true, status: true, store: { select: { name: true } }, lead: { select: { id: true, lead_code: true, company_name: true, lead_source: true } }, consultation: { select: { interaction_channel: true, direct_store_meeting: true, trip_lead_id: true, lead: { select: { lead_source: true, intake_team: true } }, rep: { select: { role: true } } } } } }),
      prisma.partner.findMany({ where: { AND: [{OR:[{source_lead_id:null},{source_lead:{is_scouted:false}}]}], partner_status: "active", onboarded_at: range }, select: { id: true, partner_code: true, company_firm_name: true, onboarded_at: true, lead_gen_source: true, lead_gen_source_other: true, source_lead: { select: { id: true, lead_code: true, company_name: true, lead_source: true, intake_team: true } }, submitter: { select: { name: true } } } }),
    ]);
    const detailRows: Record<string, DetailRow[]> = {};
    const addDetail = (key: string, row: DetailRow) => (detailRows[key] ||= []).push(row);
    const consultationRow = (record: typeof consultations[number], description: string): DetailRow => ({
      id: record.id, lead_id: record.lead_id, lead_code: record.lead.lead_code, company_name: record.lead.company_name,
      source: record.lead.lead_source, actor: record.rep.name, occurred_at: record.visit_date || record.created_at,
      interest_level: record.interest_level, outcome: record.outcome, description,
    });
    const callRow = (record: typeof calls[number], description = "Call logged"): DetailRow => ({
      id: record.id, lead_id: record.lead_id, lead_code: record.lead.lead_code, company_name: record.lead.company_name,
      source: record.lead.lead_source, actor: record.actor.name, occurred_at: record.created_at, outcome: record.outcome, description,
    });
    const eventRow = (record: typeof groupEvents[number] | typeof revisitEvents[number], description: string): DetailRow => ({
      id: record.id, lead_id: record.lead.id, lead_code: record.lead.lead_code, company_name: record.lead.company_name,
      source: record.lead.lead_source, actor: record.actor?.name, occurred_at: record.created_at, description,
    });
    const partnerRow = (record: typeof partners[number], description: string): DetailRow => ({
      id: record.id, lead_id: record.source_lead?.id, lead_code: record.source_lead?.lead_code || record.partner_code,
      company_name: record.source_lead?.company_name || record.company_firm_name, source: record.source_lead?.lead_source,
      actor: record.submitter.name, occurred_at: record.onboarded_at, description: `${description} · ${record.partner_code}`,
    });
    const visitRow = (record: typeof visits[number], description: string): DetailRow => ({
      id: record.id, lead_id: record.lead_id, lead_code: record.lead.lead_code, company_name: record.lead.company_name,
      source: record.lead.lead_source, occurred_at: record.scheduled_at, outcome: record.status,
      description: `${description}${record.store?.name ? ` · ${record.store.name}` : ""}`,
    });
    const groundFresh = empty(), groundRevisits = empty(), walkInDirect = empty(), walkInGround = empty(), caller = empty(), callerCdt = empty(), callerOther = empty(), sriyanshWalkIn = empty(), sonuWalkIn = empty();
    for (const record of consultations) {
      const channel = channelFor({ ...record, ...record.lead, rep_role: record.rep.role });
      const source = record.lead.lead_source?.toLowerCase();
      if (record.rep.name.toLowerCase().includes("sriyansh") && source === "walk-in") add(sriyanshWalkIn, record.interest_level);
      if (record.rep.name.toLowerCase().includes("sonu") && source === "walk-in") add(sonuWalkIn, record.interest_level);
      if (channel === "ground" && source === "walk-in") { add(walkInGround, record.interest_level); addDetail("walk_in_ground_total", consultationRow(record, "On-ground walk-in consultation")); }
      else if (channel === "ground") { add(groundFresh, record.interest_level); addDetail("ground_fresh", consultationRow(record, "Fresh ground consultation")); }
      else if (channel === "store") { add(walkInDirect, record.interest_level); addDetail("walk_in_direct_total", consultationRow(record, "Direct walk-in consultation")); }
      else if (channel === "caller") {
        add(caller, record.interest_level); addDetail("caller_total", consultationRow(record, "Caller consultation"));
        if (source === "cdt") { add(callerCdt, record.interest_level); addDetail("caller_cdt", consultationRow(record, "CDT caller consultation")); }
        else { add(callerOther, record.interest_level); addDetail("caller_other", consultationRow(record, "Other caller consultation")); }
      }
    }
    const revisitConsultationIds = [...new Set(revisitEvents.flatMap(event => { try { const value = JSON.parse(event.new_value || "{}"); return typeof value.consultation_id === "string" ? [value.consultation_id] : []; } catch { return []; } }))];
    const revisitConsultations = revisitConsultationIds.length ? await prisma.consultation.findMany({ where: { id: { in: revisitConsultationIds } }, select: { id: true, interest_level: true, responses: true } }) : [];
    const revisitByConsultation = new Map(revisitConsultations.map(record => [record.id, record]));
    for (const event of revisitEvents) {
      try {
        const value = JSON.parse(event.new_value || "{}"), consultation = typeof value.consultation_id === "string" ? revisitByConsultation.get(value.consultation_id) : null;
        if (!consultation || value.channel === "walk_in") continue;
        const revisits = consultation.responses && typeof consultation.responses === "object" && !Array.isArray(consultation.responses) ? (consultation.responses as { revisits?: { visited_at?: string; trip_lead_id?: string | null; interest_level?: string | null }[] }).revisits || [] : [];
        const revisit = revisits.find(item => item.trip_lead_id === event.old_value) || revisits.filter(item => item.visited_at && new Date(item.visited_at) >= range.gte && new Date(item.visited_at) < range.lt).at(-1);
        add(groundRevisits, revisit?.interest_level || consultation.interest_level);
        addDetail("ground_revisits", { ...eventRow(event, "Ground log revisit"), interest_level: revisit?.interest_level || consultation.interest_level, occurred_at: revisit?.visited_at || event.created_at });
      } catch { /* Historical activity rows without parseable payload remain safely excluded. */ }
    }
    detailRows.ground_total = [...(detailRows.ground_fresh || []), ...(detailRows.ground_revisits || [])];
    const groups = { ground: 0, walkInDirect: 0, walkInGround: 0, caller: 0 };
    for (const event of groupEvents.filter(wasGroupCreated)) {
      const channel = channelFor(event.lead);
      if (channel === "ground" && event.lead.lead_source?.toLowerCase() === "walk-in") { groups.walkInGround++; addDetail("walk_in_ground_groups", eventRow(event, "Soft onboarding group formed")); }
      else if (channel === "ground") { groups.ground++; addDetail("ground_groups", eventRow(event, "Soft onboarding group formed")); }
      else if (channel === "store") { groups.walkInDirect++; addDetail("walk_in_direct_groups", eventRow(event, "Soft onboarding group formed")); }
      else if (channel === "caller") { groups.caller++; addDetail("caller_groups", eventRow(event, "Soft onboarding group formed")); }
    }
    const onboarded = { ground: 0, walkInDirect: 0, walkInGround: 0, caller: 0 };
    for (const partner of partners) {
      const channel = onboardingChannel(partner.lead_gen_source, partner.lead_gen_source_other, channelFor(partner.source_lead || {}));
      if (channel === "ground" && partner.source_lead?.lead_source?.toLowerCase() === "walk-in") { onboarded.walkInGround++; addDetail("walk_in_ground_onboarded", partnerRow(partner, "Walk-in on-ground onboarding")); }
      else if (channel === "ground") { onboarded.ground++; addDetail("ground_onboarded", partnerRow(partner, "Ground team onboarding")); }
      else if (channel === "store") { onboarded.walkInDirect++; addDetail("walk_in_direct_onboarded", partnerRow(partner, "Direct walk-in onboarding")); }
      else if (channel === "caller") { onboarded.caller++; addDetail("caller_onboarded", partnerRow(partner, "Caller onboarding")); }
    }
    const scheduled = { caller: 0, store: 0, ground: 0 };
    for (const visit of visits) {
      const consultation = visit.consultation;
      if (!consultation) continue;
      const channel = channelFor({ ...consultation, ...consultation.lead, rep_role: consultation.rep.role });
      if (channel === "caller") { scheduled.caller++; addDetail("caller_scheduled", visitRow(visit, "Caller store visit scheduled")); }
      if (channel === "store") { scheduled.store++; addDetail("walk_in_direct_scheduled", visitRow(visit, "Direct walk-in store visit scheduled")); }
      if (channel === "ground") { scheduled.ground++; addDetail("ground_scheduled", visitRow(visit, "Ground team store visit scheduled")); }
    }
    for (const call of calls) {
      addDetail("caller_calls", callRow(call));
      if (call.outcome === "Call picked") addDetail("caller_pickup", callRow(call, "Picked call"));
    }
    detailRows.groups_total = ["ground_groups", "walk_in_direct_groups", "walk_in_ground_groups", "caller_groups"].flatMap(key => detailRows[key] || []);
    detailRows.total_onboarded = ["ground_onboarded", "walk_in_direct_onboarded", "walk_in_ground_onboarded", "caller_onboarded"].flatMap(key => detailRows[key] || []);
    const inboundCallRows = calls.filter(call => callDirection(call.lead.lead_source) === "inbound");
    const outboundCallRows = calls.filter(call => callDirection(call.lead.lead_source) === "outbound");
    for (const call of inboundCallRows) addDetail("conversion_inbound", callRow(call, "Inbound call"));
    for (const call of outboundCallRows) addDetail("conversion_outbound", callRow(call, "Outbound call"));
    const inboundCalls = inboundCallRows.length;
    const outboundCalls = calls.length - inboundCalls;
    const totalOnboarded = Object.values(onboarded).reduce((sum, value) => sum + value, 0);
    const totalConsults = groundFresh.total + groundRevisits.total + walkInDirect.total + walkInGround.total + caller.total;
    detailRows.conversion_lead = [...(detailRows.total_onboarded || []), ...Object.values(detailRows).flatMap(rows => rows.filter(row => row.description.includes("consultation") || row.description.includes("log revisit")))];
    detailRows.conversion_walk_in = [...(detailRows.walk_in_direct_onboarded || []), ...(detailRows.walk_in_direct_total || [])];
    detailRows.conversion_ground = [...(detailRows.ground_onboarded || []), ...(detailRows.ground_fresh || [])];
    detailRows.conversion_caller = [...(detailRows.caller_onboarded || []), ...(detailRows.caller_total || [])];
    const metric = req.nextUrl.searchParams.get("metric");
    if (metric) return NextResponse.json({ start, end, metric, rows: detailRows[metric] || [] });
    return NextResponse.json({ start, end, generated_at: new Date().toISOString(), report: {
      ground: { total: format({ high: groundFresh.high + groundRevisits.high, medium: groundFresh.medium + groundRevisits.medium, low: groundFresh.low + groundRevisits.low, total: groundFresh.total + groundRevisits.total }), fresh: format(groundFresh), revisits: format(groundRevisits), scheduled: scheduled.ground, groups: groups.ground, onboarded: onboarded.ground },
      walkInDirect: { total: format(walkInDirect), scheduled: scheduled.store, groups: groups.walkInDirect, onboarded: onboarded.walkInDirect },
      walkInGround: { total: `${format(walkInGround)} · Sriyansh/BGR: ${format(sriyanshWalkIn)} · Sonu/SJR: ${format(sonuWalkIn)}`, groups: groups.walkInGround, onboarded: onboarded.walkInGround },
      caller: { calls: calls.length, pickupRate: calls.length ? Math.round(calls.filter(call => call.outcome === "Call picked").length / calls.length * 100) : 0, total: format(caller), cdt: format(callerCdt), other: format(callerOther), scheduled: scheduled.caller, groups: groups.caller, onboarded: onboarded.caller },
      walkInStaff: { sriyansh: format(sriyanshWalkIn), sonu: format(sonuWalkIn) },
      groups: { total: groups.ground + groups.walkInDirect + groups.walkInGround + groups.caller },
      conversion: { lead: totalConsults ? Math.round(totalOnboarded / totalConsults * 100) : 0, inbound: calls.length ? Math.round(inboundCalls / calls.length * 100) : 0, outbound: calls.length ? Math.round(outboundCalls / calls.length * 100) : 0, walkIn: walkInDirect.total ? Math.round(onboarded.walkInDirect / walkInDirect.total * 100) : 0, ground: groundFresh.total ? Math.round(onboarded.ground / groundFresh.total * 100) : 0, caller: caller.total ? Math.round(onboarded.caller / caller.total * 100) : 0 }, totalOnboarded, referral: "Not configured" } });
  } catch (error) { return failure(error); }
}
