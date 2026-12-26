import { prisma } from "../src/lib/prisma";
import { saveProjectEvent } from "../src/lib/scouting/save-project-event";
import { indiaDate } from "../src/lib/scouting/worklist";
import assert from "node:assert/strict";

async function check() {
  const rollback = new Error("Intentional rollback");
  const [head, rep] = await Promise.all(
    (["b2b_head", "ground_rep"] as const).map((role) =>
      prisma.user.findFirstOrThrow({
        where: { role, active: true },
        select: { id: true, role: true },
      }),
    ),
  );
  const ids: string[] = [];
  try {
    await prisma.$transaction(
      async (tx) => {
        const data = { name: "Temporary scouting check", lat: 13, lng: 77.6 };
        for (const stage of ["New Launch", "Completed", "Withdrawn"]) {
          const p = await tx.marketProject.create({ data: { ...data, stage } });
          ids.push(p.id);
        }
        const assign = {
          kind: "assignment",
          ids: ids.slice(0, 2),
          owner: rep.id,
        };
        await assert.rejects(saveProjectEvent(tx, rep, assign), /Head access/);
        await assert.rejects(
          saveProjectEvent(tx, head, { ...assign, ids }),
          /unavailable/,
        );
        await saveProjectEvent(tx, head, assign);
        await assert.rejects(
          saveProjectEvent(tx, head, assign),
          /Ownership changed/,
        );
        const visit = {
          kind: "consultation",
          ids: [ids[0]],
          interest: "High",
          notes: "Temporary verification",
          due: indiaDate(),
        };
        await saveProjectEvent(tx, head, visit);
        const first = await tx.marketProject.findUniqueOrThrow({
          where: { id: ids[0] },
          include: { events: true },
        });
        assert.equal(first.assigned_to_id, rep.id);
        assert.equal(first.events.length, 2);
        assert.equal(
          first.events
            .find((e) => e.kind === "consultation")
            ?.follow_up?.toISOString()
            .slice(0, 10),
          indiaDate(),
        );
        await saveProjectEvent(tx, head, {
          ...assign,
          ids: [ids[1]],
          owner: null,
          previous: rep.id,
        });
        await saveProjectEvent(tx, head, { ...visit, ids: [ids[1]] });
        assert.equal(
          (await tx.marketProject.findUniqueOrThrow({ where: { id: ids[1] } }))
            .assigned_to_id,
          head.id,
        );
        throw rollback;
      },
      { timeout: 30000, isolationLevel: "Serializable" },
    );
  } catch (e) {
    if (e !== rollback) throw e;
  }
  assert.equal(
    await prisma.marketProject.count({ where: { id: { in: ids } } }),
    0,
  );
  assert.equal(
    await prisma.projectFieldEvent.count({
      where: { project_id: { in: ids } },
    }),
    0,
  );
  console.log(
    "Passed assignment, hold, stale update, consultation, follow-up, release, claim and rollback checks",
  );
}
check().finally(() => prisma.$disconnect());
