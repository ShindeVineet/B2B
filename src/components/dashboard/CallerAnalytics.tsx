import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getCrmLeadFilter } from "@/lib/permissions";
import type { AuthUser } from "@/lib/auth";
import { callerPeriod, callSummary } from "@/lib/dashboard/personal";
import { todayIndia } from "@/lib/phase5/calendar";

export async function CallerAnalytics({
  user,
  range,
}: {
  user: AuthUser;
  range?: string;
}) {
  const today = todayIndia(),
    { dates, days, start, end } = callerPeriod(range, today);
  const scope = getCrmLeadFilter(user);
  const owned = { AND: [scope], calling_associate_id: user.id };
  const period = { gte: start, lt: end };
  const [logs, consults, assigned, untouched, booked, converted, due] =
    await Promise.all([
      prisma.callLog.findMany({
        where: {
          actor_id: user.id,
          lead: { is_scouted: false },
          created_at: period,
        },
        select: { created_at: true, outcome: true, lead_id: true },
      }),
      prisma.consultation.count({
        where: {
          rep_id: user.id,
          lead: { is_scouted: false },
          created_at: period,
        },
      }),
      prisma.lead.count({ where: owned }),
      prisma.lead.count({
        where: {
          ...owned,
          call_logs: { none: {} },
          consultations: { none: {} },
          partners: { none: { partner_status: "active" } },
        },
      }),
      prisma.lead.count({
        where: {
          ...owned,
          store_visits: {
            some: { status: "scheduled", scheduled_at: { gte: new Date() } },
          },
        },
      }),
      prisma.lead.count({
        where: { ...owned, partners: { some: { partner_status: "active" } } },
      }),
      prisma.followUp.count({
        where: {
          active: true,
          rep_id: user.id,
          due_date: { lte: new Date(today) },
          lead: {
            AND: [scope],
            partners: { none: { partner_status: "active" } },
            status: {
              notIn: ["onboarded", "Closed-Lost", "Closed-Won", "Converted"],
            },
          },
        },
      }),
    ]);
  const { series, total, answered, reached, rate } = callSummary(logs, dates);
  const max = Math.max(1, ...series.map((d) => d.total));
  return (
    <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">My calling performance</h2>
          <p className="text-xs text-slate-500">My CRM activity · India time</p>
        </div>
        <nav
          className="flex rounded-xl bg-slate-100 p-1"
          aria-label="Activity period"
        >
          {[1, 7, 30].map((n) => (
            <Link
              key={n}
              href={"/dashboard?days=" + n}
              aria-current={n === days ? "page" : undefined}
              className="rounded-lg px-3 py-2 text-xs font-semibold aria-[current=page]:bg-white aria-[current=page]:shadow-sm"
            >
              {n === 1 ? "Today" : n + " days"}
            </Link>
          ))}
        </nav>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          ["Calls", total],
          ["Answered", answered],
          ["Answer rate", rate === null ? "—" : rate + "%"],
          ["People reached", reached],
          ["New consultations", consults],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl bg-slate-50 p-3">
            <p className="text-xs text-slate-600">{k}</p>
            <strong className="text-2xl tabular-nums">{v}</strong>
          </div>
        ))}
      </div>
      {days > 1 && (
        <div>
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold">Daily calls</span>
            <span className="text-slate-500">
              <span className="text-orange-700">● Answered</span> · Other
              attempts
            </span>
          </div>
          <div className="flex h-24 items-end gap-1 border-b">
            {series.map((d) => (
              <div
                key={d.date}
                tabIndex={0}
                title={d.date + " · " + d.answered + " answered of " + d.total}
                aria-label={
                  d.date + " · " + d.answered + " answered of " + d.total
                }
                className="flex h-full flex-1 items-end justify-center"
              >
                <div
                  className="relative w-full max-w-12 rounded-t bg-slate-200"
                  style={{ height: (100 * d.total) / max + "%" }}
                >
                  <div
                    className="absolute inset-x-0 bottom-0 rounded-t bg-[#ff4500]"
                    style={{
                      height: (100 * d.answered) / Math.max(1, d.total) + "%",
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-1 flex justify-between text-xs text-slate-500">
            <span>{dates[0]}</span>
            <span>{today}</span>
          </div>
        </div>
      )}
      <div className="border-t pt-4">
        <h3 className="mb-2 text-sm font-semibold">My pipeline now</h3>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <span>{assigned} assigned</span>
          <span>{untouched} uncontacted</span>
          <span>{booked} with upcoming visits</span>
          <span>{converted} active partners</span>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 text-sm font-semibold">
        <Link
          href="/calling"
          className="rounded-lg bg-[#ff4500] px-4 py-2 text-white"
        >
          Open calling queue →
        </Link>
        <a href="#my-callbacks" className="rounded-lg border px-4 py-2">
          {due} callbacks due
        </a>
        <Link href="/lead-operations" className="rounded-lg border px-4 py-2">
          My leads
        </Link>
      </div>
    </section>
  );
}
