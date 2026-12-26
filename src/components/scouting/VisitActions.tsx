"use client";
import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { LeadNavigate } from "@/components/leads/LeadNavigate";
import { LeadHistory } from "@/components/leads/LeadHistory";
import { GroupCreatedToggle } from "@/components/leads/GroupCreatedToggle";
import { LogRevisit } from "@/components/rep/LogRevisit";
import { ScoutingConsultationModal } from "@/components/rep/ScoutingConsultationModal";
import { isWonLead } from "@/lib/leads/interest-bucket";
import type { ScoutingMapLead } from "@/lib/scouting/overlay-types";
import { ScheduleVisitButton } from "@/components/leads/ScheduleVisitButton";
import Link from "next/link";

export type VisitLead = Pick<
  ScoutingMapLead,
  | "id"
  | "company_name"
  | "phone_no"
  | "lead_code"
  | "scouting_code"
  | "calling_associate_id"
  | "status"
  | "lat"
  | "lng"
  | "approximate_location"
  | "photo_urls"
  | "location_verified"
  | "geocode_status"
  | "geocode_source"
  | "partners"
> & {
  consultations?: { outcome?: string | null }[];
  photos?: { id: string }[];
};
export function VisitActions({
  lead,
  saved,
  compact = false,
  initial = false,
}: {
  lead: VisitLead;
  saved: () => void;
  compact?: boolean;
  initial?: boolean;
}) {
  const { user } = useAuth();
  const [open, setOpen] = useState(initial);
  if (!user) return null;
  const repeat = !!lead.consultations?.length;
  const canWrite = user.role !== "analyst" && !isWonLead(lead);
  const canRevisit =
    lead.calling_associate_id === user.id ||
    ["b2b_head", "super_admin"].includes(user.role);
  const needsPhoto = (lead.photo_urls ?? lead.photos)?.length === 0;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      {canWrite && (
        <>
          <button
            type="button"
            className="inline-flex rounded-lg bg-[#ff4500] px-3 py-2 font-semibold text-white"
            onClick={() => setOpen(true)}
          >
            {repeat ? "Log re-consultation" : "Log consultation"}
          </button>
          {compact && <ScheduleVisitButton leadId={lead.id} onSaved={saved} />}
          {open && (
            <ScoutingConsultationModal
              lead={lead}
              repeat={repeat}
              needsPhoto={needsPhoto}
              onClose={() => setOpen(false)}
              onSuccess={saved}
            />
          )}
          {repeat && canRevisit && (
            <LogRevisit leadId={lead.id} scouting onSaved={saved} />
          )}
          {lead.consultations?.[0]?.outcome === "Ready for onboarding" && (
            <Link
              className="text-orange-800 underline"
              href={"/partners?lead_id=" + lead.id}
            >
              Start onboarding
            </Link>
          )}
        </>
      )}
      {!compact && (
        <>
          {!lead.approximate_location && <LeadNavigate lead={lead} />}
          <LeadHistory leadId={lead.id} />
          <GroupCreatedToggle leadId={lead.id} />
        </>
      )}
    </div>
  );
}
