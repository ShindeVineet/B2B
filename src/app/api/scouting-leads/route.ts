import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { failure, RequestError } from "@/lib/phase5/http";
import { resolveGoogleMapsLink } from "@/lib/maps-place";
import { SCOUTING_OPTIONS, type ScoutingPayload } from "@/lib/scouting/options";
import { parseLeadPhones } from "@/lib/leads/phones";
import { enrichScoutingMarketContext } from "@/lib/scouting/market";

const text = (value: unknown, label: string, required = true) => {
  if (typeof value !== "string" || (required && !value.trim())) throw new RequestError(`${label} is required`);
  if (value.length > 2000) throw new RequestError(`${label} is too long`);
  return value.trim();
};
const oneOf = (value: unknown, values: readonly string[], label: string) => {
  const result = text(value, label);
  if (!values.includes(result)) throw new RequestError(`Choose a valid ${label}`);
  return result;
};
export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser(req);
    if (!user) throw new RequestError("Unauthorized", 401);
    if (req.nextUrl.searchParams.get("list") === "true") {
      const leads = await prisma.lead.findMany({ where: { intake_team: "scouting", ...(user.role === "b2b_head" || user.role === "super_admin" ? {} : { calling_associate_id: user.id }) }, select: { id: true, lead_code: true, scouting_code: true, company_name: true, calling_associate: { select: { id: true, name: true } }, store: { select: { name: true } } }, orderBy: { created_at: "desc" }, take: 100 });
      return NextResponse.json({ leads });
    }
    const stores = user.role === "b2b_head" || user.role === "super_admin"
      ? await prisma.store.findMany({ where: { active: true }, select: { id: true, name: true, region: true }, orderBy: { name: "asc" } })
      : user.store_id ? await prisma.store.findMany({ where: { id: user.store_id, active: true }, select: { id: true, name: true, region: true } }) : [];
    return NextResponse.json({ options: SCOUTING_OPTIONS, stores, user: { id: user.id, name: user.name, role: user.role, store_id: user.store_id } });
  } catch (error) { return failure(error); }
}
export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser(req);
    if (!user) throw new RequestError("Unauthorized", 401);
    const body = await req.json() as Partial<ScoutingPayload> & { market_project_id?: string };
    const phone = parseLeadPhones([text(body.phone_no, "Phone number")])[0];
    if (!phone || !/^\d{7,15}$/.test(phone.replace(/\D/g, ""))) throw new RequestError("Enter a valid phone number");
    const duplicate = await prisma.lead.findFirst({ where: { OR: [{ phone_no: phone }, { phones: { some: { phone_number: phone } } }] }, select: { lead_code: true } });
    if (duplicate) throw new RequestError(`Same lead already exists (${duplicate.lead_code})`, 409);
    const mapLink = text(body.google_map_link, "Google Maps link");
    const coordinates = await resolveGoogleMapsLink(mapLink);
    const storeId = user.role === "b2b_head" || user.role === "super_admin" ? text(body.store_id, "Showroom") : user.store_id;
    if (!storeId) throw new RequestError("Your account is not assigned to a showroom");
    const store = await prisma.store.findFirst({ where: { id: storeId, active: true } });
    if (!store) throw new RequestError("Choose a valid showroom");
    const cleanPin = typeof body.pincode === "string" && body.pincode.trim() ? body.pincode.trim() : null;
    if (cleanPin && !/^[1-9]\d{5}$/.test(cleanPin)) throw new RequestError("Enter a valid six-digit PIN code");
    const decisionMaker = text(body.decision_maker_name, "Decision maker name");
    const projectName = text(body.project_name, "Project / Society name", false);
    const enrichment = await enrichScoutingMarketContext({
      lat: coordinates?.lat ?? null,
      lng: coordinates?.lng ?? null,
      pinCode: cleanPin,
      marketProjectId: typeof body.market_project_id === "string" ? body.market_project_id.trim() || null : null,
    });
    const lead = await prisma.$transaction(async tx => {
      const lead = await tx.lead.create({ data: {
        company_name: projectName || `${decisionMaker} scouting lead`, owner_name: decisionMaker, phone_no: phone,
        pin_code: cleanPin,
        google_map_link: mapLink, lat: coordinates?.lat ?? null, lng: coordinates?.lng ?? null, location_verified: !!coordinates,
        geocode_status: coordinates ? "ok" : "mapping_issue", geocode_source: coordinates ? "google_link" : null, assigned_store_id: store.id,
        calling_associate_id: user.id, intake_team: "scouting", is_scouted: true, lead_source: "Scouting", status: "New",
        market_project_id: enrichment.marketProjectId,
        market_context: enrichment.context,
        original_data: { kind: "scouting", created_by: user.id, market_context: enrichment.context },
      }});
      const updated = await tx.lead.update({ where: { id: lead.id }, data: { scouting_code: `SLD-${lead.lead_code.replace(/^LD-/, "")}` } });
      await tx.activityLog.create({ data: { lead_id: lead.id, actor_id: user.id, action: "SCOUTING_LEAD_CREATED", new_value: JSON.stringify({ store_id: store.id, scouting_code: updated.scouting_code, market_project_id: enrichment.marketProjectId }) } });
      return updated;
    });
    return NextResponse.json({ success: true, lead, consultation: null, next: `/leads/${lead.id}` }, { status: 201 });
  } catch (error) { return failure(error); }
}
