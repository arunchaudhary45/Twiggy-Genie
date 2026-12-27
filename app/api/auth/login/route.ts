import { NextResponse } from "next/server";
import {
  LoginInputSchema,
  setAuthCookie,
  signToken,
  toPublicUser,
  verifyPassword,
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

  const parsed = LoginInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const db = await getDb();
  const user = await db
    .collection<UserDoc>("users")
    .findOne({ email: parsed.data.email });

  if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
    return NextResponse.json(
      { error: "Invalid email or password" },
      { status: 401 }
    );
  }

  const token = signToken(user.id);
  const res = NextResponse.json({ user: toPublicUser(user), token });
  setAuthCookie(res, token);
  return res;
}
