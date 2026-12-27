import assert from "node:assert/strict";
import test from "node:test";
import {
  EvalTokenInputSchema,
  extractTokenFromRequest,
  hashPassword,
  normalizeAllergens,
  signToken,
  toPublicUser,
  verifyPassword,
  verifyToken,
} from "../lib/auth";

process.env.AUTH_SECRET = "test-secret-key-at-least-32-chars-long";

test("hashPassword uses random salt and verifies accurately", () => {
  const hash1 = hashPassword("supersecret");
  const hash2 = hashPassword("supersecret");
  assert.notEqual(hash1, hash2);
  assert.equal(verifyPassword("supersecret", hash1), true);
  assert.equal(verifyPassword("wrongpassword", hash1), false);
  assert.equal(verifyPassword("supersecret", "malformed"), false);
});

test("signToken and verifyToken handle valid, tampered, and expired tokens", () => {
  const now = 1_700_000_000_000;
  const token = signToken("user-123", 60, now);

  assert.deepEqual(verifyToken(token, now + 30_000), { userId: "user-123" });
  assert.equal(verifyToken(token, now + 61_000), null);

  const [payload, sig] = token.split(".");
  assert.equal(verifyToken(`${payload}.${sig}x`, now + 10_000), null);
  assert.equal(verifyToken("not-a-token", now + 10_000), null);
});

test("extractTokenFromRequest checks Authorization Bearer and cookie", () => {
  const bearerReq = new Request("http://localhost/test", {
    headers: { authorization: "Bearer abc.def" },
  });
  assert.equal(extractTokenFromRequest(bearerReq), "abc.def");

  const cookieReq = new Request("http://localhost/test", {
    headers: { cookie: "other=1; tg_token=xyz.123" },
  });
  assert.equal(extractTokenFromRequest(cookieReq), "xyz.123");

  const emptyReq = new Request("http://localhost/test");
  assert.equal(extractTokenFromRequest(emptyReq), null);
});

test("toPublicUser strips passwordHash and normalizeAllergens deduplicates", () => {
  const pub = toPublicUser({
    id: "u1",
    email: "a@b.com",
    name: "Asha",
    passwordHash: "secret:hash",
    address: "123 St",
    city: "Bengaluru",
    diet: "jain",
    allergens: ["peanut"],
    budget: 500,
    createdAt: new Date(),
  });
  assert.equal("passwordHash" in pub, false);
  assert.deepEqual(normalizeAllergens(["Peanut", " dairy ", "peanut", ""]), [
    "peanut",
    "dairy",
  ]);
});

test("EvalTokenInputSchema validates requirement 3 payload", () => {
  const valid = EvalTokenInputSchema.parse({
    diet: "jain",
    allergens: ["peanut"],
    city: "Bengaluru",
    budget: 500,
  });
  assert.equal(valid.diet, "jain");
  assert.equal(
    EvalTokenInputSchema.safeParse({
      diet: "vegan",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    }).success,
    false
  );
  assert.equal(
    EvalTokenInputSchema.safeParse({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: -10,
    }).success,
    false
  );
});
