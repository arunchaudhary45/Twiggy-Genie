import { randomBytes, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  EvalTokenInputSchema,
  hashPassword,
  normalizeAllergens,
  signToken,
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

  const parsed = EvalTokenInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const userId = `eval-${randomUUID()}`;
  const user: UserDoc = {
    id: userId,
    email: `${userId}@eval.twiggygenie.local`,
    name: "Eval User",
    passwordHash: hashPassword(randomBytes(24).toString("hex")),
    address: `Eval Address, ${parsed.data.city}`,
    city: parsed.data.city,
    diet: parsed.data.diet,
    allergens: normalizeAllergens(parsed.data.allergens),
    budget: parsed.data.budget,
    isEvalUser: true,
    createdAt: new Date(),
  };

  const db = await getDb();
  await db.collection<UserDoc>("users").insertOne(user);

  const token = signToken(user.id);
  return NextResponse.json({ token }, { status: 201 });
}
