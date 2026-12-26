import type { Prisma, Lead } from "@prisma/client";
import { flow } from "./territories";
import { RequestError } from "@/lib/phase5/http";
import { bookVisit } from "@/lib/consultations/book-visit";
import { parseStoreVisit } from "@/lib/consultations/store-visit";
import { scoutingAnswers } from "./answers";
export async function saveConsultation(
  tx: Prisma.TransactionClient,
  lead: Pick<
    Lead,
    | "id"
    | "is_scouted"
    | "lead_code"
    | "calling_associate_id"
    | "company_name"
    | "phone_no"
    | "scouting_code"
  >,
  user: { id: string; name: string },
  body: Record<string, unknown>,
) {
  const { id } = lead;
  const answers = scoutingAnswers(body);
  const appointment = parseStoreVisit(body);
  const plan = flow(String(body.hotness));
  if (!plan.days) throw new RequestError("Choose Hot, Warm or Cold");

  if (appointment)
    await tx.$queryRaw`SELECT id FROM leads WHERE id=${id} FOR UPDATE`;
  const consultation = await tx.consultation.create({
    data: {
      lead_id: id,
      rep_id: user.id,
      interaction_channel: "ground",
      direct_store_meeting: true,
      company_name: lead.company_name,
      decision_maker_name:
        typeof body.decision_maker_name === "string"
          ? body.decision_maker_name
          : null,
      decision_maker_phone: lead.phone_no,
      ground_staff_name: user.name,
      lead_type: "Scouting",
      interest_level: plan.level,
      outcome: "Nurturing required",
      visit_date: new Date(),
      notes:
        typeof body.additional_notes === "string"
          ? body.additional_notes
          : null,
      responses: {
        ...answers,
        kind: "scouting",
        scouting_id: lead.scouting_code,
      },
    },
  });
  const today = new Date(Date.now() + 330 * 60000);
  today.setUTCHours(0, 0, 0, 0);
  const due_date = new Date(today.getTime() + plan.days * 86400000);
  // Keep manually scheduled callbacks and their owners.
  await tx.followUp.upsert({
    where: { lead_id: id },
    create: {
      lead_id: id,
      rep_id: lead.calling_associate_id ?? user.id,
      due_date,
    },
    update: {},
  });
  await tx.followUp.updateMany({
    where: {
      lead_id: id,
      OR: [{ active: false }, { due_date: { lt: today } }],
    },
    data: {
      active: true,
      rep_id: lead.calling_associate_id ?? user.id,
      due_date,
      due_time: null,
    },
  });
  await tx.activityLog.create({
    data: {
      lead_id: id,
      actor_id: user.id,
      action: "SCOUTING_CONSULTATION_CREATED",
      new_value: JSON.stringify({ consultation_id: consultation.id }),
    },
  });
  if (appointment)
    await bookVisit(tx, lead, user.id, appointment, consultation.id);
  return consultation;
}
