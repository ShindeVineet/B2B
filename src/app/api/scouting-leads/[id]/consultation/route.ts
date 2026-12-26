import { SCOUTING_OPTIONS } from "@/lib/scouting/options";
import { flow } from "@/lib/scouting/territories";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { saveConsultation } from "@/lib/scouting/save-consultation";
import { parseStoreVisit } from "@/lib/consultations/store-visit";
import {
  getLeadEditFilterForUser,
  getLeadFilterForUser,
} from "@/lib/permissions";
import { failure, RequestError } from "@/lib/phase5/http";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getCurrentUser(req);
    if (!user) throw new RequestError("Unauthorized", 401);
    if (user.role === "analyst") throw new RequestError("Read only", 403);
    const { id } = await params;
    const lead = await prisma.lead.findFirst({
      where: { id, is_scouted: true, AND: [getLeadFilterForUser(user)] },
      select: {
        id: true,
        lead_code: true,
        is_scouted: true,
        calling_associate_id: true,
        company_name: true,
        phone_no: true,
        scouting_code: true,
      },
    });
    if (!lead) throw new RequestError("Scouting lead not found", 404);
    const body = await req.json();

    const appointment = parseStoreVisit(body);
    if (
      appointment &&
      user.role !== "ground_rep" &&
      !(await prisma.lead.findFirst({
        where: { id, AND: [getLeadEditFilterForUser(user)] },
        select: { id: true },
      }))
    )
      throw new RequestError("You cannot schedule visits for this lead", 403);
    const photoCount = await prisma.photoAsset.count({
      where: { lead_id: id },
    });
    if (!photoCount)
      throw new RequestError("A site photo is required before consultation");
    const consultation = await prisma.$transaction((tx) =>
      saveConsultation(tx, lead, user, body),
    );
    return NextResponse.json({ success: true, consultation }, { status: 201 });
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getCurrentUser(req);
    if (!user || user.role === "analyst")
      throw new RequestError("Write access required", 403);
    const { id } = await params;
    const body = await req.json();
    const { consultation_id, interest, stage, notes, source } = body;
    if (
      !["High", "Medium", "Low"].includes(interest) ||
      !SCOUTING_OPTIONS.projectStages.some((value) => value === stage) ||
      typeof notes !== "string" ||
      notes.length > 4000 ||
      typeof source !== "string" ||
      source.length > 2000 ||
      (source &&
        (!URL.canParse(source) || new URL(source).protocol !== "https:"))
    ) {
      throw new RequestError(
        "Check interest, project stage, notes and HTTPS source",
      );
    }
    await prisma.$transaction(
      async (tx) => {
        const lead = await tx.lead.findFirst({
          where: { id, is_scouted: true, AND: [getLeadFilterForUser(user)] },
          select: {
            calling_associate_id: true,
            consultations: {
              orderBy: [{ visit_date: "desc" }, { created_at: "desc" }],
              take: 1,
            },
          },
        });
        const current = lead?.consultations[0];
        if (!lead || !current || current.id !== consultation_id)
          throw new RequestError(
            "Refresh to edit the latest consultation",
            409,
          );
        if (
          !["b2b_head", "super_admin"].includes(user.role) &&
          user.id !== current.rep_id &&
          user.id !== lead.calling_associate_id
        )
          throw new RequestError(
            "Only the owner, consultant or head can edit this consultation",
            403,
          );
        const previous = current.responses;
        if (
          !previous ||
          typeof previous !== "object" ||
          Array.isArray(previous) ||
          previous.kind !== "scouting"
        )
          throw new RequestError(
            "Only scouting consultations can be edited here",
          );
        if (
          flow(current.interest_level).level !== interest &&
          body.confirmed !== true
        )
          throw new RequestError(
            "Confirm interest with the customer before changing it",
          );
        const responses = {
          ...previous,
          project_stage: stage,
          additional_notes: notes,
          research_url: source,
          hotness:
            interest === "High"
              ? "Hot"
              : interest === "Medium"
                ? "Warm"
                : "Cold",
        };
        await tx.consultation.update({
          where: { id: current.id },
          data: {
            interest_level: interest,
            notes,
            responses,
          },
        });
        await tx.activityLog.create({
          data: {
            lead_id: id,
            actor_id: user.id,
            action: "SCOUTING_CONSULTATION_EDITED",
            old_value: JSON.stringify({
              consultation_id,
              interest: current.interest_level,
              notes: current.notes,
              responses: previous,
            }),
            new_value: JSON.stringify({
              consultation_id,
              interest,
              stage,
              notes,
              source,
            }),
          },
        });
      },
      { isolationLevel: "Serializable" },
    );
    return NextResponse.json({ success: true });
  } catch (error) {
    return failure(error);
  }
}
