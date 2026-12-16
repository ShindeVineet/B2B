import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getLeadFilterForUser } from "@/lib/permissions";
import { failure, RequestError } from "@/lib/phase5/http";

const required = ["project_type", "project_size", "project_stage", "requirement_time", "current_residential_locality", "who_all_visited", "heard_about_business", "first_discovery_source", "social_media_source", "hotness", "visited_website_before_visit"] as const;
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser(req); if (!user) throw new RequestError("Unauthorized", 401);
    const { id } = await params; const lead = await prisma.lead.findFirst({ where: { id, is_scouted: true, AND: [getLeadFilterForUser(user)] }, select: { id: true, company_name: true, phone_no: true, scouting_code: true } });
    if (!lead) throw new RequestError("Scouting lead not found", 404);
    const body = await req.json();
    for (const key of required) if (typeof body[key] !== "string" || !body[key].trim()) throw new RequestError(`${key.replaceAll("_", " ")} is required`);
    if (!Array.isArray(body.rooms) || !body.rooms.length) throw new RequestError("Select at least one room / area");
    if (typeof body.partner_involved !== "boolean") throw new RequestError("Choose whether a partner was involved");
    const photoCount = await prisma.photoAsset.count({ where: { lead_id: id } }); if (!photoCount) throw new RequestError("A site photo is required before consultation");
    const consultation = await prisma.consultation.create({ data: { lead_id: id, rep_id: user.id, interaction_channel: "ground", direct_store_meeting: true, company_name: lead.company_name, decision_maker_name: body.decision_maker_name || null, decision_maker_phone: lead.phone_no, ground_staff_name: user.name, lead_type: "Scouting", interest_level: body.hotness, outcome: "Nurturing required", visit_date: new Date(), notes: body.additional_notes || null, responses: { kind: "scouting", scouting_id: lead.scouting_code, ...body } } });
    await prisma.activityLog.create({ data: { lead_id: id, actor_id: user.id, action: "SCOUTING_CONSULTATION_CREATED", new_value: JSON.stringify({ consultation_id: consultation.id }) } });
    return NextResponse.json({ success: true, consultation }, { status: 201 });
  } catch (error) { return failure(error); }
}
