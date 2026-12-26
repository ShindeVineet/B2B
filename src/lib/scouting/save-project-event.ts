import type { Prisma, Role } from "@prisma/client";
import { RequestError } from "@/lib/phase5/http";
import { eligibleRoles, onHold, outcomes } from "./project-board";
import { indiaDate } from "./worklist";

export type ProjectChange = {
  ids: string[];
  kind: string;
  owner?: string | null;
  previous?: string | null;
  interest?: string;
  notes?: string;
  due?: string;
};
export async function saveProjectEvent(
  tx: Prisma.TransactionClient,
  user: { id: string; role: Role },
  payload: ProjectChange,
) {
  if (user.role === "analyst")
    throw new RequestError("Write access required", 403);
  const { ids, owner, previous, kind, interest, notes, due } = payload;
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > 100 ||
    ids.some((id) => typeof id !== "string")
  )
    throw new RequestError("Choose 1–100 sites");
  const assigning = kind === "assignment";
  if (!assigning && interest === "Not Interested" && due)
    throw new RequestError("Remove follow-up for no outreach");
  if (assigning && !["super_admin", "b2b_head"].includes(user.role))
    throw new RequestError("Head access required", 403);
  if (
    !assigning &&
    (kind !== "consultation" ||
      ids.length !== 1 ||
      !interest ||
      !outcomes.includes(interest) ||
      typeof notes !== "string" ||
      !notes.trim() ||
      notes.length > 2000)
  )
    throw new RequestError("Choose an outcome and enter notes");
  if (
    due &&
    (typeof due !== "string" ||
      !/^\d{4}-\d\d-\d\d$/.test(due) ||
      due < indiaDate() ||
      !Number.isFinite(Date.parse(due)) ||
      new Date(due).toISOString().slice(0, 10) !== due)
  )
    throw new RequestError("Choose today or a future date");
  const projects = await tx.marketProject.findMany({
    where: { id: { in: ids }, active: true },
    select: { id: true, stage: true, assigned_to_id: true },
  });
  if (projects.length !== ids.length || projects.some((p) => onHold(p.stage)))
    throw new RequestError("Inactive or unavailable project", 409);
  if (assigning) {
    if (owner === null && (!previous || ids.length !== 1))
      throw new RequestError("Choose one assigned project");
    if (
      owner !== null &&
      (typeof owner !== "string" ||
        !(await tx.user.findFirst({
          where: { id: owner, active: true, role: { in: [...eligibleRoles] } },
        })))
    )
      throw new RequestError("Select an active teammate");
    const expected = ids.length === 1 ? (previous ?? null) : null;
    if (projects.some((p) => p.assigned_to_id !== expected))
      throw new RequestError(
        "Ownership changed. Refresh before assigning.",
        409,
      );
    await tx.marketProject.updateMany({
      where: { id: { in: ids } },
      data: { assigned_to_id: owner },
    });
    await tx.projectFieldEvent.createMany({
      data: projects.map((p) => ({
        project_id: p.id,
        actor_id: user.id,
        kind,
        owner_id: owner,
      })),
    });
  } else {
    const ownerId = projects[0].assigned_to_id ?? user.id;
    if (!projects[0].assigned_to_id)
      await tx.marketProject.update({
        where: { id: ids[0] },
        data: { assigned_to_id: ownerId },
      });
    await tx.projectFieldEvent.create({
      data: {
        project_id: ids[0],
        actor_id: user.id,
        kind,
        owner_id: ownerId,
        interest,
        notes: notes!.trim(),
        follow_up: due ? new Date(due) : null,
      },
    });
  }
}
