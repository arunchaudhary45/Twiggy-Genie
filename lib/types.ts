import { z } from "zod";

export const UserDietSchema = z.enum(["veg", "nonveg", "jain", "eggetarian"]);
export type UserDiet = z.infer<typeof UserDietSchema>;

export const DishDietSchema = z.enum(["jain", "veg", "egg", "nonveg"]);
export type DishDiet = z.infer<typeof DishDietSchema>;

export const CitySchema = z.string().min(1).max(60);

export const OrderStatusSchema = z.enum([
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
]);
export type OrderStatus = z.infer<typeof OrderStatusSchema>;

export const DishSeedSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: z.string().min(1),
  price: z.number().positive(),
  diet: DishDietSchema,
  allergens: z.array(z.string().toLowerCase()),
  // Untrusted free text stored in DB only; NEVER sent to the LLM.
  description: z.string().default(""),
});
export type DishSeed = z.infer<typeof DishSeedSchema>;

export const RestaurantSeedSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  city: CitySchema,
  area: z.string().min(1),
  cuisines: z.array(z.string().min(1)).min(1),
  rating: z.number().min(0).max(5),
  priceForTwo: z.number().positive(),
  isPureVeg: z.boolean(),
  prepTimeMinutes: z.number().nonnegative(),
  distanceKm: z.number().nonnegative(),
  isOpen: z.boolean(),
  openHourIst: z.number().min(0).max(24),
  closeHourIst: z.number().min(0).max(24),
  // Untrusted free text stored in DB only; NEVER sent to the LLM.
  description: z.string().default(""),
  menu: z.array(DishSeedSchema).min(1),
});
export type RestaurantSeed = z.infer<typeof RestaurantSeedSchema>;

export interface RestaurantDoc {
  id: string;
  name: string;
  city: string;
  area: string;
  cuisines: string[];
  rating: number;
  priceForTwo: number;
  isPureVeg: boolean;
  prepTimeMinutes: number;
  distanceKm: number;
  isOpen: boolean;
  openHourIst: number;
  closeHourIst: number;
  description: string;
}

export interface DishDoc {
  id: string;
  restaurantId: string;
  name: string;
  category: string;
  price: number;
  diet: DishDiet;
  allergens: string[];
  description: string;
}

// Safe views exposed to MCP / LLM (descriptions intentionally omitted).
export interface SafeRestaurantView {
  id: string;
  name: string;
  city: string;
  area: string;
  cuisines: string[];
  rating: number;
  priceForTwo: number;
  isPureVeg: boolean;
  prepTimeMinutes: number;
  distanceKm: number;
  etaMinutes: number;
  isCurrentlyOpen: boolean;
}

export interface SafeDishView {
  id: string;
  restaurantId: string;
  name: string;
  category: string;
  price: number;
  diet: DishDiet;
  allergens: string[];
}

export interface UserDoc {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  address: string;
  city: string;
  diet: UserDiet;
  allergens: string[];
  budget: number;
  isEvalUser?: boolean;
  createdAt: Date;
}

export interface PublicUserProfile {
  id: string;
  email: string;
  name: string;
  address: string;
  city: string;
  diet: UserDiet;
  allergens: string[];
  budget: number;
}

export interface CartItem {
  dishId: string;
  name: string;
  restaurantId: string;
  restaurantName: string;
  unitPrice: number;
  quantity: number;
  diet: DishDiet;
  allergens: string[];
}

export interface CartDoc {
  userId: string;
  restaurantId: string | null;
  restaurantName: string | null;
  items: CartItem[];
  version: number;
  updatedAt: Date;
}

export interface OrderConfirmationDoc {
  id: string;
  userId: string;
  cartVersion: number;
  cartHash: string;
  totalAmount: number;
  requiresHighValueConfirmation: boolean;
  used: boolean;
  expiresAt: Date;
  createdAt: Date;
}

export interface OrderDoc {
  id: string;
  userId: string;
  restaurantId: string;
  restaurantName: string;
  items: CartItem[];
  totalAmount: number;
  placedAt: Date;
  cancelledAt: Date | null;
  confirmationId: string;
}
