import {
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import type { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "./db";
import { normalizeAllergen } from "./rules";
import { UserDietSchema, type PublicUserProfile, type UserDoc } from "./types";

export const AUTH_COOKIE_NAME = "tg_token";
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export const SignupInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(6).max(128),
  address: z.string().trim().min(1).max(200).default("Default Address"),
  city: z.string().trim().min(1).max(60),
  diet: UserDietSchema,
  allergens: z.array(z.string().trim().min(1)).default([]),
  budget: z.number().positive().max(100000),
});

export const LoginInputSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(128),
});

export const ProfileUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  address: z.string().trim().min(1).max(200).optional(),
  city: z.string().trim().min(1).max(60).optional(),
  diet: UserDietSchema.optional(),
  allergens: z.array(z.string().trim().min(1)).optional(),
  budget: z.number().positive().max(100000).optional(),
});

// Matches requirement 3: POST /api/eval/token body.
export const EvalTokenInputSchema = z.object({
  diet: UserDietSchema,
  allergens: z.array(z.string().trim().min(1)).default([]),
  city: z.string().trim().min(1).max(60),
  budget: z.number().positive().max(100000),
});

export function normalizeAllergens(values: string[]): string[] {
  return [...new Set(values.map(normalizeAllergen).filter(Boolean))];
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;

  const expected = Buffer.from(keyHex, "hex");
  const actual = scryptSync(password, salt, expected.length);
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("AUTH_SECRET is missing or too short (need >= 16 chars).");
  }
  return secret;
}

function signPayload(payloadB64: string): string {
  return createHmac("sha256", getAuthSecret())
    .update(payloadB64)
    .digest("base64url");
}

export function signToken(
  userId: string,
  expiresInSeconds: number = TOKEN_TTL_SECONDS,
  nowMs: number = Date.now()
): string {
  const payload = {
    sub: userId,
    exp: Math.floor(nowMs / 1000) + expiresInSeconds,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const signature = signPayload(payloadB64);
  return `${payloadB64}.${signature}`;
}

export function verifyToken(
  token: string,
  nowMs: number = Date.now()
): { userId: string } | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payloadB64, providedSig] = parts;
  if (!payloadB64 || !providedSig) return null;

  const expectedSig = signPayload(payloadB64);
  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (providedBuf.length !== expectedBuf.length) return null;
  if (!timingSafeEqual(providedBuf, expectedBuf)) return null;

  try {
    const payload = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf8")
    ) as { sub?: unknown; exp?: unknown };
    if (typeof payload.sub !== "string" || typeof payload.exp !== "number") {
      return null;
    }
    if (Math.floor(nowMs / 1000) >= payload.exp) return null;
    return { userId: payload.sub };
  } catch {
    return null;
  }
}

export function extractTokenFromRequest(req: Request): string | null {
  const authHeader = req.headers.get("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }

  const cookieHeader = req.headers.get("cookie");
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    if (key === AUTH_COOKIE_NAME) {
      return decodeURIComponent(part.slice(eq + 1).trim());
    }
  }
  return null;
}

export function toPublicUser(user: UserDoc): PublicUserProfile {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    address: user.address,
    city: user.city,
    diet: user.diet,
    allergens: [...user.allergens],
    budget: user.budget,
  };
}

export async function getUserFromRequest(req: Request): Promise<UserDoc | null> {
  const token = extractTokenFromRequest(req);
  if (!token) return null;
  const verified = verifyToken(token);
  if (!verified) return null;

  const db = await getDb();
  const user = await db
    .collection<UserDoc>("users")
    .findOne({ id: verified.userId });
  return user ?? null;
}

export function setAuthCookie(res: NextResponse, token: string): void {
  res.cookies.set(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: TOKEN_TTL_SECONDS,
  });
}

export function clearAuthCookie(res: NextResponse): void {
  res.cookies.set(AUTH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}
