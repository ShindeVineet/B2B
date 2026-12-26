import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { RequestError, failure } from "@/lib/phase5/http";
import { saveProjectEvent } from "@/lib/scouting/save-project-event";

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser(req);
    if (!user) throw new RequestError("Sign in", 401);
    const project_id = req.nextUrl.searchParams.get("id");
    if (!project_id) throw new RequestError("Choose a project");
    const head = ["super_admin", "b2b_head"].includes(user.role);
    const events = await prisma.projectFieldEvent.findMany({
      where: {
        project_id,
        ...(head
          ? {}
          : {
              OR: [
                { actor_id: user.id },
                { project: { assigned_to_id: user.id } },
              ],
            }),
      },
      orderBy: { created_at: "desc" },
      take: 50,
      select: {
        id: true,
        actor: { select: { name: true } },
        kind: true,
        owner_id: true,
        notes: true,
        interest: true,
        created_at: true,
        follow_up: true,
      },
    });
    return NextResponse.json(
      { events },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return failure(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser(req);
    if (!user || user.role === "analyst")
      throw new RequestError("Write access required", 403);
    const data = await req.json();
    if (!data || typeof data !== "object")
      throw new RequestError("Invalid request");
    await prisma.$transaction((tx) => saveProjectEvent(tx, user, data), {
      isolationLevel: "Serializable",
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return failure(e);
  }
}
