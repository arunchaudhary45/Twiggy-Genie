# Twiggy Genie Architecture

## Overview

Twiggy Genie is a full-stack Next.js (App Router, TypeScript) food-ordering application designed so **both the Genie web chat UI and external AI assistants** talk to the exact same commerce logic through an authenticated **Model Context Protocol (MCP)** server at `/mcp`.

```
+-------------------+        +-----------------------+
|  Genie Web UI     |        | External MCP Client   |
|  (React + useChat)|        | (Claude / Eval / SDK) |
+---------+---------+        +-----------+-----------+
          |                              |
          | POST /api/chat               | POST /mcp (Bearer token)
          v                              v
+-------------------+        +-----------------------+
|  Vercel AI SDK    |        | WebStandardStreamable |
|  (streamText)     |        | HTTPServerTransport   |
+---------+---------+        +-----------+-----------+
          | InMemoryTransport            |
          +--------------+---------------+
                         |
                         v
            +-------------------------+
            |   createTwiggyMcpServer |
            |   (8 typed MCP tools)   |
            +------------+------------+
                         |
                         v
            +-------------------------+
            |     lib/commerce.ts     |
            |  + lib/rules.ts         |
            | (Shared Guardrails)     |
            +------------+------------+
                         |
                         v
            +-------------------------+
            |      MongoDB Atlas      |
            | restaurants, dishes,    |
            | users, carts, orders,   |
            | confirmations (TTL)     |
            +-------------------------+
```

## Key Components

### 1. Pure Business Rules (`lib/rules.ts` & `lib/types.ts`)
- **Delivery ETA**: `prepTimeMinutes + Math.ceil((distanceKm / 25) * 60)` (`DELIVERY_SPEED_KMH = 25`).
- **Diet Matrix**:
  - `jain` → only `jain` dishes (`veg` is blocked because it may contain onion/garlic).
  - `veg` → `jain`, `veg`.
  - `eggetarian` → `jain`, `veg`, `egg`.
  - `nonveg` → `jain`, `veg`, `egg`, `nonveg`.
- **Allergens**: Case-insensitive intersection between `user.allergens` and `dish.allergens`.
- **Open/Closed Hours**: Checks `restaurant.isOpen` plus IST hours (`openHourIst`–`closeHourIst`, supporting 24x7 and overnight windows).
- **Order Status**: Computed deterministically from `placedAt` and `cancelledAt`:
  - `0–1m`: `PLACED` → `1–3m`: `ACCEPTED` → `3–10m`: `PREPARING` → `10–20m`: `OUT_FOR_DELIVERY` → `20m+`: `DELIVERED` (or `CANCELLED`).
- **Sanitization**: `sanitizeRestaurantForLlm` and `sanitizeDishForLlm` strip untrusted `description` fields before any data reaches the LLM or MCP output schemas.

### 2. Authentication & Eval Tokens (`lib/auth.ts`)
- Passwords hashed with Node `scryptSync` + 16-byte random salt and verified with `timingSafeEqual`.
- Bearer tokens signed with HMAC-SHA256 (`AUTH_SECRET`), accepted via `Authorization: Bearer <token>` or HttpOnly cookie `tg_token`.
- `POST /api/eval/token` accepts `{ diet, allergens, city, budget }`, inserts an isolated eval user in MongoDB, and returns `{ token }`.

### 3. Commerce Service (`lib/commerce.ts`)
- Single source of truth for search, menu, cart, preview, order placement, tracking, and cancellation.
- **Cart versioning & hashing**: Every cart edit increments `version` and changes the SHA-256 `cartHash`.
- **Atomic single-use confirmations**: `previewOrder()` stores a 5-minute TTL confirmation document in `confirmations`. `placeOrder()` validates `userId`, `cartVersion`, `cartHash`, `expiresAt`, and `highValueConfirmed` (> ₹2000), then atomically claims the token via `findOneAndUpdate({ used: false, ... }, { $set: { used: true } })`.

### 4. MCP Server (`lib/mcp-server.ts`, `app/mcp/route.ts`)
- Uses `@modelcontextprotocol/sdk` `McpServer` + `WebStandardStreamableHTTPServerTransport` in stateless mode (serverless-safe on Vercel).
- Exposes 8 tools with Zod `inputSchema` and `outputSchema`: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.

### 5. Genie Chat & Code-Enforced Confirmation (`lib/genie-guards.ts`, `lib/genie-tools.ts`, `app/api/chat/route.ts`)
- `createGenieMcpTools` connects the Vercel AI SDK directly to `createTwiggyMcpServer(user)` over `InMemoryTransport`.
- `canPlaceOrderNow(messages)` enforces in TypeScript that `place_order` can only run if `preview_order` ran in an **earlier** turn and the latest user message is an explicit `"yes"` (plus extra confirmation for orders above ₹2000).
