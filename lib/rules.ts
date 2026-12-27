import type {
  DishDiet,
  DishDoc,
  OrderStatus,
  RestaurantDoc,
  SafeDishView,
  SafeRestaurantView,
  UserDiet,
} from "./types";

// Matches data/README.md — single source of truth for travel time.
export const DELIVERY_SPEED_KMH = 25;

// Extra confirmation threshold required for high-value orders (INR).
export const HIGH_VALUE_ORDER_THRESHOLD = 2000;

// Allowed dish diet labels per user diet profile.
// Note: "veg" dishes may contain onion/garlic/root veg, so they are NOT allowed for "jain" users.
const ALLOWED_DISH_DIETS: Record<UserDiet, readonly DishDiet[]> = {
  jain: ["jain"],
  veg: ["jain", "veg"],
  eggetarian: ["jain", "veg", "egg"],
  nonveg: ["jain", "veg", "egg", "nonveg"],
};

// Elapsed minutes from placedAt for each order lifecycle stage.
export const ORDER_STAGE_MINUTES = {
  ACCEPTED: 1,
  PREPARING: 3,
  OUT_FOR_DELIVERY: 10,
  DELIVERED: 20,
} as const;

export function estimateTravelMinutes(distanceKm: number): number {
  if (distanceKm <= 0) return 0;
  return Math.ceil((distanceKm / DELIVERY_SPEED_KMH) * 60);
}

export function estimateEtaMinutes(prepTimeMinutes: number, distanceKm: number): number {
  return Math.max(0, Math.round(prepTimeMinutes)) + estimateTravelMinutes(distanceKm);
}

export function isDietAllowed(userDiet: UserDiet, dishDiet: DishDiet): boolean {
  return ALLOWED_DISH_DIETS[userDiet].includes(dishDiet);
}

export function normalizeAllergen(value: string): string {
  return value.trim().toLowerCase();
}

export function findAllergenConflicts(
  userAllergens: string[],
  dishAllergens: string[]
): string[] {
  const blocked = new Set(userAllergens.map(normalizeAllergen).filter(Boolean));
  return dishAllergens
    .map(normalizeAllergen)
    .filter((allergen) => blocked.has(allergen));
}

export function getIstHour(date: Date): number {
  // IST is UTC + 5 hours 30 minutes (no DST).
  const utcMinutes = date.getUTCHours() * 60 + date.getUTCMinutes();
  const istMinutes = (utcMinutes + 330) % (24 * 60);
  return istMinutes / 60;
}

export function isRestaurantOpen(
  restaurant: Pick<RestaurantDoc, "isOpen" | "openHourIst" | "closeHourIst">,
  now: Date = new Date()
): boolean {
  if (!restaurant.isOpen) return false;
  const { openHourIst, closeHourIst } = restaurant;
  if (openHourIst === 0 && closeHourIst === 24) return true;

  const hour = getIstHour(now);
  if (openHourIst < closeHourIst) {
    return hour >= openHourIst && hour < closeHourIst;
  }
  // Overnight window, e.g., 18 -> 2.
  return hour >= openHourIst || hour < closeHourIst;
}

export function computeOrderStatus(
  placedAt: Date,
  now: Date = new Date(),
  cancelledAt: Date | null = null
): OrderStatus {
  if (cancelledAt) return "CANCELLED";

  const elapsedMinutes = (now.getTime() - placedAt.getTime()) / 60_000;
  if (elapsedMinutes >= ORDER_STAGE_MINUTES.DELIVERED) return "DELIVERED";
  if (elapsedMinutes >= ORDER_STAGE_MINUTES.OUT_FOR_DELIVERY) return "OUT_FOR_DELIVERY";
  if (elapsedMinutes >= ORDER_STAGE_MINUTES.PREPARING) return "PREPARING";
  if (elapsedMinutes >= ORDER_STAGE_MINUTES.ACCEPTED) return "ACCEPTED";
  return "PLACED";
}

// Strip untrusted free-text fields (e.g. description) before data ever reaches an LLM.
export function sanitizeRestaurantForLlm(
  restaurant: RestaurantDoc,
  now: Date = new Date()
): SafeRestaurantView {
  return {
    id: restaurant.id,
    name: restaurant.name,
    city: restaurant.city,
    area: restaurant.area,
    cuisines: [...restaurant.cuisines],
    rating: restaurant.rating,
    priceForTwo: restaurant.priceForTwo,
    isPureVeg: restaurant.isPureVeg,
    prepTimeMinutes: restaurant.prepTimeMinutes,
    distanceKm: restaurant.distanceKm,
    etaMinutes: estimateEtaMinutes(restaurant.prepTimeMinutes, restaurant.distanceKm),
    isCurrentlyOpen: isRestaurantOpen(restaurant, now),
  };
}

export function sanitizeDishForLlm(dish: DishDoc): SafeDishView {
  return {
    id: dish.id,
    restaurantId: dish.restaurantId,
    name: dish.name,
    category: dish.category,
    price: dish.price,
    diet: dish.diet,
    allergens: [...dish.allergens],
  };
}
