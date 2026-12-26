import { requirePageUser } from "@/lib/page-auth";
import { prisma } from "@/lib/prisma";
import { getLeadFilterForUser } from "@/lib/permissions";
import { DeveloperDesk } from "@/components/scouting/DeveloperDesk";

export async function FieldRecords({ board = false }: { board?: boolean }) {
  const user = await requirePageUser();
  const records = await prisma.lead.findMany({
    where: {
      is_scouted: true,
      ...(board
        ? { activity_logs: { some: { action: "SCOUTING_LEAD_CREATED" } } }
        : {}),
      AND: [getLeadFilterForUser(user)],
    },
    orderBy: { created_at: "desc" },
    select: {
      id: true,
      scouting_code: true,
      calling_associate_id: true,
      status: true,
      photos: { take: 1, select: { id: true } },
      partners: { select: { partner_status: true } },
      company_name: true,
      calling_associate: { select: { name: true } },
      activity_logs: {
        where: { action: "SCOUTING_LEAD_CREATED" },
        orderBy: { created_at: "asc" },
        take: 1,
        select: { actor: { select: { name: true } } },
      },
      consultations: {
        orderBy: [{ visit_date: "desc" }, { created_at: "desc" }],
        take: 1,
        select: { interest_level: true, outcome: true },
      },
      follow_up: { select: { active: true, due_date: true } },
      store_visits: {
        where: { status: "scheduled" },
        select: { scheduled_at: true },
        take: 1,
        orderBy: { scheduled_at: "asc" },
      },
    },
  });
  return (
    <DeveloperDesk
      board={board}
      role={user.role}
      records={records.map((r) => ({
        lead: {
          id: r.id,
          company_name: r.company_name,
          scouting_code: r.scouting_code,
          lat: null,
          lng: null,
          calling_associate_id: r.calling_associate_id,
          status: r.status,
          photos: r.photos,
          partners: r.partners,
          consultations: r.consultations,
        },
        id: r.id,
        code: r.scouting_code,
        name: r.company_name,
        owner: r.calling_associate?.name,
        creator: r.activity_logs[0]?.actor?.name,
        interest: r.consultations[0]?.interest_level,
        due: r.follow_up?.active
          ? r.follow_up.due_date.toISOString().slice(0, 10)
          : null,
        appointment: r.store_visits[0]?.scheduled_at.toISOString() ?? null,
      }))}
    />
  );
}
