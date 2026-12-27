# Twiggy Genie

AI-ready food ordering web app powered by **Next.js (App Router, TypeScript)**, **MongoDB Atlas**, **Official MCP TypeScript SDK (Streamable HTTP)**, and **Vercel AI SDK** (Groq / Gemini).

## Features
- **Auth & Profiles**: Sign up / log in with `scrypt` salted password hashes, city, diet (`veg`, `nonveg`, `jain`, `eggetarian`), allergens, and default budget.
- **Commerce APIs**: Search by cuisine, pure-veg, price, rating, and ETA (25 km/h travel + prep time); single-restaurant cart; timestamp-based order lifecycle (`PLACED > ACCEPTED > PREPARING > OUT_FOR_DELIVERY > DELIVERED` or `CANCELLED`).
- **MCP Server (`/mcp`)**: Streamable HTTP endpoint authenticated per-user with Bearer tokens and typed Zod input/output schemas for `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, and `cancel_order`.
- **Genie Streaming Chat**: Uses the exact same MCP tools, renders Markdown tables & interactive restaurant/menu/preview/order cards, handles follow-ups (`"make it two"`), asks one clarifying question when ambiguous, and enforces preview + explicit `"yes"` in code before placing orders.
- **Hard Guardrails**:
  - Never adds dishes violating user diet or allergens.
  - Closed restaurants cannot take orders.
  - Budget cap enforced on cart & order.
  - Extra confirmation required above ₹2000.
  - Confirmation IDs expire (5 min), invalidate on cart edits, and are atomically single-use.
  - Untrusted `description` fields (with prompt injections) are never sent to the LLM.

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and fill in your secrets:
   - `MONGODB_URI` & `MONGODB_DB`
   - `AUTH_SECRET` (32+ random characters)
   - `LLM_PROVIDER` (`groq` or `gemini`) and corresponding API key (`GROQ_API_KEY` or `GEMINI_API_KEY`)
3. Seed MongoDB Atlas:
   ```bash
   npm run seed
   ```
4. Run unit & integration tests:
   ```bash
   npm test
   npm run test:integration
   ```
5. Start the app:
   ```bash
   npm run dev
   ```

## Getting a Test / Eval Bearer Token

Create a fresh isolated user and receive an MCP bearer token in one request:

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"jain","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Response:
```json
{ "token": "<bearer-token>" }
```

Use it with `/mcp`:
```bash
curl -X POST http://localhost:3000/mcp \
  -H "Authorization: Bearer <bearer-token>" \
  -H "Accept: application/json, text/event-stream" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

## End-to-End Evaluation

Run all 28 sample intents in `data/intents.json`:
```bash
npm run eval
```

Results are written to `eval-results.json` (git-ignored). See `ARCHITECTURE.md` for system design details.

### Observed Partial Eval Run (`groq/openai/gpt-oss-20b`)
During our local run against `http://localhost:3000`, Groq's free-tier 8,000 TPM / RPD limit throttled requests after 10 intents:
- **Intents completed before rate-limit stop**: 10 / 28
- **Passed**: 7 / 10 (the 3 failures were all `429 Rate limit reached` runtime errors)
- **Constraint violations**: **0**

Re-run `npm run eval` with a fresh/higher-tier Groq or Gemini key to record the full 28-intent summary into `eval-results.json`.

## Deploying to Vercel

1. Push this repository to GitHub (`.env.local` is ignored by `.gitignore`).
2. Import the repo in Vercel and add the environment variables from `.env.example` (`MONGODB_URI`, `MONGODB_DB`, `AUTH_SECRET`, `LLM_PROVIDER`, `GROQ_API_KEY` / `GEMINI_API_KEY`, `GROQ_MODEL` / `GEMINI_MODEL`).
3. Deploy and verify the live `/api/eval/token` and `/mcp` endpoints.
