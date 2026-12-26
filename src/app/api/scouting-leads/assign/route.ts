import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { failure, RequestError } from "@/lib/phase5/http";

export async function PATCH(req: NextRequest) {
  try {
    const user = await getCurrentUser(req);
    if (!user || !["b2b_head","super_admin"].includes(user.role)) throw new RequestError("Head access required",403);
    const { ids, owner } = await req.json();
    if (!Array.isArray(ids) || !ids.length || ids.length > 100 || ids.some(id=>typeof id !== "string")
        || new Set(ids).size !== ids.length || typeof owner !== "string")
      throw new RequestError("Select 1–100 unique leads and an owner");
    const count = await prisma.$transaction(async tx => {
      const rep = await tx.user.findFirst({ where: { id: owner, active: true, role: { in: ["ground_rep","store_associate"] } },
        select: { store_id: true } });
      if (!rep?.store_id) throw new RequestError("Choose a showroom team member");
      const rows = await tx.lead.findMany({
        where: { id: { in: ids }, is_scouted: true, intake_team: "scouting", assigned_store_id: rep.store_id },
        select: { id: true, calling_associate_id: true },
      });
      if (rows.length !== ids.length) throw new RequestError("All leads and their new owner must belong to the same showroom",409);
      const changed = rows.filter(row => row.calling_associate_id !== owner);
      if (!changed.length) return 0;
      await tx.lead.updateMany({ where: { id: { in: changed.map(row=>row.id) } }, data: { calling_associate_id: owner } });
      const callbacks = changed.flatMap(row => row.calling_associate_id ? [{ lead_id: row.id, rep_id: row.calling_associate_id }] : []);
      if (callbacks.length) await tx.followUp.updateMany({ where: { active: true, OR: callbacks }, data: { rep_id: owner } });
      await tx.activityLog.createMany({ data: changed.map(row => ({
        actor_id: user.id, action: "SCOUTING_LEAD_REASSIGNED", lead_id: row.id,
        old_value: JSON.stringify({ calling_associate_id: row.calling_associate_id }),
        new_value: JSON.stringify({ calling_associate_id: owner }),
      })) });
      return changed.length;
    }, { isolationLevel: "Serializable" });
    return NextResponse.json({ count });
  } catch (error) { return failure(error); }
}
