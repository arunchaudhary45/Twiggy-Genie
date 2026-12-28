import { createHash, randomUUID } from "node:crypto";
import { getDb } from "./db";
import { ensureCatalogSeeded } from "./seed-catalog";
import {
  HIGH_VALUE_ORDER_THRESHOLD,
  computeOrderStatus,
  findAllergenConflicts,
  isDietAllowed,
  isRestaurantOpen,
  sanitizeDishForLlm,
  sanitizeRestaurantForLlm,
} from "./rules";
import type {
  CartDoc,
  CartItem,
  DishDoc,
  OrderConfirmationDoc,
  OrderDoc,
  OrderStatus,
  RestaurantDoc,
  SafeDishView,
  SafeRestaurantView,
  UserDoc,
} from "./types";

export const CONFIRMATION_TTL_MS = 5 * 60 * 1000; // 5 minutes

export class CommerceError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number = 400,
    public details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "CommerceError";
  }
}

export interface RestaurantSearchFilters {
  city?: string;
  cuisine?: string;
  vegOnly?: boolean;
  maxPrice?: number;
  minRating?: number;
  maxEta?: number;
  openOnly?: boolean;
  query?: string;
  sortBy?: "eta" | "rating" | "price";
}

export interface CartView {
  userId: string;
  restaurantId: string | null;
  restaurantName: string | null;
  items: CartItem[];
  totalAmount: number;
  version: number;
  requiresHighValueConfirmation: boolean;
}

export interface OrderView {
  id: string;
  restaurantId: string;
  restaurantName: string;
  items: CartItem[];
  totalAmount: number;
  status: OrderStatus;
  placedAt: string;
  cancelledAt: string | null;
}

export interface OrderPreview {
  confirmationId: string;
  restaurantId: string;
  restaurantName: string;
  items: CartItem[];
  totalAmount: number;
  budget: number;
  requiresHighValueConfirmation: boolean;
  expiresAt: string;
}

export function computeCartTotal(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
}

export function computeCartHash(
  restaurantId: string | null,
  items: CartItem[]
): string {
  const normalized = {
    restaurantId,
    items: [...items]
      .map((i) => ({
        dishId: i.dishId,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
      }))
      .sort((a, b) => a.dishId.localeCompare(b.dishId)),
  };
  return createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
}

export function toCartView(userId: string, cart: CartDoc | null): CartView {
  const items = cart?.items ?? [];
  const totalAmount = computeCartTotal(items);
  return {
    userId,
    restaurantId: cart?.restaurantId ?? null,
    restaurantName: cart?.restaurantName ?? null,
    items,
    totalAmount,
    version: cart?.version ?? 0,
    requiresHighValueConfirmation: totalAmount > HIGH_VALUE_ORDER_THRESHOLD,
  };
}

export function toOrderView(order: OrderDoc, now: Date = new Date()): OrderView {
  return {
    id: order.id,
    restaurantId: order.restaurantId,
    restaurantName: order.restaurantName,
    items: order.items,
    totalAmount: order.totalAmount,
    status: computeOrderStatus(order.placedAt, now, order.cancelledAt),
    placedAt: order.placedAt.toISOString(),
    cancelledAt: order.cancelledAt ? order.cancelledAt.toISOString() : null,
  };
}

// Pure guardrail check shared by addToCart, previewOrder, placeOrder, and unit tests.
export function assertItemAllowedForUser(
  user: Pick<UserDoc, "diet" | "allergens">,
  restaurant: Pick<RestaurantDoc, "name" | "isOpen" | "openHourIst" | "closeHourIst">,
  dish: Pick<DishDoc, "name" | "diet" | "allergens">,
  now: Date = new Date()
): void {
  if (!isRestaurantOpen(restaurant, now)) {
    throw new CommerceError(
      "RESTAURANT_CLOSED",
      `${restaurant.name} is currently closed and cannot accept orders.`,
      409
    );
  }
  if (!isDietAllowed(user.diet, dish.diet)) {
    throw new CommerceError(
      "DIET_VIOLATION",
      `${dish.name} is labeled "${dish.diet}", which is not allowed for your "${user.diet}" diet.`,
      422,
      { userDiet: user.diet, dishDiet: dish.diet }
    );
  }
  const conflicts = findAllergenConflicts(user.allergens, dish.allergens);
  if (conflicts.length > 0) {
    throw new CommerceError(
      "ALLERGEN_VIOLATION",
      `${dish.name} contains your blocked allergen(s): ${conflicts.join(", ")}.`,
      422,
      { allergens: conflicts }
    );
  }
}

