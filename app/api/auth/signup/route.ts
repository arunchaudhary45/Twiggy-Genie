import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  SignupInputSchema,
  hashPassword,
  normalizeAllergens,
  setAuthCookie,
  signToken,
  toPublicUser,
} from "@/lib/auth";
import { getDb } from "@/lib/db";
import type { UserDoc } from "@/lib/types";

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = SignupInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = await getDb();
  const users = db.collection<UserDoc>("users");

  const existing = await users.findOne({ email: parsed.data.email });
  if (existing) {
    return NextResponse.json(
      { error: "Email is already registered" },
      { status: 409 }
    );
  }

  const user: UserDoc = {
    id: `user-${randomUUID()}`,
    email: parsed.data.email,
    name: parsed.data.name,
    passwordHash: hashPassword(parsed.data.password),
    address: parsed.data.address,
    city: parsed.data.city,
    diet: parsed.data.diet,
    allergens: normalizeAllergens(parsed.data.allergens),
    budget: parsed.data.budget,
    createdAt: new Date(),
  };

  await users.insertOne(user);
  const token = signToken(user.id);

  const res = NextResponse.json(
    { user: toPublicUser(user), token },
    { status: 201 }
  );
  setAuthCookie(res, token);
  return res;
}
