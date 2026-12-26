import { addDays, todayIndia } from "@/lib/phase5/calendar";
export function callerPeriod(range?: string, today = todayIndia()) {
  const days = range === "30" ? 30 : range === "1" ? 1 : 7;
  const dates = Array.from({ length: days }, (_, i) =>
    addDays(today, i + 1 - days),
  );
  return {
    days,
    dates,
    start: new Date(dates[0] + "T00:00:00+05:30"),
    end: new Date(addDays(today, 1) + "T00:00:00+05:30"),
  };
}
export function callSummary(
  calls: { outcome: string; lead_id: string; created_at: Date }[],
  dates: string[],
) {
  const series = dates.map((date) => ({ date, total: 0, answered: 0 }));
  const byDay = new Map(series.map((day) => [day.date, day]));
  const reached = new Set<string>();
  for (const call of calls) {
    const day = byDay.get(
      new Date(call.created_at.getTime() + 330 * 60000)
        .toISOString()
        .slice(0, 10),
    );
    if (!day) continue;
    day.total++;
    if (call.outcome === "Call picked") {
      day.answered++;
      reached.add(call.lead_id);
    }
  }
  const total = series.reduce((n, d) => n + d.total, 0),
    answered = series.reduce((n, d) => n + d.answered, 0);
  return {
    series,
    total,
    answered,
    reached: reached.size,
    rate: total ? Math.round((100 * answered) / total) : null,
  };
}
