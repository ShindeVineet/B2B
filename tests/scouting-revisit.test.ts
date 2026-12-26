import test from "node:test";
import assert from "node:assert/strict";
import type { Consultation, Prisma } from "@prisma/client";
import { saveScoutingRevisit } from "../src/lib/scouting/revisit";
import { todayIndia, addDays } from "../src/lib/phase5/calendar";

const previous = {
  id: "c",
  lead_id: "l",
  notes: "first",
  outcome: "Nurturing required",
  interest_level: "Low",
  responses: { kind: "scouting" },
} as unknown as Consultation;
const manager = { id: "m", name: "Manager" };
function setup() {
  const writes: Record<string, unknown> = {};
  const save = (name: string) => async (args: unknown) => {
    writes[name] = args;
  };
  const tx = {
    consultation: { update: save("visit") },
    activityLog: { create: save("activity") },
    followUp: { upsert: save("schedule"), updateMany: save("close") },
  } as unknown as Prisma.TransactionClient;
  return { tx, writes };
}
test("Scheduling preserves the current consultation and assigns the reminder to the owner", async () => {
  const { tx, writes } = setup(),
    date = addDays(todayIndia(), 2);
  await saveScoutingRevisit(tx, previous, manager, "rep", date, {}, null);
  assert.equal(writes.visit, undefined);
  assert.deepEqual((writes.schedule as { update: unknown }).update, {
    rep_id: "rep",
    due_date: new Date(date),
    due_time: null,
    active: true,
  });
  assert.ok(writes.activity);
});
test("A revisit updates interest and keeps the original scouting answers", async () => {
  const { tx, writes } = setup();
  await saveScoutingRevisit(
    tx,
    previous,
    manager,
    "rep",
    todayIndia(),
    { outcome: "Nurturing required", interest_level: "High", notes: "repeat" },
    addDays(todayIndia(), 3),
  );
  const { data } = writes.visit as {
    data: {
      interest_level: string;
      responses: {
        kind: string;
        original_consultation: { notes: string };
        revisits: { notes: string }[];
      };
    };
  };
  assert.equal(data.interest_level, "High");
  assert.equal(data.responses.kind, "scouting");
  assert.equal(data.responses.original_consultation.notes, "first");
  assert.equal(data.responses.revisits[0].notes, "repeat");
});
test("A decline closes follow-ups even when a date was supplied", async () => {
  const { tx, writes } = setup();
  await saveScoutingRevisit(
    tx,
    previous,
    manager,
    "rep",
    todayIndia(),
    { outcome: "Not interested" },
    addDays(todayIndia(), 2),
  );
  assert.ok(writes.close);
  assert.equal(writes.schedule, undefined);
  assert.equal(
    (writes.visit as { data: { interest_level: string } }).data.interest_level,
    "Not Interested",
  );
});
