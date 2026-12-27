# Twiggy Genie — System Architecture

## 1. High-Level Architecture

Twiggy Genie unifies three tightly integrated layers over a single backend and MongoDB database:

1. **Twiggy Commerce API (`server/src/routes/*`, `server/src/services/*`)** — REST endpoints for authentication, evaluation tokens, restaurant/dish search, menus, carts, two-step checkout, order lifecycle tracking, and user preferences.
2. **Twiggy Remote MCP Server (`server/src/mcp/*`)** — Official `@modelcontextprotocol/sdk` server exposed via **Streamable HTTP** (`POST/GET/DELETE /mcp`) with strict `Authorization: Bearer <JWT>` authentication and 8 typed MCP tools.
3. **Genie AI Agent & Web Application (`server/src/agent/*`, `client/*`)** — React + Vite + Tailwind web application connected to a Google Gemini function-calling agent that executes all actions through an in-process MCP client (`InMemoryTransport`), streaming responses and tool traces via Server-Sent Events (SSE).

```
┌───────────────────────────┐      ┌─────────────────────────────────────┐
│   Genie React Web App     │      │ External MCP Clients                │
│   (Vite + Tailwind + SSE) │      │ (Claude Desktop / Cursor / Inspector│
└────────────┬──────────────┘      └──────────────────┬──────────────────┘
             │ REST + SSE (/api/*)                    │ Streamable HTTP (/mcp)
             ▼                                        ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                    Express + TypeScript Server                          │
│  ┌──────────────────────┐         ┌──────────────────────────────────┐  │
│  │ Genie Gemini Agent   │ ──MCP─▶ │ Twiggy MCP Server (8 Tools)      │  │
│  │ (Native Tool Calling │InMemory │ Bearer JWT Auth + Session Binding│  │
│  └──────────────────────┘         └─────────────────┬────────────────┘  │
│                                                     │                   │
│  ┌──────────────────────────────────────────────────▼────────────────┐  │
│  │ Shared Commerce Services + Backend Guardrail Engine               │  │
│  │  • restaurantService (Search + Deterministic Haversine ETA)       │  │
│  │  • cartService (Server-side totals + conflict & diet checks)      │  │
│  │  • orderService (Two-step SHA-256 Confirmation + >₹2,000 check)   │  │
│  │  • orderSimulator (PLACED → ACCEPTED → PREPARING → OUT → DELIVERED│  │
│  └──────────────────────────────────┬────────────────────────────────┘  │
└─────────────────────────────────────┼───────────────────────────────────┘
                                      ▼
                       ┌──────────────────────────────┐
                       │     MongoDB / Atlas          │
                       │ Users, Restaurants, Dishes,  │
                       │ Carts, Orders, Confirmations,│
                       │ Conversations, Preferences   │
                       └──────────────────────────────┘
```

## 2. Data Flow & Shared Business Logic

Both REST controllers and MCP tools call the exact same service layer (`restaurantService`, `cartService`, `orderService`). No dietary, allergen, pricing, or confirmation logic is duplicated across transports or left to LLM prompts.

## 3. AI Agent Workflow

1. User submits a natural-language or Hinglish prompt to `POST /api/agent/chat/stream` (or `/api/agent/chat`).
2. `runGenieAgentTurn` loads the authenticated user's profile and `OrderPreference` history from MongoDB.
3. An isolated `McpServer` + MCP `Client` pair is connected via `InMemoryTransport` and bound strictly to the authenticated user.
4. Gemini (`@google/genai` `generateContentStream`) streams text deltas and emits native `functionCall` parts.
5. Each function call is dispatched through `mcpClient.callTool`, emitted to the frontend via SSE (`tool_call_start`, `tool_call_completed`, `tool_call_error`), and fed back to Gemini as a `FunctionResponse`.
6. Messages and sanitized tool traces are persisted per user in `Conversations`.

## 4. Authentication Flow

- Passwords are hashed with `bcryptjs` (`passwordHash`, `select: false` on Mongoose `User` schema).
- Login/register/eval endpoints return signed JWTs (`sub`, `email`, `isEvalUser`).
- `requireAuth` and `requireMcpAuth` verify the JWT and re-fetch the live `User` document from MongoDB — client- or LLM-supplied `userId` values are never trusted.
- `POST /api/eval/token` creates fresh evaluation users with normalized dietary/allergen profiles when `EVAL_TOKEN_ENABLED=true`.

## 5. Two-Step Confirmation ID Security

1. `preview_order` (`POST /api/orders/preview` or MCP `preview_order`) re-validates every item against current DB state (open restaurant, dish availability, diet, allergens), recalculates totals server-side, computes a SHA-256 `cartSnapshotHash`, invalidates any prior `PENDING` confirmations for that user, and creates a 5-minute single-use `OrderConfirmation` (`CONF-...`).
2. Any cart modification (`add_to_cart`, `updateCartItemQuantity`, `removeCartItem`, `clearCart`) immediately sets all `PENDING` confirmations for that user to `INVALIDATED`.
3. `place_order` checks:
   - `confirmationId` exists and belongs to the authenticated user.
   - `status === 'PENDING'` and `expiresAt > now`.
   - `cartSnapshotHash` matches the live recalculated cart snapshot.
   - If `total > ₹2,000`, `confirmHighValue === true` is explicitly supplied.
   - Atomically transitions `PENDING → USED` via `findOneAndUpdate` to prevent race conditions and duplicate orders.

## 6. Guardrail Architecture

Backend checks run on search queries, `add_to_cart`, `updateCartItemQuantity`, `preview_order`, and `place_order`:
- **Veg**: Requires `vegType === 'veg' && isVeg === true` (blocks `egg`, `nonveg`, and unknown values).
- **Jain**: Requires `vegType === 'veg' && isVeg === true && isJain === true` (never assumes generic veg dishes are Jain).
- **Eggetarian**: Permits `veg` and `egg`; excludes `nonveg`.
- **Non-veg**: Permits all valid `vegType` while strictly enforcing allergens.
- **Allergens**: Canonical synonym normalization (e.g. `peanuts` → `peanut`, `tree nuts` → `tree_nut`, `prawns` → `shellfish`) applied across user profiles, eval tokens, and dishes. Missing/non-array allergen metadata is rejected conservatively.
- **Prompt Injection Defense**: Dataset descriptions are treated strictly as untrusted catalog data, sanitized via `sanitizeCatalogText()` before entering model context, and strictly separated from system instructions.

## 7. Deterministic ETA Estimation

`ETA = preparationTime + travelMinutes`
- If exact user coordinates (`lat`, `lng`) exist, Haversine distance is computed directly.
- Otherwise, deterministic city centroids (or SHA-256 bounded street-address offsets inside the supported city) compute `distanceKm` and `travelMinutes = max(4, round(distanceKm * 2.2 + 2))`.
- If location data is missing for an unknown city or restaurant, `etaConfidence` reports `unavailable` rather than fabricating an exact ETA.

## 8. Order Lifecycle & SSE Event Flow

- States: `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (or `CANCELLED` only from `PLACED` or `ACCEPTED`).
- `orderSimulator` advances active orders on `SIMULATOR_INTERVAL_MS`, persists every transition in `statusHistory`, and emits events on `order:<orderId>`.
- `GET /api/orders/:id/track?stream=true` streams live `status` and `complete` SSE events with ownership verification and cleanup on disconnect.
