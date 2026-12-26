import Link from "next/link";
import { prisma } from "@/lib/prisma";
import type { AuthUser } from "@/lib/auth";
import { getLeadFilterForUser } from "@/lib/permissions";
import { cells, territory } from "@/lib/scouting/territories";
import { todayIndia } from "@/lib/phase5/calendar";
export async function MyAreas({ user }: { user: AuthUser }) {
  if (!["ground_rep", "store_associate"].includes(user.role)) return null;
  const assigned = await prisma.scoutingTerritory.findMany({
    where: { owner_id: user.id, code: { in: cells.map((c) => c.code) } },
    select: { code: true },
  });
  const areas = cells.filter((c) => assigned.some((a) => a.code === c.code));
  if (!areas.length)
    return (
      <Link
        href="/scouting/map"
        className="block rounded-xl border bg-white p-4 text-sm"
      >
        No scouting subzones assigned yet · View Bengaluru map →
      </Link>
    );
  const leads = await prisma.lead.findMany({
    where: {
      is_scouted: true,
      AND: [getLeadFilterForUser(user)],
      lat: { not: null },
      lng: { not: null },
    },
    select: {
      lat: true,
      lng: true,
      follow_up: { select: { active: true, due_date: true, rep_id: true } },
    },
  });
  const today = new Date(todayIndia());
  const rows = areas
    .map((a) => {
      const sites = leads.filter((l) => territory(l)?.code === a.code);
      return {
        ...a,
        total: sites.length,
        due: sites.filter(
          (l) =>
            l.follow_up?.active &&
            l.follow_up.rep_id === user.id &&
            l.follow_up.due_date <= today,
        ).length,
      };
    })
    .sort((a, b) => b.due - a.due || b.total - a.total);
  return (
    <section className="my-4 space-y-3 rounded-2xl border bg-white p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">My scouting areas · {rows.length}</h2>
        <Link
          href="/scouting/map"
          className="text-xs font-semibold text-orange-800"
        >
          All zones →
        </Link>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((a) => (
          <Link
            key={a.code}
            href={"/scouting/map?area=" + encodeURIComponent(a.code)}
            className="rounded-xl border border-l-4 p-3 hover:bg-orange-50"
            style={{ borderLeftColor: a.color }}
          >
            <p className="text-xs font-medium text-slate-500">
              {a.zone} · {a.code}
            </p>
            <h3 className="my-1 text-sm font-semibold">{a.name}</h3>
            <p className="text-xs">
              {a.total} accessible site pins · {a.due} callbacks due
            </p>
            <p className="mt-3 text-xs font-semibold text-orange-800">
              View area on map →
            </p>
          </Link>
        ))}
      </div>
    </section>
  );
}
