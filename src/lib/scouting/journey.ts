export function firstContact(record: {
  consultations?: { visit_date?: string | null; outcome?: string | null }[];
  call_logs: { outcome: string; created_at: string }[];
}) {
  return [
    ...(record.consultations ?? [])
      .filter((c) => c.outcome !== "Call not picked")
      .map((c) => c.visit_date),
    ...record.call_logs
      .filter((c) => c.outcome === "Call picked")
      .map((c) => c.created_at),
  ]
    .filter((s): s is string => !!s && Number.isFinite(Date.parse(s)))
    .sort((a, b) => Date.parse(a) - Date.parse(b))[0];
}
