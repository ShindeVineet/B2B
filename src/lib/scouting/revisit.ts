import type { Consultation, Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { appendRevisit } from "@/lib/consultations/revisit-history";
import { completeDueFollowUp } from "@/lib/follow-ups/service";
import { RequestError } from "@/lib/phase5/http";
import { todayIndia } from "@/lib/phase5/calendar";

// A scouting revisit belongs to the latest consultation and never creates a CRM route.
export async function saveScoutingRevisit(
  tx: Prisma.TransactionClient,
  previous: Consultation,
  actor: { id: string; name: string },
  owner: string | null,
  target: string,
  change: {
    outcome?: string;
    interest_level?: "High" | "Medium" | "Low" | null;
    notes?: string;
  },
  followDate: string | null,
) {
  const today = todayIndia(),
    future = target > today,
    lead_id = previous.lead_id;
  if (!future && !change.outcome)
    throw new RequestError("Choose a revisit outcome");
  const declined = change.outcome === "Not interested";
  const due = future ? target : declined ? null : followDate;
  const entry = {
    id: randomUUID(),
    visited_at: new Date().toISOString(),
    actor_id: actor.id,
    staff_name: actor.name,
    trip_lead_id: null,
    channel: "scouting",
    outcome: change.outcome || "Scheduled",
    notes: change.notes?.trim() || "",
    next_follow_up_date: due,
    interest_level: declined ? null : (change.interest_level ?? null),
  };
  if (!future) {
    await tx.consultation.update({
      where: { id: previous.id },
      data: {
        ...appendRevisit(previous, entry),
        ...(declined ? { interest_level: "Not Interested" } : {}),
      },
    });
    if (declined)
      await tx.followUp.updateMany({
        where: { lead_id, active: true },
        data: { active: false },
      });
    else if (!due && change.outcome !== "Couldn't meet")
      await completeDueFollowUp(tx, lead_id, today);
  }
  if (due) {
    const data = {
      rep_id: owner ?? actor.id,
      due_date: new Date(due),
      due_time: null,
      active: true,
    };
    await tx.followUp.upsert({
      where: { lead_id },
      create: { lead_id, ...data },
      update: data,
    });
  }
  await tx.activityLog.create({
    data: {
      lead_id,
      actor_id: actor.id,
      action: future ? "REVISIT_SCHEDULED" : "REVISIT_LOGGED",
      new_value: JSON.stringify({
        ...entry,
        date: target,
        consultation_id: previous.id,
      }),
    },
  });
  return { id: null };
}
