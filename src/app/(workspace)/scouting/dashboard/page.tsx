import { FieldRecords } from "@/components/scouting/FieldRecords";
import { requirePageUser } from "@/lib/page-auth";
import { prisma } from "@/lib/prisma";
import { territory } from "@/lib/scouting/territories";
import { eligibleRoles } from "@/lib/scouting/project-board";
import { getLeadFilterForUser } from "@/lib/permissions";
import { ProjectBoard } from "@/components/scouting/ProjectBoard";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ site?: string; pin?: string }>;
}) {
  const user = await requirePageUser();
  const { site, pin } = await searchParams;
  const manual = { active: true, source: "manual", external_key: null };
  const projects = await prisma.marketProject.findMany({
    where: manual,
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      builder_name: true,
      stage: true,
      pin_code: true,
      lat: true,
      lng: true,
      assigned_to_id: true,
      locality: { select: { name: true } },
      _count: {
        select: {
          leads: {
            where: { is_scouted: true, AND: [getLeadFilterForUser(user)] },
          },
        },
      },
    },
  });
  if (!projects.length) return <FieldRecords board />;
  const [people, events, owners] = await Promise.all([
    prisma.user.findMany({
      where: { active: true, role: { in: [...eligibleRoles] } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.projectFieldEvent.findMany({
      where: { kind: "consultation", project: manual },
      distinct: ["project_id"],
      orderBy: { created_at: "desc" },
      select: { project_id: true, interest: true, follow_up: true },
    }),
    prisma.scoutingTerritory.findMany({
      where: { owner: { active: true, role: { in: [...eligibleRoles] } } },
      select: { code: true, owner_id: true },
    }),
  ]);
  const latest = new Map(events.map((e) => [e.project_id, e]));
  return (
    <>
      <FieldRecords board />
      <ProjectBoard
        key={site || pin || "all"}
        initial={site}
        pin={pin}
        people={people}
        userId={user.id}
        role={user.role}
        owners={Object.fromEntries(owners.map((o) => [o.code, o.owner_id]))}
        sites={projects.map((p) => {
          const area = territory(p),
            event = latest.get(p.id);
          return {
            id: p.id,
            name: p.name,
            builder: p.builder_name || "",
            pin: p.pin_code || "",
            locality: p.locality?.name || "",
            lat: p.lat,
            lng: p.lng,
            stage: p.stage,
            code: area?.code ?? "Check location",
            zone: area?.zone ?? "Other",
            owner: p.assigned_to_id,
            contacts: p._count.leads,
            interest: event?.interest,
            due: event?.follow_up?.toISOString().slice(0, 10),
          };
        })}
      />
    </>
  );
}
