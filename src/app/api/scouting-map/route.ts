import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getLeadFilterForUser } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { failure, RequestError } from "@/lib/phase5/http";
export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser(req); if (!user) throw new RequestError("Unauthorized", 401);
    const pin = req.nextUrl.searchParams.get("pin")?.trim();
    const rows = await prisma.lead.findMany({ where: { is_scouted: true, ...(pin ? { pin_code: pin } : {}), AND: [getLeadFilterForUser(user)] }, orderBy: { created_at: "desc" }, take: 5000, select: { id: true, lead_code: true, scouting_code: true, company_name: true, owner_name: true, phone_no: true, pin_code: true, address: true, lat: true, lng: true, status: true, calling_associate: { select: { name: true } }, store: { select: { name: true } }, consultations: { orderBy: [{ visit_date: "desc" }, { created_at: "desc" }], take: 1, select: { interest_level: true, outcome: true, visit_date: true, responses: true } }, photos: { orderBy: { created_at: "asc" }, take: 5, select: { id: true } }, follow_up: { select: { due_date: true, due_time: true, active: true } }, store_visits: { where: { status: "scheduled" }, orderBy: { scheduled_at: "asc" }, take: 1, select: { scheduled_at: true, store: { select: { name: true } } } } } });
    return NextResponse.json({ leads: rows.filter(row => row.lat != null && row.lng != null).map(row => ({ ...row, photo_urls: row.photos.map(photo => `/api/photos/${photo.id}`) })) });
  } catch (error) { return failure(error); }
}
