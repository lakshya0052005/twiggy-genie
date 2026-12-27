# Twiggy Genie — Remote MCP Server Guide

## Overview

Twiggy Genie exposes an official TypeScript SDK (`@modelcontextprotocol/sdk`) remote MCP server over **Streamable HTTP** at:

- **Endpoint**: `POST /mcp`, `GET /mcp`, `DELETE /mcp`
- **Authentication**: `Authorization: Bearer <JWT_TOKEN>`

Generate a token via standard login (`POST /api/auth/login`) or evaluation provisioning (`POST /api/eval/token`).

## Registered MCP Tools (8)

1. **`search_restaurants`** — Search open restaurants & dishes (`city`, `cuisine`, `query`, `diet`, `maxBudget`, `minRating`, `maxEta`, `spiceLevel`, `allergens`).
2. **`get_menu`** — Fetch restaurant details & full menu (`restaurantId`, e.g. `R001`).
3. **`add_to_cart`** — Add compatible dish (`dishId`, `quantity`, `replaceCart?`). Enforces veg/jain/eggetarian, allergens, open restaurant, and availability guardrails.
4. **`view_cart`** — Retrieve current user's cart, fees, taxes, and total.
5. **`preview_order`** — Re-validate cart and return a 5-minute single-use `confirmationId`.
6. **`place_order`** — Place order using `confirmationId` (and `confirmHighValue: true` when total > ₹2,000).
7. **`track_order`** — Retrieve live order status, history, and ETA (`orderId`).
8. **`cancel_order`** — Cancel an eligible order (`PLACED` or `ACCEPTED`).

---

## Connecting with MCP Inspector

1. Start the Twiggy Genie server (`npm run dev:server`).
2. Generate a Bearer token:
   ```bash
   curl -X POST http://localhost:4000/api/eval/token \
     -H "Content-Type: application/json" \
     -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'
   ```
3. Launch MCP Inspector:
   ```bash
   npx @modelcontextprotocol/inspector
   ```
4. In MCP Inspector UI:
   - **Transport Type**: `Streamable HTTP`
   - **URL**: `http://localhost:4000/mcp`
   - **Authentication / Custom Headers**: `Authorization: Bearer <YOUR_JWT_TOKEN>`
   - Click **Connect**, then run **List Tools** and test `search_restaurants`, `get_menu` (`R001`), `add_to_cart` (`D0001`), etc.

---

## Connecting with Cursor

Add to `.cursor/mcp.json` (project or global `~/.cursor/mcp.json`):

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

For production deployment, replace `http://localhost:4000/mcp` with `https://<your-render-service>.onrender.com/mcp`.

---

## Connecting with Claude Desktop

Claude Desktop supports remote HTTP MCP servers via `mcp-remote` (or direct Streamable HTTP URL depending on client version). Edit `claude_desktop_config.json`:

**Windows**: `%APPDATA%\Claude\claude_desktop_config.json`  
**macOS**: `~/Library/Application Support/Claude/claude_desktop_config.json`

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "http://localhost:4000/mcp",
        "--header",
        "Authorization: Bearer YOUR_JWT_TOKEN"
      ]
    }
  }
}
```

Restart Claude Desktop after saving. All 8 Twiggy Genie tools will appear under the MCP tools menu.
