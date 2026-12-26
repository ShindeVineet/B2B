import type { Lead, Prisma } from "@prisma/client";
import { RequestError } from "@/lib/phase5/http";
export async function bookVisit(
  tx: Prisma.TransactionClient,
  lead: Pick<Lead, "id" | "lead_code" | "is_scouted" | "calling_associate_id">,
  actorId: string,
  input: { store_id: string; scheduled_at: Date },
  consultationId?: string,
) {
  await tx.$queryRaw`SELECT id FROM leads WHERE id=${lead.id} FOR UPDATE`;
  if (
    !(await tx.store.findFirst({ where: { id: input.store_id, active: true } }))
  )
    throw new RequestError("Choose an active store");
  if (
    await tx.storeVisit.findFirst({
      where: { lead_id: lead.id, status: "scheduled", ...input },
    })
  )
    throw new RequestError("This appointment is already scheduled", 409);
  const result = await tx.storeVisit.create({
    data: { ...input, lead_id: lead.id, consultation_id: consultationId },
  });
  if (lead.is_scouted && lead.calling_associate_id) {
    const visitDay = new Date(input.scheduled_at.getTime() + 330 * 60000);
    await tx.followUp.upsert({
      where: { lead_id: lead.id },
      create: {
        lead_id: lead.id,
        rep_id: lead.calling_associate_id,
        due_date: new Date(visitDay.toISOString().slice(0, 10)),
        due_time: visitDay.toISOString().slice(11, 16),
        active: true,
      },
      update: {
        rep_id: lead.calling_associate_id,
        due_date: new Date(visitDay.toISOString().slice(0, 10)),
        due_time: visitDay.toISOString().slice(11, 16),
        active: true,
      },
    });
    await tx.workflowNotification.upsert({
      where: { dedupe_key: `scouting-store-visit:${result.id}` },
      create: {
        user_id: lead.calling_associate_id,
        lead_id: lead.id,
        type: "scouting_store_visit_follow_up",
        dedupe_key: `scouting-store-visit:${result.id}`,
        message: `Follow up on ${lead.lead_code}: store visit scheduled for ${visitDay.toISOString().slice(0, 16).replace("T", " ")} IST.`,
      },
      update: {},
    });
  }
  await tx.activityLog.create({
    data: {
      lead_id: lead.id,
      actor_id: actorId,
      action: "STORE_VISIT_SCHEDULED",
      new_value: JSON.stringify({ id: result.id, ...input }),
    },
  });
  return result;
}