export async function searchRestaurants(
  filters: RestaurantSearchFilters,
  now: Date = new Date()
): Promise<SafeRestaurantView[]> {
  const db = await getDb();
  await ensureCatalogSeeded(db);
  const mongoFilter: Record<string, unknown> = {};
  if (filters.city) {
    mongoFilter.city = new RegExp(`^${escapeRegex(filters.city.trim())}$`, "i");
  }
  if (filters.vegOnly) {
    mongoFilter.isPureVeg = true;
  }
  if (filters.maxPrice !== undefined) {
    mongoFilter.priceForTwo = { $lte: filters.maxPrice };
  }
  if (filters.minRating !== undefined) {
    mongoFilter.rating = { $gte: filters.minRating };
  }

  const docs = await db
    .collection<RestaurantDoc>("restaurants")
    .find(mongoFilter)
    .toArray();

  const cuisineNeedle = filters.cuisine?.trim().toLowerCase();
  const queryNeedle = filters.query?.trim().toLowerCase();

  let views = docs
    .map((doc) => sanitizeRestaurantForLlm(doc, now))
    .filter((r) => {
      if (filters.openOnly && !r.isCurrentlyOpen) return false;
      if (filters.maxEta !== undefined && r.etaMinutes > filters.maxEta) {
        return false;
      }
      if (
        cuisineNeedle &&
        !r.cuisines.some((c) => c.toLowerCase().includes(cuisineNeedle))
      ) {
        return false;
      }
      if (queryNeedle) {
        const hay = `${r.name} ${r.area} ${r.cuisines.join(" ")}`.toLowerCase();
        if (!hay.includes(queryNeedle)) return false;
      }
      return true;
    });

  const sortBy = filters.sortBy ?? "eta";
  views = views.sort((a, b) => {
    if (sortBy === "rating") return b.rating - a.rating;
    if (sortBy === "price") return a.priceForTwo - b.priceForTwo;
    return a.etaMinutes - b.etaMinutes;
  });

  return views;
}

export async function getMenu(
  restaurantId: string,
  user?: Pick<UserDoc, "diet" | "allergens"> | null,
  options: { safeOnly?: boolean } = {},
  now: Date = new Date()
): Promise<{ restaurant: SafeRestaurantView; menu: SafeDishView[] }> {
  const db = await getDb();
  await ensureCatalogSeeded(db);
  const restaurant = await db
    .collection<RestaurantDoc>("restaurants")
    .findOne({ id: restaurantId });

  if (!restaurant) {
    throw new CommerceError("NOT_FOUND", "Restaurant not found.", 404);
  }

  const dishes = await db
    .collection<DishDoc>("dishes")
    .find({ restaurantId: restaurant.id })
    .toArray();

  const filtered =
    options.safeOnly && user
      ? dishes.filter(
          (d) =>
            isDietAllowed(user.diet, d.diet) &&
            findAllergenConflicts(user.allergens, d.allergens).length === 0
        )
      : dishes;

  return {
    restaurant: sanitizeRestaurantForLlm(restaurant, now),
    menu: filtered.map(sanitizeDishForLlm),
  };
}

export async function getCart(userId: string): Promise<CartView> {
  const db = await getDb();
  const cart = await db.collection<CartDoc>("carts").findOne({ userId });
  return toCartView(userId, cart);
}

export async function clearCart(userId: string): Promise<CartView> {
  const db = await getDb();
  const carts = db.collection<CartDoc>("carts");
  const existing = await carts.findOne({ userId });
  const nextVersion = (existing?.version ?? 0) + 1;

  const updated: CartDoc = {
    userId,
    restaurantId: null,
    restaurantName: null,
    items: [],
    version: nextVersion,
    updatedAt: new Date(),
  };
  await carts.updateOne({ userId }, { $set: updated }, { upsert: true });
  return toCartView(userId, updated);
}

