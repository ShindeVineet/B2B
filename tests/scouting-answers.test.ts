import test from "node:test";
import assert from "node:assert/strict";
import { scoutingAnswers } from "../src/lib/scouting/answers";
import { parseStoreVisit } from "../src/lib/consultations/store-visit";
const base = {
  project_type: "Home",
  project_size: "2 BHK",
  project_stage: "New",
  requirement_time: "Now",
  current_residential_locality: "Bagalur",
  hotness: "Hot",
  partner_involved: false,
  samples_required: false,
};
test("No sample notes, attribution questions or appointment required", () => {
  assert.deepEqual(
    scoutingAnswers({
      ...base,
      rooms: ["Bed"],
      sample_notes: "hidden",
      social_media_source: "old",
    }),
    base,
  );
  assert.equal(parseStoreVisit(base), null);
  assert.equal(
    parseStoreVisit({
      ...base,
      visit_scheduled: "false",
      visit_store_id: "stale",
    }),
    null,
  );
});
test("Sample requests need notes and preserve them", () => {
  assert.throws(
    () =>
      scoutingAnswers({ ...base, samples_required: true, sample_notes: " " }),
    /samples/,
  );
  assert.equal(
    scoutingAnswers({ ...base, samples_required: true, sample_notes: "Oak" })
      .sample_notes,
    "Oak",
  );
});
test("Booking requires a store and a future time with an offset", () => {
  assert.throws(() => parseStoreVisit({ visit_scheduled: true }), /store/);
  const visit = { visit_scheduled: "true", visit_store_id: "bagalur" };
  assert.throws(
    () =>
      parseStoreVisit({
        ...visit,
        visit_scheduled_at: "2020-01-01T11:00+05:30",
      }),
    /future/,
  );
  assert.equal(
    parseStoreVisit({
      ...visit,
      visit_scheduled_at: "2099-01-01T11:00+05:30",
    })?.scheduled_at.toISOString(),
    "2099-01-01T05:30:00.000Z",
  );
});

import { bookVisit } from "../src/lib/consultations/book-visit";
import type { Prisma } from "@prisma/client";
test("A linked appointment creates one owner reminder on the local India calendar day", async () => {
  const writes: Record<string, unknown> = {};
  const record = (key: string) => async (args: unknown) => {
    writes[key] = args;
    return { id: "appointment" };
  };
  const tx = {
    $queryRaw: async () => [],
    store: { findFirst: async () => ({ id: "bgr" }) },
    storeVisit: { findFirst: async () => null, create: record("visit") },
    followUp: { upsert: record("follow") },
    workflowNotification: { upsert: record("notification") },
    activityLog: { create: record("event") },
  } as unknown as Prisma.TransactionClient;
  const input = {
    store_id: "bgr",
    scheduled_at: new Date("2099-01-02T00:15:00+05:30"),
  };
  await bookVisit(
    tx,
    {
      id: "lead",
      lead_code: "s",
      is_scouted: true,
      calling_associate_id: "owner",
    },
    "staff",
    input,
    "consult",
  );
  assert.deepEqual(writes.visit, {
    data: { ...input, lead_id: "lead", consultation_id: "consult" },
  });
  assert.deepEqual((writes.follow as { update: unknown }).update, {
    rep_id: "owner",
    due_date: new Date("2099-01-02"),
    due_time: "00:15",
    active: true,
  });
  assert.ok(writes.event && writes.notification);
});
