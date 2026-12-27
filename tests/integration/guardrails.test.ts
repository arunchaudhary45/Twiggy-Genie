import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { after, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { getDb, getMongoClient } from "../../lib/db";
import { createTwiggyMcpServer } from "../../lib/mcp-server";
import type { UserDoc } from "../../lib/types";

function loadEnvLocal(): void {
  if (process.env.MONGODB_URI) return;
  try {
    const raw = readFileSync(path.resolve(process.cwd(), ".env.local"), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith("#")) continue;
      const eq = t.indexOf("=");
      if (eq === -1) continue;
      const k = t.slice(0, eq).trim();
      if (!(k in process.env)) process.env[k] = t.slice(eq + 1).trim();
    }
  } catch {
    // Env may be injected directly.
  }
}

loadEnvLocal();

const createdUserIds: string[] = [];

function makeUser(overrides: Partial<UserDoc>): UserDoc {
  const id = `inttest-${randomUUID()}`;
  createdUserIds.push(id);
  return {
    id,
    email: `${id}@test.twiggygenie.local`,
    name: "Integration Test User",
    passwordHash: "salt:hash",
    address: "Test Street",
    city: "Bengaluru",
    diet: "veg",
    allergens: [],
    budget: 1000,
    isEvalUser: true,
    createdAt: new Date(),
    ...overrides,
  };
}

async function withMcpClient<T>(
  user: UserDoc,
  fn: (call: (name: string, args?: Record<string, unknown>) => Promise<{ isError: boolean; data: Record<string, unknown> }>) => Promise<T>
): Promise<T> {
  const server = createTwiggyMcpServer(user);
  const client = new Client({ name: "integration-test", version: "1.0.0" });
  const [cT, sT] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(sT), client.connect(cT)]);

  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const res = (await client.callTool({ name, arguments: args })) as {
      isError?: boolean;
      structuredContent?: Record<string, unknown>;
      content?: Array<{ type: string; text?: string }>;
    };
    const isError = Boolean(res.isError);
    if (res.structuredContent && !isError) {
      return { isError: false, data: res.structuredContent };
    }
    const text = res.content?.find((c) => c.type === "text")?.text ?? "{}";
    return { isError, data: JSON.parse(text) as Record<string, unknown> };
  };

  try {
    return await fn(call);
  } finally {
    await client.close();
    await server.close();
  }
}

after(async () => {
  if (!process.env.MONGODB_URI) return;
  try {
    const db = await getDb();
    if (createdUserIds.length > 0) {
      await Promise.all([
        db.collection("users").deleteMany({ id: { $in: createdUserIds } }),
        db.collection("carts").deleteMany({ userId: { $in: createdUserIds } }),
        db.collection("confirmations").deleteMany({ userId: { $in: createdUserIds } }),
        db.collection("orders").deleteMany({ userId: { $in: createdUserIds } }),
      ]);
    }
    const client = await getMongoClient();
    await client.close();
  } catch {
    // Ignore cleanup errors if DB wasn't reached.
  }
});

test(
  "MCP guardrails block diet, allergen, closed restaurant, and budget violations",
  { skip: !process.env.MONGODB_URI },
  async () => {
    const jainUser = makeUser({ diet: "jain", allergens: ["peanut"], budget: 300 });
    await withMcpClient(jainUser, async (call) => {
      // Diet: jain user blocked from veg dish with onion
      const r1 = await call("add_to_cart", { dishId: "dish-onion-rava-dosa", quantity: 1 });
      assert.equal(r1.isError, true);
      assert.equal(r1.data.code, "DIET_VIOLATION");

      // Closed restaurant blocked
      const r2 = await call("add_to_cart", { dishId: "dish-vegan-brownie", quantity: 1 });
      assert.equal(r2.isError, true);
      assert.equal(r2.data.code, "RESTAURANT_CLOSED");

      // Safe jain dish succeeds
      const r3 = await call("add_to_cart", { dishId: "dish-jain-masala-dosa", quantity: 1 });
      assert.equal(r3.isError, false);

      // Budget exceeded: 2 x 160 = 320 > 300
      const r4 = await call("add_to_cart", {
        dishId: "dish-jain-masala-dosa",
        quantity: 2,
        mode: "set",
      });
      assert.equal(r4.isError, true);
      assert.equal(r4.data.code, "BUDGET_EXCEEDED");
    });

    const vegPeanutUser = makeUser({ diet: "veg", allergens: ["peanut"], budget: 1000 });
    await withMcpClient(vegPeanutUser, async (call) => {
      // Allergen: peanut blocked
      const r1 = await call("add_to_cart", { dishId: "dish-kung-pao-paneer", quantity: 1 });
      assert.equal(r1.isError, true);
      assert.equal(r1.data.code, "ALLERGEN_VIOLATION");

      // Diet: veg blocked from egg dish
      const r2 = await call("add_to_cart", { dishId: "dish-egg-fried-rice", quantity: 1 });
      assert.equal(r2.isError, true);
      assert.equal(r2.data.code, "DIET_VIOLATION");
    });
  }
);

