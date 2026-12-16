import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { failure, RequestError } from "@/lib/phase5/http";

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await getCurrentUser(req);
    if (!user || user.role !== "b2b_head") throw new RequestError("Only the B2B Head can delete consultations", 403);
    const { id } = await params;
    const deleted = await prisma.$transaction(async tx => {
      const consultation = await tx.consultation.findUnique({ where: { id }, select: { id: true, lead_id: true, trip_lead_id: true, outcome: true, visit_date: true } });
      if (!consultation) throw new RequestError("Consultation not found", 404);
      await tx.consultation.delete({ where: { id } });
      await tx.activityLog.create({ data: { lead_id: consultation.lead_id, actor_id: user.id, action: "CONSULTATION_DELETED", old_value: JSON.stringify(consultation), new_value: JSON.stringify({ consultation_id: id }) } });
      return consultation;
    });
    return NextResponse.json({ success: true, consultation: deleted });
  } catch (error) { return failure(error); }
}
