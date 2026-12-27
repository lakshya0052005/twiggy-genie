import type { AddressInfo } from 'node:net';
import type http from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createApp } from '../server/src/app.js';
import { closeAllMcpSessions } from '../server/src/mcp/mcpRouter.js';
import {
  clearUserStateCollections,
  setupTestDatabase,
  teardownTestDatabase
} from './helpers/testEnv.js';

describe('Twiggy Genie Remote MCP Server (/mcp Streamable HTTP)', () => {
  const app = createApp();
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    await setupTestDatabase();
    server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  beforeEach(async () => {
    await clearUserStateCollections();
  });

  afterAll(async () => {
    closeAllMcpSessions();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await teardownTestDatabase();
  });

  it('rejects unauthenticated requests to /mcp with 401 Bearer challenge', async () => {
    const res = await request(app).post('/mcp').send({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize'
    });
    expect(res.status).toBe(401);
    expect(res.headers['www-authenticate']).toContain('Bearer');
  });

  it('connects via StreamableHTTPClientTransport, lists 8 tools, and runs full ordering workflow', async () => {
    const evalRes = await request(app).post('/api/eval/token').send({
      diet: 'veg',
      allergens: ['peanuts'],
      city: 'Bengaluru',
      budget: 500
    });
    expect(evalRes.status).toBe(201);
    const token = evalRes.body.token as string;

    const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
      requestInit: {
        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    });
    const client = new Client({ name: 'vitest-mcp-client', version: '1.0.0' });
    await client.connect(transport);

    const toolsList = await client.listTools();
    const toolNames = toolsList.tools.map((t) => t.name).sort();
    expect(toolNames).toEqual([
      'add_to_cart',
      'cancel_order',
      'get_menu',
      'place_order',
      'preview_order',
      'search_restaurants',
      'track_order',
      'view_cart'
    ]);

    // TOOL 1: search_restaurants
    const searchRes = await client.callTool({
      name: 'search_restaurants',
      arguments: { city: 'Bengaluru', maxBudget: 300, maxEta: 30, spiceLevel: 3 }
    });
    expect(searchRes.isError).not.toBe(true);
    const searchData = searchRes.structuredContent as { totalMatches: number };
    expect(searchData.totalMatches).toBeGreaterThan(0);

    // TOOL 2: get_menu on R001
    const menuRes = await client.callTool({
      name: 'get_menu',
      arguments: { restaurantId: 'R001' }
    });
    expect(menuRes.isError).not.toBe(true);
    const menuData = menuRes.structuredContent as { menuCount: number };
    expect(menuData.menuCount).toBe(25);

    // TOOL 3: Guardrail block on non-veg D0002, then valid add_to_cart on D0001
    const blockedRes = await client.callTool({
      name: 'add_to_cart',
      arguments: { dishId: 'D0002', quantity: 1 }
    });
    expect(blockedRes.isError).toBe(true);

    const addRes = await client.callTool({
      name: 'add_to_cart',
      arguments: { dishId: 'D0001', quantity: 1 }
    });
    expect(addRes.isError).not.toBe(true);

    // TOOL 4: view_cart
    const cartRes = await client.callTool({
      name: 'view_cart',
      arguments: {}
    });
    expect(cartRes.isError).not.toBe(true);
    const cartData = cartRes.structuredContent as { itemCount: number; total: number };
    expect(cartData.itemCount).toBe(1);
    expect(cartData.total).toBeGreaterThan(343);

    // TOOL 5: preview_order
    const prevRes = await client.callTool({
      name: 'preview_order',
      arguments: {}
    });
    expect(prevRes.isError).not.toBe(true);
    const prevData = prevRes.structuredContent as { confirmationId: string };
    expect(prevData.confirmationId).toMatch(/^CONF-/);

    // TOOL 6: place_order
    const placeRes = await client.callTool({
      name: 'place_order',
      arguments: { confirmationId: prevData.confirmationId }
    });
    expect(placeRes.isError).not.toBe(true);
    const orderData = placeRes.structuredContent as { orderId: string; status: string };
    expect(orderData.orderId).toMatch(/^ORD-/);
    expect(orderData.status).toBe('PLACED');

    // TOOL 7: track_order
    const trackRes = await client.callTool({
      name: 'track_order',
      arguments: { orderId: orderData.orderId }
    });
    expect(trackRes.isError).not.toBe(true);

    // TOOL 8: cancel_order
    const cancelRes = await client.callTool({
      name: 'cancel_order',
      arguments: { orderId: orderData.orderId, reason: 'Testing MCP cancel' }
    });
    expect(cancelRes.isError).not.toBe(true);
    const cancelData = cancelRes.structuredContent as { status: string };
    expect(cancelData.status).toBe('CANCELLED');

    await client.close();
  });

  it('rejects cross-user MCP session hijacking with 403 Forbidden', async () => {
    const tokenA = (
      await request(app).post('/api/eval/token').send({
        diet: 'veg',
        allergens: [],
        city: 'Bengaluru'
      })
    ).body.token as string;
    const tokenB = (
      await request(app).post('/api/eval/token').send({
        diet: 'veg',
        allergens: [],
        city: 'Bengaluru'
      })
    ).body.token as string;

    const initRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${tokenA}`
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'test-a', version: '1.0' }
        }
      })
    });
    expect(initRes.status).toBe(200);
    const sessionId = initRes.headers.get('mcp-session-id');
    expect(sessionId).toBeTruthy();

    const hijackRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${tokenB}`,
        'mcp-session-id': sessionId!
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/list',
        params: {}
      })
    });
    expect(hijackRes.status).toBe(403);
  });
});
