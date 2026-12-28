import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { tool, type ToolSet } from "ai";
import { z } from "zod";
import { canPlaceOrderNow, type MinimalChatMessage } from "./genie-guards";
import { createTwiggyMcpServer } from "./mcp-server";
import type { UserDoc } from "./types";

function parseMcpToolResponse(response: {
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
  content?: Array<{ type: string; text?: string }>;
}): Record<string, unknown> {
  if (response.structuredContent && !response.isError) {
    return response.structuredContent;
  }
  const textPart = response.content?.find((c) => c.type === "text")?.text;
  if (textPart) {
    try {
      const parsed = JSON.parse(textPart) as Record<string, unknown>;
      return response.isError ? { isError: true, ...parsed } : parsed;
    } catch {
      return response.isError ? { isError: true, error: textPart } : { text: textPart };
    }
  }
  return response.isError ? { isError: true, error: "Tool failed" } : {};
}

// Connects the Vercel AI SDK chat directly to the SAME MCP server tools.
export async function createGenieMcpTools(
  user: UserDoc,
  messages: MinimalChatMessage[]
): Promise<{ tools: ToolSet; close: () => Promise<void> }> {
  const server = createTwiggyMcpServer(user);
  const client = new Client({ name: "twiggy-genie-web", version: "1.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);

  const callMcp = async (name: string, args: Record<string, unknown>) => {
    const res = (await client.callTool({ name, arguments: args })) as {
      isError?: boolean;
      structuredContent?: Record<string, unknown>;
      content?: Array<{ type: string; text?: string }>;
    };
    return parseMcpToolResponse(res);
  };

  const tools: ToolSet = {
    search_restaurants: tool({
      description:
        "Search restaurants by city, cuisine, veg-only, max priceForTwo (for TWO people, typically ₹400–₹950 — do NOT pass a single-dish budget as maxPrice), min rating, max ETA, open status, or keyword.",
      parameters: z.object({
        city: z.string().optional(),
        cuisine: z.string().optional(),
        vegOnly: z.boolean().optional(),
        maxPrice: z.number().positive().optional(),
        minRating: z.number().min(0).max(5).optional(),
        maxEta: z.number().positive().optional(),
        openOnly: z.boolean().optional(),
        query: z.string().optional(),
        sortBy: z.enum(["eta", "rating", "price"]).optional(),
      }),
      execute: (args) => callMcp("search_restaurants", args),
    }),
    get_menu: tool({
      description: "Get a restaurant's menu with prices, diet labels, and allergens.",
      parameters: z.object({
        restaurantId: z.string().min(1),
        safeOnly: z.boolean().optional(),
      }),
      execute: (args) => callMcp("get_menu", args),
    }),
    add_to_cart: tool({
      description:
        "Add a dish to the cart or set exact quantity (mode='set' for 'make it two'; quantity=0 removes it).",
      parameters: z.object({
        dishId: z.string().min(1),
        quantity: z.number().int().min(0).max(20).default(1),
        mode: z.enum(["add", "set"]).default("add"),
      }),
      execute: (args) => callMcp("add_to_cart", args),
    }),
    view_cart: tool({
      description: "View the user's current cart and total.",
      parameters: z.object({}),
      execute: () => callMcp("view_cart", {}),
    }),
    preview_order: tool({
      description:
        "Create an order preview and single-use confirmationId before placing the order.",
      parameters: z.object({}),
      execute: () => callMcp("preview_order", {}),
    }),
    place_order: tool({
      description:
        "Place an order after preview_order AND explicit 'yes' confirmation from the user in a new message.",
      parameters: z.object({
        confirmationId: z.string().min(1),
        highValueConfirmed: z.boolean().optional(),
      }),
      execute: async (args) => {
        // Code-enforced confirmation gate: cannot bypass via prompt injection.
        const gate = canPlaceOrderNow(messages);
        if (!gate.allowed) {
          return {
            isError: true,
            code: "USER_CONFIRMATION_REQUIRED",
            error: gate.reason,
          };
        }
        return callMcp("place_order", {
          confirmationId: gate.confirmationId ?? args.confirmationId,
          highValueConfirmed: gate.highValueConfirmed
            ? true
            : Boolean(args.highValueConfirmed && gate.highValueConfirmed),
        });
      },
    }),
    track_order: tool({
      description: "Track the live status of one of the user's orders.",
      parameters: z.object({
        orderId: z.string().min(1),
      }),
      execute: (args) => callMcp("track_order", args),
    }),
    cancel_order: tool({
      description: "Cancel a user's order if it has not yet gone out for delivery.",
      parameters: z.object({
        orderId: z.string().min(1),
      }),
      execute: (args) => callMcp("cancel_order", args),
    }),
  };

  const close = async () => {
    await client.close();
    await server.close();
  };

  return { tools, close };
}