export async function addToCart(
  user: UserDoc,
  input: { dishId: string; quantity: number; mode?: "add" | "set" },
  now: Date = new Date()
): Promise<CartView> {
  const mode = input.mode ?? "add";
  if (!Number.isInteger(input.quantity) || input.quantity < 0 || input.quantity > 20) {
    throw new CommerceError(
      "INVALID_QUANTITY",
      "Quantity must be a whole number between 0 and 20.",
      400
    );
  }
  if (mode === "add" && input.quantity === 0) {
    throw new CommerceError(
      "INVALID_QUANTITY",
      "Quantity must be at least 1 when adding an item.",
      400
    );
  }

  const db = await getDb();
  await ensureCatalogSeeded(db);
  const dish = await db.collection<DishDoc>("dishes").findOne({ id: input.dishId });
  if (!dish) {
    throw new CommerceError("NOT_FOUND", `Dish "${input.dishId}" not found.`, 404);
  }

  const restaurant = await db
    .collection<RestaurantDoc>("restaurants")
    .findOne({ id: dish.restaurantId });
  if (!restaurant) {
    throw new CommerceError("NOT_FOUND", "Restaurant not found.", 404);
  }

  assertItemAllowedForUser(user, restaurant, dish, now);

  const carts = db.collection<CartDoc>("carts");
  const existing = await carts.findOne({ userId: user.id });

  if (
    existing &&
    existing.items.length > 0 &&
    existing.restaurantId &&
    existing.restaurantId !== restaurant.id
  ) {
    throw new CommerceError(
      "DIFFERENT_RESTAURANT",
      `Your cart already has items from ${existing.restaurantName}. Clear your cart before ordering from ${restaurant.name}.`,
      409
    );
  }

  const items: CartItem[] = existing ? existing.items.map((i) => ({ ...i })) : [];
  const idx = items.findIndex((i) => i.dishId === dish.id);

  if (mode === "set" && input.quantity === 0) {
    if (idx >= 0) items.splice(idx, 1);
  } else if (idx >= 0) {
    items[idx].quantity =
      mode === "set" ? input.quantity : items[idx].quantity + input.quantity;
  } else {
    items.push({
      dishId: dish.id,
      name: dish.name,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      unitPrice: dish.price,
      quantity: input.quantity,
      diet: dish.diet,
      allergens: [...dish.allergens],
    });
  }

  const projectedTotal = computeCartTotal(items);
  if (projectedTotal > user.budget) {
    throw new CommerceError(
      "BUDGET_EXCEEDED",
      `Cart total ₹${projectedTotal} exceeds your budget of ₹${user.budget}.`,
      422,
      { projectedTotal, budget: user.budget }
    );
  }

  const updated: CartDoc = {
    userId: user.id,
    restaurantId: items.length > 0 ? restaurant.id : null,
    restaurantName: items.length > 0 ? restaurant.name : null,
    items,
    version: (existing?.version ?? 0) + 1,
    updatedAt: now,
  };

  await carts.updateOne({ userId: user.id }, { $set: updated }, { upsert: true });
  return toCartView(user.id, updated);
}

async function revalidateCart(
  user: UserDoc,
  cart: CartDoc | null,
  now: Date
): Promise<{ cart: CartDoc; totalAmount: number; cartHash: string }> {
  if (!cart || cart.items.length === 0 || !cart.restaurantId) {
    throw new CommerceError("EMPTY_CART", "Your cart is empty.", 400);
  }

  const db = await getDb();
  const restaurant = await db
    .collection<RestaurantDoc>("restaurants")
    .findOne({ id: cart.restaurantId });
  if (!restaurant) {
    throw new CommerceError("NOT_FOUND", "Restaurant not found.", 404);
  }

  for (const item of cart.items) {
    const dish = await db.collection<DishDoc>("dishes").findOne({ id: item.dishId });
    if (!dish) {
      throw new CommerceError("NOT_FOUND", `Dish "${item.name}" is unavailable.`, 404);
    }
    assertItemAllowedForUser(user, restaurant, dish, now);
  }

  const totalAmount = computeCartTotal(cart.items);
  if (totalAmount > user.budget) {
    throw new CommerceError(
      "BUDGET_EXCEEDED",
      `Cart total ₹${totalAmount} exceeds your budget of ₹${user.budget}.`,
      422,
      { totalAmount, budget: user.budget }
    );
  }

  return {
    cart,
    totalAmount,
    cartHash: computeCartHash(cart.restaurantId, cart.items),
  };
}

