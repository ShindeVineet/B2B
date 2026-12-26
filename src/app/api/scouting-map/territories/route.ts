import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { failure, RequestError } from "@/lib/phase5/http";
import { cells, storeGrid, validTerritory } from "@/lib/scouting/territories";

const eligible = {
  active: true,
  role: {
    in: ["ground_rep", "store_associate"] as (
      "ground_rep" | "store_associate"
    )[],
  },
};
const person = { id: true, name: true, store_id: true, role: true };
const managers = ["b2b_head", "super_admin"];

export async function GET(req: NextRequest) {
  try {
    const user = await getCurrentUser(req);
    if (!user) throw new RequestError("Unauthorized", 401);
    const manage = managers.includes(user.role);
    const assignments = await prisma.scoutingTerritory.findMany({
      where: {
        NOT: { code: { startsWith: "developer/" } },
        owner: { ...eligible, ...(manage ? {} : { id: user.id }) },
      },
      select: { code: true, owner_id: true },
    });
    const people = manage
      ? await prisma.user.findMany({
          where: eligible,
          select: person,
          orderBy: { name: "asc" },
        })
      : [{ id: user.id, name: user.name }];
    return NextResponse.json(
      { assignments, people, manage },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return failure(error);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const user = await getCurrentUser(req);
    if (!user || !managers.includes(user.role))
      throw new RequestError("Head access required", 403);
    const { code, owner_id } = await req.json();
    const store =
      typeof code === "string" && code.includes(":")
        ? await prisma.store.findFirst({
            where: { active: true, id: code.split(":")[0] },
          })
        : null;
    const grid = store ? storeGrid(store) : cells;
    if (
      typeof code !== "string" ||
      !validTerritory(code, grid) ||
      typeof owner_id !== "string"
    )
      throw new RequestError("Choose a subzone and owner");
    const owner = await prisma.user.findFirst({
      where: {
        ...eligible,
        id: owner_id,
        ...(store ? { store_id: store.id } : {}),
      },
      select: person,
    });
    if (!owner) throw new RequestError("Choose an active scout or associate");
    const data = { owner_id: owner.id, assigned_by: user.id };
    await prisma.scoutingTerritory.upsert({
      where: { code },
      create: { code, ...data },
      update: data,
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    return failure(error);
  }
}
