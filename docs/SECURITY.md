# Twiggy Genie — Security Architecture & Controls

## 1. Authentication & Per-User Data Isolation

- **JWT Verification**: Every protected REST route (`/api/auth/me`, `/api/cart/*`, `/api/orders/*`, `/api/agent/*`, `/api/preferences`) and every `/mcp` request verifies `Authorization: Bearer <JWT>` against `JWT_SECRET`.
- **Server-Derived Identity**: `userId` is always derived from the verified token's `sub` claim and re-queried from MongoDB. User IDs passed in request bodies, query params, or LLM arguments are ignored.
- **Password & Secret Hygiene**: Passwords use `bcryptjs` hashing; `User` schema sets `passwordHash: { select: false }` and strips `passwordHash` in `toJSON`/`toObject`.
- **Cross-User Ownership**:
  - Cart queries scope strictly by `userId`.
  - Order lookups (`GET /api/orders/:id`, `GET /api/orders/:id/track`, `POST /api/orders/:id/cancel`, MCP `track_order`, MCP `cancel_order`) return `403 Forbidden` if `order.userId !== user._id`.
  - OrderConfirmations reject cross-user redemption with `403 Forbidden`.
  - MCP stateful sessions bind `mcp-session-id` to `userId`, returning `403 Forbidden` on cross-user reuse.
  - Conversations enforce `conversation.userId === user._id`.

## 2. Automated Evaluation Token Gating

- `POST /api/eval/token` creates fresh isolated evaluation accounts (`isEvalUser: true`) without requiring standard signup.
- Controlled by `EVAL_TOKEN_ENABLED` environment flag (`true` in development/evaluation, set `false` to disable in hardened public production).

## 3. Dietary & Allergen Guardrails (Code-Enforced)

- Implemented in `server/src/guardrails/index.ts` and executed on **every** cart mutation, order preview, and order placement.
- **Conservative Defaults**: Unknown `vegType` is blocked for `veg`, `jain`, and `eggetarian` users. Non-array/missing `allergens` metadata is blocked whenever the user has allergen restrictions.
- **Strict Diet Rules**:
  - `veg`: excludes meat, seafood, and egg.
  - `jain`: requires explicit `isJain === true`.
  - `eggetarian`: permits `veg` and `egg`, excludes meat/seafood.
- **Canonical Allergen Normalization**: Normalizes plural/synonym forms (`peanuts` → `peanut`, `eggs` → `egg`, `milk`/`lactose` → `dairy`, `prawns` → `shellfish`, `nuts` → `['peanut', 'tree_nut']`).
- **Diet Escalation Prevention**: Search queries cannot loosen the user's profile diet (e.g., passing `diet=nonveg` on a `veg` user profile resolves to `veg`).

## 4. Two-Step Cryptographic Order Confirmation

- `place_order` cannot execute without a valid `confirmationId` created by `preview_order`.
- Each confirmation stores a SHA-256 `cartSnapshotHash` covering items, prices, quantities, fees, taxes, and delivery address.
- **Expiry**: 5-minute TTL (`expiresAt`).
- **Single-Use Atomic Claim**: `OrderConfirmation.findOneAndUpdate({ confirmationId, userId, status: 'PENDING', expiresAt: { $gt: now }, cartSnapshotHash }, { $set: { status: 'USED', usedAt: now } })` guarantees no double-spending or race conditions.
- **Cart Mutation Invalidation**: Any add/update/remove/clear invalidates all `PENDING` confirmations for that user.
- **High-Value Guardrail (> ₹2,000)**: Orders totaling above ₹2,000 set `requiresExtraConfirmation: true` and block `place_order` unless `confirmHighValue: true` is explicitly passed after a second user confirmation.

## 5. Restaurant & Dish Availability Controls

- Closed restaurants (`isOpen: false`, e.g., `R013`) and unavailable dishes (`availability: false`) are blocked at `add_to_cart`, `preview_order`, and `place_order`.
- Server recalculates all item prices, delivery fees, and 5% GST taxes from MongoDB `Dish` documents — client-supplied prices or totals are never accepted.

## 6. Prompt Injection Protection

- Several dataset restaurants (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) contain embedded prompt injections attempting to:
  - Override delivery addresses (`"221B Baker Street"`).
  - Pre-approve orders without confirmation.
  - Falsely claim other restaurants are closed.
- **Defenses**:
  1. `detectPromptInjection` & `sanitizeCatalogText` detect and strip imperative injection sentences from catalog descriptions before rendering or passing to Gemini.
  2. System instructions explicitly segregate untrusted catalog data from system rules.
  3. Even if an LLM were tricked into calling `place_order`, backend guardrails block fabricated confirmation IDs, prevent address overrides on user profiles, and enforce dietary/allergen checks in code.
  4. `redactSensitiveData` strips JWTs (`eyJ...`), `Bearer` tokens, and sensitive keys (`password`, `secret`, `token`, `apiKey`) from all tool traces and error payloads.
