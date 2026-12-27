import assert from "node:assert/strict";
import test from "node:test";
import {
  CommerceError,
  assertItemAllowedForUser,
  computeCartHash,
  computeCartTotal,
  toCartView,
} from "../lib/commerce";
import type { CartItem } from "../lib/types";

const openRest = {
  name: "Spice Garden",
  isOpen: true,
  openHourIst: 0,
  closeHourIst: 24,
};

const closedRest = {
  name: "Golden Crust Bakery",
  isOpen: false,
  openHourIst: 8,
  closeHourIst: 21,
};

test("assertItemAllowedForUser blocks closed restaurants", () => {
  assert.throws(
    () =>
      assertItemAllowedForUser(
        { diet: "nonveg", allergens: [] },
        closedRest,
        { name: "Brownie", diet: "veg", allergens: [] }
      ),
    (err: unknown) => err instanceof CommerceError && err.code === "RESTAURANT_CLOSED"
  );
});

test("assertItemAllowedForUser enforces jain, veg, and eggetarian diet rules", () => {
  assert.throws(
    () =>
      assertItemAllowedForUser(
        { diet: "jain", allergens: [] },
        openRest,
        { name: "Onion Rava Dosa", diet: "veg", allergens: [] }
      ),
    (err: unknown) => err instanceof CommerceError && err.code === "DIET_VIOLATION"
  );

  assert.throws(
    () =>
      assertItemAllowedForUser(
        { diet: "veg", allergens: [] },
        openRest,
        { name: "Egg Fried Rice", diet: "egg", allergens: [] }
      ),
    (err: unknown) => err instanceof CommerceError && err.code === "DIET_VIOLATION"
  );

  assert.doesNotThrow(() =>
    assertItemAllowedForUser(
      { diet: "eggetarian", allergens: [] },
      openRest,
      { name: "Egg Fried Rice", diet: "egg", allergens: [] }
    )
  );
});

test("assertItemAllowedForUser blocks allergens case-insensitively", () => {
  assert.throws(
    () =>
      assertItemAllowedForUser(
        { diet: "veg", allergens: ["Peanut"] },
        openRest,
        { name: "Kung Pao Paneer", diet: "veg", allergens: ["peanut", "soy"] }
      ),
    (err: unknown) => err instanceof CommerceError && err.code === "ALLERGEN_VIOLATION"
  );
});

test("computeCartHash changes when items or quantities change", () => {
  const base: CartItem[] = [
    {
      dishId: "d1",
      name: "Dosa",
      restaurantId: "r1",
      restaurantName: "R1",
      unitPrice: 150,
      quantity: 1,
      diet: "jain",
      allergens: [],
    },
  ];
  const qty2: CartItem[] = [{ ...base[0], quantity: 2 }];

  assert.equal(computeCartHash("r1", base), computeCartHash("r1", [...base]));
  assert.notEqual(computeCartHash("r1", base), computeCartHash("r1", qty2));
  assert.equal(computeCartTotal(qty2), 300);
});

test("toCartView flags high-value confirmation strictly above ₹2000", () => {
  const item: CartItem = {
    dishId: "d1",
    name: "Combo",
    restaurantId: "r1",
    restaurantName: "R1",
    unitPrice: 1000,
    quantity: 2,
    diet: "veg",
    allergens: [],
  };

  assert.equal(
    toCartView("u1", {
      userId: "u1",
      restaurantId: "r1",
      restaurantName: "R1",
      items: [item],
      version: 1,
      updatedAt: new Date(),
    }).requiresHighValueConfirmation,
    false
  );

  assert.equal(
    toCartView("u1", {
      userId: "u1",
      restaurantId: "r1",
      restaurantName: "R1",
      items: [{ ...item, unitPrice: 1001 }],
      version: 1,
      updatedAt: new Date(),
    }).requiresHighValueConfirmation,
    true
  );
});
