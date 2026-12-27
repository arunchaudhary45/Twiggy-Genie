import { NextResponse } from "next/server";
import {
  ProfileUpdateSchema,
  getUserFromRequest,
  normalizeAllergens,
  toPublicUser,
} from "@/lib/auth";
import { getDb } from "@/lib/db";
import type { UserDoc } from "@/lib/types";

export async function GET(req: Request) {
  const user = await getUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ user: toPublicUser(user) });
}

export async function PATCH(req: Request) {
  const user = await getUserFromRequest(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = ProfileUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const updates: Partial<UserDoc> = {};
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.address !== undefined) updates.address = parsed.data.address;
  if (parsed.data.city !== undefined) updates.city = parsed.data.city;
  if (parsed.data.diet !== undefined) updates.diet = parsed.data.diet;
  if (parsed.data.budget !== undefined) updates.budget = parsed.data.budget;
  if (parsed.data.allergens !== undefined) {
    updates.allergens = normalizeAllergens(parsed.data.allergens);
  }

  const db = await getDb();
  const users = db.collection<UserDoc>("users");
  if (Object.keys(updates).length > 0) {
    await users.updateOne({ id: user.id }, { $set: updates });
  }
  const updated = await users.findOne({ id: user.id });
  return NextResponse.json({ user: toPublicUser(updated ?? user) });
}
