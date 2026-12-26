import { notFound } from "next/navigation";
import { requirePageUser } from "@/lib/page-auth";
import { prisma } from "@/lib/prisma";
import { getLeadFilterForUser } from "@/lib/permissions";
import { LeadJourney } from "@/components/scouting/LeadJourney";

export default async function ScoutingRecord(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ context?: string; open?: string }>;
}) {
  const user = await requirePageUser();
  const { id } = await props.params;
  const exists = await prisma.lead.findFirst({
    where: { id, is_scouted: true, AND: [getLeadFilterForUser(user)] },
    select: { id: true },
  });
  if (!exists) notFound();
  return (
    <main className="workspace-page mx-auto max-w-3xl">
      <LeadJourney
        key={id}
        id={id}
        initial={(await props.searchParams).open === "consultation"}
      />
    </main>
  );
}
