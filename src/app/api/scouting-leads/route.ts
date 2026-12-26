import { randomUUID } from "node:crypto";
import { saveConsultation } from "@/lib/scouting/save-consultation";
import { scoutingAnswers } from "@/lib/scouting/answers";
import { parseStoreVisit } from "@/lib/consultations/store-visit";
import { imageMime } from "@/lib/consultations/photos";
import { saveStorageFile, deleteStorageFile } from "@/lib/storage/s3";
import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { failure, RequestError } from "@/lib/phase5/http";
import { resolveGoogleMapsLink } from "@/lib/maps-place";
import { SCOUTING_OPTIONS, type ScoutingPayload } from "@/lib/scouting/options";
import { parseLeadPhones } from "@/lib/leads/phones";
import { enrichScoutingMarketContext } from "@/lib/scouting/market";

const text = (value: unknown, label: string, required = true) => {
  if (typeof value !== "string" || (required && !value.trim()))
    throw new RequestError(`${label} is required`);
  if (value.length > 2000) throw new RequestError(`${label} is too long`);
  return value.trim();
};
export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser(req);
    if (!user) throw new RequestError("Unauthorized", 401);
    if (req.nextUrl.searchParams.get("list") === "true") {
      const leads = await prisma.lead.findMany({
        where: {
          is_scouted: true,
          intake_team: "scouting",
          ...(user.role === "b2b_head" || user.role === "super_admin"
            ? {}
            : { calling_associate_id: user.id }),
        },
        select: {
          id: true,
          lead_code: true,
          scouting_code: true,
          company_name: true,
          calling_associate: { select: { id: true, name: true } },
          store: { select: { name: true } },
        },
        orderBy: { created_at: "desc" },
        take: 100,
      });
      return NextResponse.json({ leads });
    }
    const stores =
      user.role === "b2b_head" || user.role === "super_admin"
        ? await prisma.store.findMany({
            where: { active: true },
            select: { id: true, name: true, region: true },
            orderBy: { name: "asc" },
          })
        : user.store_id
          ? await prisma.store.findMany({
              where: { id: user.store_id, active: true },
              select: { id: true, name: true, region: true },
            })
          : [];
    return NextResponse.json({
      options: SCOUTING_OPTIONS,
      stores,
      user: {
        id: user.id,
        name: user.name,
        role: user.role,
        store_id: user.store_id,
      },
    });
  } catch (error) {
    return failure(error);
  }
}
export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser(req);
    if (!user) throw new RequestError("Unauthorized", 401);
    if (user.role === "analyst") throw new RequestError("Read only", 403);
    if (!req.headers.get("content-type")?.includes("multipart/form-data"))
      throw new RequestError(
        "Submit the lead, photo and consultation together",
      );
    if (Number(req.headers.get("content-length") || 0) > 11 * 1024 * 1024)
      throw new RequestError("Photo exceeds 10 MB", 413);
    const form = await req.formData();
    const photo = form.get("site_photo");
    if (
      !(photo instanceof File) ||
      !photo.size ||
      photo.size > 10 * 1024 * 1024
    )
      throw new RequestError("Choose a site photo under 10 MB");
    const bytes = Buffer.from(await photo.arrayBuffer()),
      mime = imageMime(bytes);
    if (!mime) throw new RequestError("Use a JPEG, PNG or WebP image");
    form.delete("site_photo");
    const body = Object.fromEntries(form) as Partial<ScoutingPayload> & {
      market_project_id?: string;
    };
    const consultationInput = {
      ...body,
      ...Object.fromEntries(
        ["samples_required", "partner_involved"].map((k) => [
          k,
          form.get(k) === "Yes" ? true : form.get(k) === "No" ? false : null,
        ]),
      ),
    };
    scoutingAnswers(consultationInput);
    parseStoreVisit(consultationInput);
    const phone = parseLeadPhones([text(body.phone_no, "Phone number")])[0];
    if (!phone || !/^\d{7,15}$/.test(phone.replace(/\D/g, "")))
      throw new RequestError("Enter a valid phone number");
    const duplicate = await prisma.lead.findFirst({
      where: {
        OR: [
          { phone_no: phone },
          { phones: { some: { phone_number: phone } } },
        ],
      },
      select: { id: true },
    });
    if (duplicate)
      throw new RequestError(
        "This phone number is already registered. Ask a manager to check the existing record.",
        409,
      );
    const mapLink = text(body.google_map_link, "Google Maps link");
    const coordinates = await resolveGoogleMapsLink(mapLink);
    const storeId =
      user.role === "b2b_head" || user.role === "super_admin"
        ? text(body.store_id, "Showroom")
        : user.store_id;
    if (!storeId)
      throw new RequestError("Your account is not assigned to a showroom");
    const store = await prisma.store.findFirst({
      where: { id: storeId, active: true },
    });
    if (!store) throw new RequestError("Choose a valid showroom");
    const cleanPin =
      typeof body.pincode === "string" && body.pincode.trim()
        ? body.pincode.trim()
        : null;
    if (cleanPin && !/^[1-9]\d{5}$/.test(cleanPin))
      throw new RequestError("Enter a valid six-digit PIN code");
    const decisionMaker = text(body.decision_maker_name, "Decision maker name");
    const projectName = text(
      body.project_name,
      "Project / Society name",
      false,
    );
    const enrichment = await enrichScoutingMarketContext({
      lat: coordinates?.lat ?? null,
      lng: coordinates?.lng ?? null,
      pinCode: cleanPin,
      marketProjectId:
        typeof body.market_project_id === "string"
          ? body.market_project_id.trim() || null
          : null,
    });
    const filename = randomUUID();
    await saveStorageFile(filename, bytes, mime, "photos");
    const { lead, consultation } = await prisma
      .$transaction(
        async (tx) => {
          if (body.market_project_id) {
            const project = await tx.marketProject.findFirst({
              where: {
                id: body.market_project_id,
                active: true,
                stage: { notIn: ["Withdrawn", "Revoked"] },
              },
            });
            if (!project || project.id !== enrichment.marketProjectId)
              throw new RequestError(
                "This project is unavailable. Refresh the project board.",
                409,
              );
            const assigned = await tx.marketProject.updateMany({
              where: { id: project.id, assigned_to_id: null },
              data: { assigned_to_id: user.id },
            });
            if (assigned.count)
              await tx.projectFieldEvent.create({
                data: {
                  project_id: project.id,
                  actor_id: user.id,
                  owner_id: user.id,
                  kind: "assignment",
                },
              });
          }
          const lead = await tx.lead.create({
            data: {
              company_name: projectName || `${decisionMaker} scouting lead`,
              owner_name: decisionMaker,
              phone_no: phone,
              pin_code: cleanPin,
              google_map_link: mapLink,
              lat: coordinates?.lat ?? null,
              lng: coordinates?.lng ?? null,
              location_verified: !!coordinates,
              geocode_status: coordinates ? "ok" : "mapping_issue",
              geocode_source: coordinates ? "google_link" : null,
              assigned_store_id: store.id,
              calling_associate_id: user.id,
              intake_team: "scouting",
              is_scouted: true,
              lead_source: "Scouting",
              status: "New",
              market_project_id: enrichment.marketProjectId,
              market_context: enrichment.context,
              original_data: {
                kind: "scouting",
                created_by: user.id,
                decision_maker_name: decisionMaker,
                phone_no: phone,
                project_name: projectName || null,
                google_map_link: mapLink,
                pin_code: cleanPin,
                market_context: enrichment.context,
              },
            },
          });
          const updated = await tx.lead.update({
            where: { id: lead.id },
            data: {
              scouting_code: `SLD-${lead.lead_code.replace(/^LD-/, "")}`,
            },
          });
          const asset = await tx.photoAsset.create({
            data: {
              lead_id: updated.id,
              owner_id: user.id,
              filename,
              mime_type: mime,
              size_bytes: photo.size,
            },
          });
          await tx.activityLog.create({
            data: {
              lead_id: lead.id,
              actor_id: user.id,
              action: "SCOUTING_LEAD_CREATED",
              new_value: JSON.stringify({
                photo_asset_id: asset.id,
                geocode_status: updated.geocode_status,
                store_id: store.id,
                owner_id: user.id,
                scouting_code: updated.scouting_code,
                market_project_id: enrichment.marketProjectId,
              }),
            },
          });
          const consultation = await saveConsultation(
            tx,
            updated,
            user,
            consultationInput,
          );
          return { lead: updated, consultation };
        },
        { timeout: 15000 },
      )
      .catch(async (error) => {
        await deleteStorageFile(filename, "photos");
        throw error;
      });
    return NextResponse.json(
      {
        success: true,
        lead,
        consultation,
        next: `/scouting/records/${lead.id}`,
      },
      { status: 201 },
    );
  } catch (error) {
    return failure(error);
  }
}