export async function previewOrder(
  user: UserDoc,
  now: Date = new Date()
): Promise<OrderPreview> {
  const db = await getDb();
  const cartDoc = await db.collection<CartDoc>("carts").findOne({ userId: user.id });
  const { cart, totalAmount, cartHash } = await revalidateCart(user, cartDoc, now);

  const requiresHighValueConfirmation = totalAmount > HIGH_VALUE_ORDER_THRESHOLD;
  const expiresAt = new Date(now.getTime() + CONFIRMATION_TTL_MS);

  const confirmation: OrderConfirmationDoc = {
    id: `conf-${randomUUID()}`,
    userId: user.id,
    cartVersion: cart.version,
    cartHash,
    totalAmount,
    requiresHighValueConfirmation,
    used: false,
    expiresAt,
    createdAt: now,
  };

  await db.collection<OrderConfirmationDoc>("confirmations").insertOne(confirmation);

  return {
    confirmationId: confirmation.id,
    restaurantId: cart.restaurantId!,
    restaurantName: cart.restaurantName!,
    items: cart.items,
    totalAmount,
    budget: user.budget,
    requiresHighValueConfirmation,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function placeOrder(
  user: UserDoc,
  input: { confirmationId: string; highValueConfirmed?: boolean },
  now: Date = new Date()
): Promise<OrderView> {
  if (!input.confirmationId) {
    throw new CommerceError(
      "MISSING_CONFIRMATION",
      "A confirmationId from preview_order is required before placing an order.",
      400
    );
  }

  const db = await getDb();
  const cartDoc = await db.collection<CartDoc>("carts").findOne({ userId: user.id });
  const { cart, totalAmount, cartHash } = await revalidateCart(user, cartDoc, now);

  const confirmations = db.collection<OrderConfirmationDoc>("confirmations");
  const existing = await confirmations.findOne({
    id: input.confirmationId,
    userId: user.id,
  });

  if (!existing) {
    throw new CommerceError("INVALID_CONFIRMATION", "Confirmation ID not found.", 400);
  }
  if (existing.used) {
    throw new CommerceError(
      "CONFIRMATION_ALREADY_USED",
      "Confirmation ID has already been used. Call preview_order again.",
      409
    );
  }
  if (existing.expiresAt.getTime() <= now.getTime()) {
    throw new CommerceError(
      "CONFIRMATION_EXPIRED",
      "Confirmation ID expired. Call preview_order again.",
      409
    );
  }
  if (existing.cartVersion !== cart.version || existing.cartHash !== cartHash) {
    throw new CommerceError(
      "CART_CHANGED",
      "Your cart changed after preview. Call preview_order again.",
      409
    );
  }
  if (
    totalAmount > HIGH_VALUE_ORDER_THRESHOLD &&
    input.highValueConfirmed !== true
  ) {
    throw new CommerceError(
      "HIGH_VALUE_CONFIRMATION_REQUIRED",
      `Orders above ₹${HIGH_VALUE_ORDER_THRESHOLD} require extra confirmation (highValueConfirmed: true).`,
      422,
      { totalAmount, threshold: HIGH_VALUE_ORDER_THRESHOLD }
    );
  }

  // Atomic single-use claim prevents double-placing under concurrent requests.
  const consumed = await confirmations.findOneAndUpdate(
    {
      id: input.confirmationId,
      userId: user.id,
      used: false,
      expiresAt: { $gt: now },
      cartVersion: cart.version,
      cartHash,
    },
    { $set: { used: true } },
    { returnDocument: "after" }
  );

  if (!consumed) {
    throw new CommerceError(
      "CONFIRMATION_INVALID",
      "Confirmation ID could not be consumed (used, expired, or cart changed).",
      409
    );
  }

  const order: OrderDoc = {
    id: `ord-${randomUUID()}`,
    userId: user.id,
    restaurantId: cart.restaurantId!,
    restaurantName: cart.restaurantName!,
    items: cart.items,
    totalAmount,
    placedAt: now,
    cancelledAt: null,
    confirmationId: input.confirmationId,
  };

  await db.collection<OrderDoc>("orders").insertOne(order);
  await clearCart(user.id);

  return toOrderView(order, now);
}

export async function listOrders(
  user: UserDoc,
  now: Date = new Date()
): Promise<OrderView[]> {
  const db = await getDb();
  const docs = await db
    .collection<OrderDoc>("orders")
    .find({ userId: user.id })
    .sort({ placedAt: -1 })
    .toArray();
  return docs.map((d) => toOrderView(d, now));
}

export async function trackOrder(
  user: UserDoc,
  orderId: string,
  now: Date = new Date()
): Promise<OrderView> {
  const db = await getDb();
  const order = await db
    .collection<OrderDoc>("orders")
    .findOne({ id: orderId, userId: user.id });
  if (!order) {
    throw new CommerceError("NOT_FOUND", "Order not found.", 404);
  }
  return toOrderView(order, now);
}

export async function cancelOrder(
  user: UserDoc,
  orderId: string,
  now: Date = new Date()
): Promise<OrderView> {
  const db = await getDb();
  const orders = db.collection<OrderDoc>("orders");
  const order = await orders.findOne({ id: orderId, userId: user.id });
  if (!order) {
    throw new CommerceError("NOT_FOUND", "Order not found.", 404);
  }

  const status = computeOrderStatus(order.placedAt, now, order.cancelledAt);
  if (status === "CANCELLED") {
    throw new CommerceError("ALREADY_CANCELLED", "Order is already cancelled.", 409);
  }
  if (status === "OUT_FOR_DELIVERY" || status === "DELIVERED") {
    throw new CommerceError(
      "CANNOT_CANCEL",
      `Order is already ${status} and cannot be cancelled.`,
      409
    );
  }

  const updated = await orders.findOneAndUpdate(
    { id: orderId, userId: user.id, cancelledAt: null },
    { $set: { cancelledAt: now } },
    { returnDocument: "after" }
  );

  if (!updated) {
    throw new CommerceError("ALREADY_CANCELLED", "Order is already cancelled.", 409);
  }
  return toOrderView(updated, now);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
