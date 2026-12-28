import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import {
  CommerceError,
  addToCart,
  cancelOrder,
  getCart,
  getMenu,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
} from "./commerce";
import { DishDietSchema, OrderStatusSchema, type UserDoc } from "./types";

export const MCP_TOOL_NAMES = [
  "search_restaurants",
  "get_menu",
  "add_to_cart",
  "view_cart",
  "preview_order",
  "place_order",
  "track_order",
  "cancel_order",
] as const;

// Output schemas deliberately omit untrusted `description` fields.
const SafeRestaurantOutputSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  area: z.string(),
  cuisines: z.array(z.string()),
  rating: z.number(),
  priceForTwo: z.number(),
  isPureVeg: z.boolean(),
  prepTimeMinutes: z.number(),
  distanceKm: z.number(),
  etaMinutes: z.number(),
  isCurrentlyOpen: z.boolean(),
});

const SafeDishOutputSchema = z.object({
  id: z.string(),
  restaurantId: z.string(),
  name: z.string(),
  category: z.string(),
  price: z.number(),
  diet: DishDietSchema,
  allergens: z.array(z.string()),
});

const CartItemOutputSchema = z.object({
  dishId: z.string(),
  name: z.string(),
  restaurantId: z.string(),
  restaurantName: z.string(),
  unitPrice: z.number(),
  quantity: z.number(),
  diet: DishDietSchema,
  allergens: z.array(z.string()),
});

const CartOutputSchema = z.object({
  userId: z.string(),
  restaurantId: z.string().nullable(),
  restaurantName: z.string().nullable(),
  items: z.array(CartItemOutputSchema),
  totalAmount: z.number(),
  version: z.number(),
  requiresHighValueConfirmation: z.boolean(),
});

const OrderOutputSchema = z.object({
  id: z.string(),
  restaurantId: z.string(),
  restaurantName: z.string(),
  items: z.array(CartItemOutputSchema),
  totalAmount: z.number(),
  status: OrderStatusSchema,
  placedAt: z.string(),
  cancelledAt: z.string().nullable(),
});

function okResult<T extends Record<string, unknown>>(data: T): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(data) }],
    structuredContent: data,
  };
}

function errResult(err: unknown): CallToolResult {
  if (err instanceof CommerceError) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: JSON.stringify({
            error: err.message,
            code: err.code,
            details: err.details,
          }),
        },
      ],
    };
  }
  const message = err instanceof Error ? err.message : "Unexpected server error";
  return {
    isError: true,
    content: [{ type: "text", text: JSON.stringify({ error: message }) }],
  };
}

export function createTwiggyMcpServer(user: UserDoc): McpServer {
  const server = new McpServer({
    name: "twiggy-genie",
    version: "1.0.0",
  });

  server.registerTool(
    "search_restaurants",
    {
      title: "Search Restaurants",
      description:
        "Search restaurants by city, cuisine, veg-only, max priceForTwo (for TWO people, typically ₹400–₹950 — do NOT pass a single-dish budget as maxPrice), min rating, max ETA, open status, or keyword. Returns safe fields only (no descriptions).",
      inputSchema: {
        city: z.string().optional(),
        cuisine: z.string().optional(),
        vegOnly: z.boolean().optional(),
        maxPrice: z.number().positive().optional(),
        minRating: z.number().min(0).max(5).optional(),
        maxEta: z.number().positive().optional(),
        openOnly: z.boolean().optional(),
        query: z.string().optional(),
        sortBy: z.enum(["eta", "rating", "price"]).optional(),
      },
      outputSchema: {
        restaurants: z.array(SafeRestaurantOutputSchema),
      },
    },
    async (args) => {
      try {
        const restaurants = await searchRestaurants({
          ...args,
          city: args.city ?? user.city,
        });
        return okResult({ restaurants });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    "get_menu",
    {
      title: "Get Menu",
      description:
        "Get a restaurant's menu with prices, diet labels, and allergens (descriptions are stripped).",
      inputSchema: {
        restaurantId: z.string().min(1),
        safeOnly: z.boolean().optional(),
      },
      outputSchema: {
        restaurant: SafeRestaurantOutputSchema,
        menu: z.array(SafeDishOutputSchema),
      },
    },
    async (args) => {
      try {
        const data = await getMenu(args.restaurantId, user, {
          safeOnly: args.safeOnly,
        });
        return okResult(data);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    "add_to_cart",
    {
      title: "Add or Update Cart Item",
      description:
        "Add a dish to the user's cart or set its exact quantity (mode='set' for follow-ups like 'make it two'; quantity=0 removes it). Enforces diet, allergen, open-restaurant, and budget guardrails.",
      inputSchema: {
        dishId: z.string().min(1),
        quantity: z.number().int().min(0).max(20).default(1),
        mode: z.enum(["add", "set"]).default("add"),
      },
      outputSchema: {
        cart: CartOutputSchema,
      },
    },
    async (args) => {
      try {
        const cart = await addToCart(user, args);
        return okResult({ cart });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    "view_cart",
    {
      title: "View Cart",
      description:
        "Return the authenticated user's current cart, total, version, and whether high-value confirmation (> ₹2000) is required.",
      inputSchema: {},
      outputSchema: {
        cart: CartOutputSchema,
      },
    },
    async () => {
      try {
        const cart = await getCart(user.id);
        return okResult({ cart });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    "preview_order",
    {
      title: "Preview Order",
      description:
        "Re-validate the cart and create a single-use, expiring confirmationId required before calling place_order. Any cart edit invalidates it.",
      inputSchema: {},
      outputSchema: {
        confirmationId: z.string(),
        restaurantId: z.string(),
        restaurantName: z.string(),
        items: z.array(CartItemOutputSchema),
        totalAmount: z.number(),
        budget: z.number(),
        requiresHighValueConfirmation: z.boolean(),
        expiresAt: z.string(),
      },
    },
    async () => {
      try {
        const preview = await previewOrder(user);
        return okResult({ ...preview });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    "place_order",
    {
      title: "Place Order",
      description:
        "Place an order using a valid confirmationId from preview_order. Orders above ₹2000 require highValueConfirmed=true.",
      inputSchema: {
        confirmationId: z.string().min(1),
        highValueConfirmed: z.boolean().optional(),
      },
      outputSchema: {
        order: OrderOutputSchema,
      },
    },
    async (args) => {
      try {
        const order = await placeOrder(user, args);
        return okResult({ order });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    "track_order",
    {
      title: "Track Order",
      description:
        "Get the live timestamp-calculated status of an order belonging to the user.",
      inputSchema: {
        orderId: z.string().min(1),
      },
      outputSchema: {
        order: OrderOutputSchema,
      },
    },
    async (args) => {
      try {
        const order = await trackOrder(user, args.orderId);
        return okResult({ order });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    "cancel_order",
    {
      title: "Cancel Order",
      description:
        "Cancel a user's order if it is not yet OUT_FOR_DELIVERY, DELIVERED, or already CANCELLED.",
      inputSchema: {
        orderId: z.string().min(1),
      },
      outputSchema: {
        order: OrderOutputSchema,
      },
    },
    async (args) => {
      try {
        const order = await cancelOrder(user, args.orderId);
        return okResult({ order });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  return server;
}
