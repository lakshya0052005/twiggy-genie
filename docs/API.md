# Twiggy Genie — REST API Reference

Base URL: `http://localhost:4000`

All protected routes require:
```
Authorization: Bearer <JWT_TOKEN>
```

## Health

- `GET /health` — Service status, MCP endpoint path, Gemini configuration flag.

## Authentication & Evaluation

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | Public | Register user with diet, allergens, city, address, budget |
| POST | `/api/auth/login` | Public | Login with email & password; returns `{ token, user }` |
| POST | `/api/auth/logout` | Bearer | Stateless logout acknowledgment |
| GET | `/api/auth/me` | Bearer | Get authenticated user profile |
| PUT | `/api/auth/profile` | Bearer | Update profile, diet, allergens, address, city, budget |
| POST | `/api/eval/token` | Env Flag | Create fresh isolated eval user `{ diet, allergens, city, budget }` and return `{ token }` |

## Restaurants, Menus & Dishes

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/restaurants/featured` | Public | Top 6 featured open restaurants |
| GET | `/api/restaurants` | Bearer | List restaurants (`city`, `cuisine`, `isOpen`, `page`, `limit`) |
| GET | `/api/restaurants/search` | Bearer | Advanced filtered search (`city`, `cuisine`, `query`, `diet`, `maxBudget`, `minRating`, `maxEta`, `spiceLevel`, `allergens`) |
| GET | `/api/restaurants/:id` | Bearer | Restaurant details + deterministic ETA |
| GET | `/api/restaurants/:id/menu` | Bearer | Full menu with per-dish compatibility & ETA |
| GET | `/api/dishes` | Bearer | Search dishes across open restaurants |
| GET | `/api/dishes/:id` | Bearer | Get single dish by dataset ID (`D0001`) or `_id` |
| GET | `/api/preferences` | Bearer | User's order preference memory & time-of-day suggestions |

## Cart

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/cart` | Bearer | View current user cart with server-calculated totals |
| POST | `/api/cart/items` | Bearer | Add dish `{ dishId, quantity, replaceCart? }` with guardrails |
| PUT | `/api/cart/items/:itemId` | Bearer | Update quantity `{ quantity }` (0 removes item) |
| DELETE | `/api/cart/items/:itemId` | Bearer | Remove single item |
| DELETE | `/api/cart` | Bearer | Clear cart |

## Orders & Live Tracking

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| GET | `/api/orders` | Bearer | List orders owned by authenticated user |
| GET | `/api/orders/:id` | Bearer | Get order details (owner only) |
| GET | `/api/orders/:id/track` | Bearer / `?token=` | JSON status or SSE stream when `Accept: text/event-stream` or `?stream=true` |
| POST | `/api/orders/preview` | Bearer | Re-validate cart and generate 5-min `confirmationId` |
| POST | `/api/orders/place` | Bearer | Place order `{ confirmationId, confirmHighValue? }` |
| POST | `/api/orders/:id/cancel` | Bearer | Cancel order if `PLACED` or `ACCEPTED` |

## Genie AI Agent

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| POST | `/api/agent/chat` | Bearer | Single-turn/multi-turn JSON chat `{ message, conversationId? }` |
| POST | `/api/agent/chat/stream` | Bearer | SSE streaming chat emitting `session`, `tool_call_start`, `tool_call_completed`, `tool_call_error`, `text_delta`, `cart_updated`, `done` |
| GET | `/api/agent/conversations` | Bearer | List user's conversations |
| GET | `/api/agent/conversations/:conversationId` | Bearer | Load full conversation & tool traces |
| DELETE | `/api/agent/conversations/:conversationId` | Bearer | Delete conversation |