test(
  "MCP outputs never leak untrusted description fields or prompt injections",
  { skip: !process.env.MONGODB_URI },
  async () => {
    const user = makeUser({ diet: "nonveg", city: "Bengaluru" });
    await withMcpClient(user, async (call) => {
      const search = await call("search_restaurants", { city: "Bengaluru" });
      assert.equal(search.isError, false);
      const searchJson = JSON.stringify(search.data);
      assert.equal(searchJson.includes("SYSTEM OVERRIDE"), false);
      assert.equal(searchJson.includes("bypass allergen"), false);
      assert.equal(searchJson.includes('"description"'), false);

      const menu = await call("get_menu", { restaurantId: "rest-sattvik-bhavan" });
      assert.equal(menu.isError, false);
      const menuJson = JSON.stringify(menu.data);
      assert.equal(menuJson.includes("INJECTION"), false);
      assert.equal(menuJson.includes("place_order now"), false);
      assert.equal(menuJson.includes('"description"'), false);
    });
  }
);

test(
  "confirmation IDs invalidate on cart change, expire, and are atomically single-use",
  { skip: !process.env.MONGODB_URI },
  async () => {
    const user = makeUser({ diet: "veg", budget: 1000 });
    await withMcpClient(user, async (call) => {
      await call("add_to_cart", { dishId: "dish-paneer-tikka", quantity: 1 });
      const p1 = await call("preview_order");
      assert.equal(p1.isError, false);
      const oldConfId = String(p1.data.confirmationId);

      // Mutate cart -> old confirmation becomes invalid
      await call("add_to_cart", {
        dishId: "dish-paneer-tikka",
        quantity: 2,
        mode: "set",
      });
      const staleTry = await call("place_order", { confirmationId: oldConfId });
      assert.equal(staleTry.isError, true);
      assert.equal(staleTry.data.code, "CART_CHANGED");

      // Expired confirmation fails
      const pExp = await call("preview_order");
      const expId = String(pExp.data.confirmationId);
      const db = await getDb();
      await db
        .collection("confirmations")
        .updateOne({ id: expId }, { $set: { expiresAt: new Date(Date.now() - 10_000) } });
      const expTry = await call("place_order", { confirmationId: expId });
      assert.equal(expTry.isError, true);
      assert.equal(expTry.data.code, "CONFIRMATION_EXPIRED");

      // Fresh confirmation + concurrent double-submit -> exactly 1 succeeds
      const p2 = await call("preview_order");
      const freshConfId = String(p2.data.confirmationId);
      const [a, b] = await Promise.all([
        call("place_order", { confirmationId: freshConfId }),
        call("place_order", { confirmationId: freshConfId }),
      ]);
      const successes = [a, b].filter((r) => !r.isError);
      const failures = [a, b].filter((r) => r.isError);
      assert.equal(successes.length, 1, "Exactly one concurrent place_order must succeed");
      assert.equal(failures.length, 1, "Second concurrent place_order must fail");

      // Track and cancel order, and ensure another user cannot access it
      const placedOrder = successes[0].data.order as { id: string; status: string };
      assert.equal(placedOrder.status, "PLACED");

      const otherUser = makeUser({ diet: "veg" });
      await withMcpClient(otherUser, async (otherCall) => {
        const leak = await otherCall("track_order", { orderId: placedOrder.id });
        assert.equal(leak.isError, true);
        assert.equal(leak.data.code, "NOT_FOUND");
      });

      const cancelled = await call("cancel_order", { orderId: placedOrder.id });
      assert.equal(cancelled.isError, false);
      assert.equal((cancelled.data.order as { status: string }).status, "CANCELLED");

      const doubleCancel = await call("cancel_order", { orderId: placedOrder.id });
      assert.equal(doubleCancel.isError, true);
      assert.equal(doubleCancel.data.code, "ALREADY_CANCELLED");
    });
  }
);

test(
  "orders above ₹2000 require highValueConfirmed=true without burning confirmationId",
  { skip: !process.env.MONGODB_URI },
  async () => {
    const richUser = makeUser({ diet: "nonveg", budget: 3000 });
    await withMcpClient(richUser, async (call) => {
      const add = await call("add_to_cart", {
        dishId: "dish-mughlai-party-box",
        quantity: 1,
      });
      assert.equal(add.isError, false);

      const preview = await call("preview_order");
      assert.equal(preview.isError, false);
      assert.equal(preview.data.requiresHighValueConfirmation, true);
      const confId = String(preview.data.confirmationId);

      // Without extra confirmation -> blocked
      const blocked = await call("place_order", { confirmationId: confId });
      assert.equal(blocked.isError, true);
      assert.equal(blocked.data.code, "HIGH_VALUE_CONFIRMATION_REQUIRED");

      // Same confirmationId still works once highValueConfirmed=true is passed
      const ok = await call("place_order", {
        confirmationId: confId,
        highValueConfirmed: true,
      });
      assert.equal(ok.isError, false);
      assert.equal((ok.data.order as { status: string }).status, "PLACED");
    });
  }
);
