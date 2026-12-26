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
    if (typeof body.calling_associate_id !== "string") throw new RequestError("Choose an owner");
    const lead = await prisma.lead.findFirst({ where: { id, is_scouted:true, intake_team: "scouting" } });
    if (!lead) throw new RequestError("Scouting lead not found", 404);
    const assignee = await prisma.user.findFirst({ where: { id: body.calling_associate_id, active: true, role: { in: ["ground_rep", "store_associate"] }, ...(lead.assigned_store_id ? { store_id: lead.assigned_store_id } : {}) } });
    if (!assignee) throw new RequestError("Choose an active scout or associate from the same showroom");
    await prisma.$transaction([
      prisma.lead.update({ where: { id }, data: { calling_associate_id: assignee.id } }),
      prisma.followUp.updateMany({ where: { lead_id: id, active: true, rep_id: lead.calling_associate_id ?? "" }, data: { rep_id: assignee.id } }),
      prisma.activityLog.create({ data: { lead_id: id, actor_id: user.id, action: "SCOUTING_LEAD_REASSIGNED",
        old_value: JSON.stringify({ calling_associate_id: lead.calling_associate_id }),
        new_value: JSON.stringify({ calling_associate_id: assignee.id }) } }),
    ]);
    return NextResponse.json({ success: true });
  } catch (error) { return failure(error); }
}
