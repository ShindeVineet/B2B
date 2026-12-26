import test from "node:test";
import assert from "node:assert/strict";
import { firstContact } from "../src/lib/scouting/journey";
import { callerPeriod, callSummary } from "../src/lib/dashboard/personal";
import { saveConsultation } from "../src/lib/scouting/save-consultation";
import type { Prisma } from "@prisma/client";
test("First contact ignores unanswered calls and compares calls with consultation dates", () => {
  const missed = { outcome: "Call not picked", created_at: "2026-01-01" };
  assert.equal(firstContact({ call_logs: [missed] }), undefined);
  assert.equal(
    firstContact({
      call_logs: [missed, { outcome: "Call picked", created_at: "2026-01-03" }],
      consultations: [
        { visit_date: "2026-01-04" },
        { visit_date: "2026-01-02" },
      ],
    }),
    "2026-01-02",
  );
});
test("Caller reports use IST midnight and count repeat calls separately from unique leads", () => {
  const { start, end, dates } = callerPeriod("1", "2026-01-02");
  assert.equal(start.toISOString(), "2026-01-01T18:30:00.000Z");
  const picked = { outcome: "Call picked", lead_id: "a", created_at: start };
  const report = callSummary(
    [
      picked,
      picked,
      { ...picked, created_at: end },
      { ...picked, outcome: "Call not picked" },
    ],
    dates,
  );
  assert.equal(report.total, 3);
  assert.equal(report.reached, 1);
  assert.equal(report.answered, 2);
  assert.equal(report.rate, 67);
  assert.equal(callerPeriod("30").dates.length, 30);
  assert.equal(callSummary([], dates).rate, null);
});
test("Incomplete first consultation fails before saving, valid intake creates the consultation, reminder and audit", async () => {
  const writes: string[] = [];
  const record = (model: string) => async () => {
    writes.push(model);
    return { id: "c" };
  };
  const tx = {
    consultation: { create: record("consultation") },
    followUp: { upsert: record("reminder"), updateMany: record("renew") },
    activityLog: { create: record("audit") },
  } as unknown as Prisma.TransactionClient;
  const user = { id: "staff", name: "Staff" },
    lead = {
      id: "lead",
      company_name: "Example",
      lead_code: "LD-1",
      scouting_code: "SLD-1",
      calling_associate_id: user.id,
      is_scouted: true,
      phone_no: null,
    };
  await assert.rejects(saveConsultation(tx, lead, user, {}), /project type/);
  assert.deepEqual(writes, []);
  await saveConsultation(tx, lead, user, {
    project_type: "Home",
    project_size: "Medium",
    project_stage: "Planning",
    requirement_time: "Soon",
    current_residential_locality: "Bagalur",
    hotness: "Hot",
    samples_required: false,
    partner_involved: false,
  });
  assert.deepEqual(writes, ["consultation", "reminder", "renew", "audit"]);
});
