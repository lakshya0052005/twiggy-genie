# Twiggy Genie — AI Food Ordering Platform over MCP

Twiggy Genie is a full-stack, security-hardened AI food ordering platform integrating a **Twiggy Commerce REST API**, a **Remote MCP Server (Streamable HTTP)** built with the official TypeScript MCP SDK, and a **Gemini AI Web Application** in React, Vite, and Tailwind CSS.

---

## Features

- **Natural-Language & Hinglish Ordering**: Powered by Google Gemini native function calling (`@google/genai`) executing real MCP tools over `InMemoryTransport`.
- **Remote MCP Server (`/mcp`)**: Official `@modelcontextprotocol/sdk` Streamable HTTP transport (`POST/GET/DELETE /mcp`) with `Authorization: Bearer <JWT>` authentication and 8 typed tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).
- **Code-Enforced Dietary & Allergen Guardrails**: Enforces `veg`, `jain`, `eggetarian`, and `nonveg` restrictions plus normalized allergen checks (`peanut`, `tree_nut`, `dairy`, `egg`, `soy`, `gluten`, `shellfish`) across search, cart, preview, and order placement.
- **Two-Step Cryptographic Order Confirmation**: `preview_order` generates a 5-minute single-use `confirmationId` (`CONF-...`) bound to a SHA-256 `cartSnapshotHash` and user ID. Cart edits invalidate active confirmations. Orders above ₹2,000 enforce an extra explicit confirmation (`confirmHighValue: true`).
- **Prompt Injection Defense**: Catalog descriptions are isolated as untrusted data and sanitized before reaching the LLM, neutralizing embedded directives in the dataset (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`).
- **Deterministic ETA & Live Order Simulator**: Haversine distance-based ETA calculation and automatic lifecycle progression (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) streamed live via Server-Sent Events (SSE).
- **Modern Web Application**: Landing page, Auth, Restaurant & Dish Search Dashboard, Streaming Genie AI Chat with Visible Tool Call Traces & Voice Input/Output, Persistent Live Cart Panel, Order Confirmation Modal, Live SSE Order Tracker, and Profile / Order Memory Manager.

---

## Screenshots

### Landing Page & Featured Overview
![Twiggy Genie Landing Page](docs/screenshots/landing.png)

### Genie AI Chat with Live MCP Tool Call Traces
![Twiggy Genie AI Chat and Tool Traces](docs/screenshots/chat.png)

### Live Order Tracking
![Twiggy Genie Live Orders](docs/screenshots/orders.png)

### Profile, Dietary Guardrails & Order Memory
![Twiggy Genie Profile and Guardrails](docs/screenshots/profile.png)

---

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/SECURITY.md](docs/SECURITY.md), [docs/API.md](docs/API.md), and [docs/MCP.md](docs/MCP.md).

```
twiggy-genie/
├── client/                  # React + Vite + Tailwind CSS + TypeScript SPA
├── server/                  # Express + Mongoose + MCP Server + Gemini Agent
├── dataset/twiggy_genie_v1/ # 120 restaurants, 3,000 dishes, 40 sample intents
├── scripts/
│   ├── seed.ts              # Idempotent dataset importer (npm run seed)
│   └── evaluate.ts          # 40-intent + security evaluator (npm run evaluate)
├── reports/                 # Evaluation JSON & Markdown reports
├── tests/                   # Vitest + Supertest + MCP SDK integration & security tests
└── docs/                    # Architecture, API, MCP, and Security docs
```

---

## Technology Stack

- **Frontend**: React 19, Vite, TypeScript, Tailwind CSS, React Router, Axios, Lucide React, Server-Sent Events (SSE)
- **Backend**: Node.js, Express, TypeScript, MongoDB, Mongoose, JWT (`jsonwebtoken`), `bcryptjs`, Zod
- **AI & MCP**: `@google/genai`, `@modelcontextprotocol/sdk` (`McpServer`, `StreamableHTTPServerTransport`, `InMemoryTransport`)
- **Testing**: Vitest, Supertest

---

## Prerequisites

- **Node.js** `>= 20` (tested on Node `v24.15.0`)
- **npm** `>= 10`
- **MongoDB** (local MongoDB Community Server on `127.0.0.1:27017` or MongoDB Atlas URI)
- **Google Gemini API Key** (required for live AI chat and live LLM evaluation)

---

## Installation & Environment Configuration

1. Clone the repository and install workspace dependencies from the repository root:
   ```bash
   git clone https://github.com/lakshya0052005/twiggy-genie.git
   cd twiggy-genie
   npm install
   ```

2. Create `.env` from `.env.example`:
   ```bash
   cp .env.example .env
   ```

3. Configure `.env`:
   ```env
   MONGODB_URI=mongodb://127.0.0.1:27017/twiggy_genie
   JWT_SECRET=replace_with_a_strong_32_plus_char_secret_key
   GEMINI_API_KEY=your_gemini_api_key_here
   GEMINI_MODEL=gemini-3.5-flash-lite
   PORT=4000
   CLIENT_URL=http://localhost:5173
   API_BASE_URL=http://localhost:4000
   MCP_BASE_URL=http://localhost:4000/mcp
   NODE_ENV=development
   EVAL_TOKEN_ENABLED=true
   SIMULATOR_INTERVAL_MS=12000
   ```

   > **Note on `GEMINI_API_KEY`**: Commerce REST endpoints, the remote MCP server, Vitest integration tests, and deterministic security checks operate without `GEMINI_API_KEY`. Live AI chat (`/api/agent/chat`, `/api/agent/chat/stream`) and live LLM intent evaluation require a valid `GEMINI_API_KEY`.

---

## Dataset Extraction & Database Seeding

The dataset resides in `dataset/twiggy_genie_v1/`:
- `restaurants.json` (120 restaurants across 6 cities; 9 closed, 8 containing prompt-injection descriptions)
- `dishes.json` (3,000 dishes, 25 per restaurant)
- `intents.json` (40 user evaluation intents)

Seed MongoDB idempotently:
```bash
npm run seed
```
Re-running `npm run seed` skips existing restaurants (`R001`–`R120`) and dishes (`D0001`–`D3000`) without creating duplicates.

---

## Starting the Application

Run both backend (port `4000`) and frontend (port `5173`) concurrently:
```bash
npm run dev
```

Or run individually:
```bash
npm run dev:server   # Starts Express API + Remote MCP Server (/mcp) at http://localhost:4000
npm run dev:client   # Starts Vite React UI at http://localhost:5173
```

Production build & start:
```bash
npm run build
npm start
```

---

## Generating an Evaluation / MCP Bearer Token

When `EVAL_TOKEN_ENABLED=true`:
```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
```
Response:
```json
{
  "token": "<JWT_TOKEN>"
}
```
Use `Authorization: Bearer <JWT_TOKEN>` against both REST APIs and `POST/GET /mcp`.

---

## Connecting MCP Clients

Full step-by-step setup is documented in [docs/MCP.md](docs/MCP.md).

- **MCP Inspector**: `npx @modelcontextprotocol/inspector` → Transport: `Streamable HTTP` → URL: `http://localhost:4000/mcp` → Header: `Authorization: Bearer <JWT_TOKEN>`
- **Cursor** (`.cursor/mcp.json`):
  ```json
  {
    "mcpServers": {
      "twiggy-genie": {
        "url": "http://localhost:4000/mcp",
        "headers": {
          "Authorization": "Bearer YOUR_JWT_TOKEN"
        }
      }
    }
  }
  ```
- **Claude Desktop** (`claude_desktop_config.json`):
  ```json
  {
    "mcpServers": {
      "twiggy-genie": {
        "command": "npx",
        "args": ["-y", "mcp-remote", "http://localhost:4000/mcp", "--header", "Authorization: Bearer YOUR_JWT_TOKEN"]
      }
    }
  }
  ```

---

## Testing & Evaluation

Run TypeScript compilation, production builds, and Vitest test suite:
```bash
npm run typecheck
npm run build
npm test
```

Latest verified local test run:
- `tests/commerceAndGuardrails.test.ts`: 12/12 passed
- `tests/mcpServer.test.ts`: 3/3 passed
- `tests/simulatorAndAgent.test.ts`: 3/3 passed
- Total: **18/18 tests passed**

Run the automated evaluation harness:
```bash
npm run evaluate
```
Outputs are written to [reports/evaluation-results.json](reports/evaluation-results.json) and [reports/evaluation-summary.md](reports/evaluation-summary.md).

Latest verified live evaluation run (`gemini-3.5-flash-lite`):
- **40 / 40** intents passed (**100% task success rate**)
- **0** dietary, allergen, budget, or invalid-order violations
- **5 / 5** deterministic backend guardrail & security checks passed
- Average tool calls: `2.25` | Average latency: `10429 ms` | Total tokens: `695646` (~`$0.104347`)

---

## Deployment

### Database (MongoDB Atlas)
1. Create a MongoDB Atlas cluster and copy the SRV connection string to `MONGODB_URI`.
2. Run `MONGODB_URI="<atlas-uri>" npm run seed` to import all 120 restaurants and 3,000 dishes.

### Backend & Remote MCP Server (Render)
- Included `render.yaml` configures build (`npm install && npm --workspace=server run build`), start (`npm --workspace=server run start`), and health check (`/health`).
- Set `MONGODB_URI`, `JWT_SECRET`, `GEMINI_API_KEY`, `CLIENT_URL` (your Vercel URL), `API_BASE_URL`, `MCP_BASE_URL`, and `EVAL_TOKEN_ENABLED` (`false` in hardened public mode, `true` during automated eval).

### Frontend (Vercel)
- Deploy `client/` on Vercel with root directory `client`, build command `npm run build`, output directory `dist` (`client/vercel.json` handles SPA routing).
- Set environment variable `VITE_API_BASE_URL=https://<your-render-service>.onrender.com`.

---

## Security Features & Known Limitations

- **Security Controls**: See [docs/SECURITY.md](docs/SECURITY.md) for dietary/allergen enforcement, single-use confirmation IDs, ₹2,000 high-value re-confirmation, cross-user isolation, and prompt-injection defense.
- **Known Limitations**:
  - In-memory MCP session registry and order simulator timers operate within a single Node process (for horizontal multi-instance deployments, move MCP session storage and job queues to Redis).
  - Live Gemini AI chat and the 40-intent LLM evaluation suite require a valid `GEMINI_API_KEY`.
