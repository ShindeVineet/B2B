import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { failure, RequestError } from "@/lib/phase5/http";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser(req);
    if (!user || !["b2b_head", "super_admin"].includes(user.role)) throw new RequestError("Only B2B Head can reassign scouting leads", 403);
    const { id } = await params;
    const body = await req.json();
    const lead = await prisma.lead.findFirst({ where: { id, intake_team: "scouting" } });
    if (!lead) throw new RequestError("Scouting lead not found", 404);
    const assignee = await prisma.user.findFirst({ where: { id: body.calling_associate_id, active: true, role: "store_associate", ...(lead.assigned_store_id ? { store_id: lead.assigned_store_id } : {}) } });
    if (!assignee) throw new RequestError("Choose an active associate from the same showroom");
    const updated = await prisma.lead.update({ where: { id }, data: { calling_associate_id: assignee.id } });
    await prisma.activityLog.create({ data: { lead_id: id, actor_id: user.id, action: "SCOUTING_LEAD_REASSIGNED", new_value: JSON.stringify({ calling_associate_id: assignee.id }) } });
    return NextResponse.json({ success: true, lead: updated });
  } catch (error) { return failure(error); }
}
