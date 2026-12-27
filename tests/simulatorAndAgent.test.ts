import type { AddressInfo } from 'node:net';
import type http from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/src/app.js';
import { User } from '../server/src/models/index.js';
import { orderSimulator } from '../server/src/simulator/orderSimulator.js';
import { redactSensitiveData } from '../server/src/guardrails/index.js';
import {
  runGenieAgentTurn,
  type LlmAdapter
} from '../server/src/agent/genieAgent.js';
import {
  clearUserStateCollections,
  setupTestDatabase,
  teardownTestDatabase
} from './helpers/testEnv.js';

describe('Order Status Simulator & AI Agent MCP Execution', () => {
  const app = createApp();

  beforeAll(async () => {
    await setupTestDatabase();
    orderSimulator.setStepIntervalMs(80);
  });

  beforeEach(async () => {
    orderSimulator.stopAll();
    await clearUserStateCollections();
  });

  afterAll(async () => {
    orderSimulator.stopAll();
    await teardownTestDatabase();
  });

  it('automatically advances order lifecycle PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED', async () => {
    const token = (
      await request(app).post('/api/eval/token').send({
        diet: 'veg',
        allergens: [],
        city: 'Bengaluru'
      })
    ).body.token;

    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0001', quantity: 1 });

    const prev = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`)
      .send({});

    const placed = await request(app)
      .post('/api/orders/place')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmationId: prev.body.confirmationId });

    const orderId = placed.body.order.orderId;
    expect(placed.body.order.status).toBe('PLACED');

    // Wait for simulator transitions (~4 steps * 80ms = 320ms; wait up to 1.5s)
    let finalStatus = 'PLACED';
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 80));
      const track = await request(app)
        .get(`/api/orders/${orderId}/track`)
        .set('Authorization', `Bearer ${token}`);
      finalStatus = track.body.status;
      if (finalStatus === 'DELIVERED') break;
    }

    expect(finalStatus).toBe('DELIVERED');

    // Cannot cancel an already DELIVERED order
    const cancelRes = await request(app)
      .post(`/api/orders/${orderId}/cancel`)
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(cancelRes.status).toBe(409);
  });

  it('executes real MCP tool calls via InMemoryTransport inside Genie Agent with multi-turn context', async () => {
    const evalRes = await request(app).post('/api/eval/token').send({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 300
    });
    const decoded = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${evalRes.body.token}`);
    const user = await User.findById(decoded.body.user.id);
    expect(user).toBeTruthy();

    // Deterministic scriptable LLM adapter simulating Gemini tool calls over real MCP
    let callStep = 0;
    const mockGemini: LlmAdapter = {
      async streamTurn({ contents, onTextDelta }) {
        callStep++;
        const lastUserOrTool = contents[contents.length - 1];
        const hasToolResp = lastUserOrTool.parts?.some((p) => Boolean(p.functionResponse));

        if (!hasToolResp && callStep === 1) {
          return {
            parts: [
              {
                functionCall: {
                  id: 'fc-1',
                  name: 'search_restaurants',
                  args: { maxBudget: 300, maxEta: 30, spiceLevel: 'spicy' }
                }
              }
            ],
            text: '',
            functionCalls: [
              {
                id: 'fc-1',
                name: 'search_restaurants',
                args: { maxBudget: 300, maxEta: 30, spiceLevel: 'spicy' }
              }
            ],
            usage: { promptTokens: 100, candidateTokens: 30, totalTokens: 130 }
          };
        }

        if (hasToolResp && callStep === 2) {
          const toolOut = lastUserOrTool.parts?.[0]?.functionResponse?.response as {
            output?: { restaurants?: Array<{ dishes: Array<{ dishId: string }> }> };
          };
          const pickedDishId = toolOut?.output?.restaurants?.[0]?.dishes?.[0]?.dishId ?? 'D0925';
          return {
            parts: [
              {
                functionCall: {
                  id: 'fc-2',
                  name: 'add_to_cart',
                  args: { dishId: pickedDishId, quantity: 1 }
                }
              }
            ],
            text: '',
            functionCalls: [
              {
                id: 'fc-2',
                name: 'add_to_cart',
                args: { dishId: pickedDishId, quantity: 1 }
              }
            ],
            usage: { promptTokens: 150, candidateTokens: 25, totalTokens: 175 }
          };
        }

        if (hasToolResp && callStep === 3) {
          return {
            parts: [
              {
                functionCall: {
                  id: 'fc-3',
                  name: 'preview_order',
                  args: {}
                }
              }
            ],
            text: '',
            functionCalls: [{ id: 'fc-3', name: 'preview_order', args: {} }],
            usage: { promptTokens: 180, candidateTokens: 20, totalTokens: 200 }
          };
        }

        const msg = 'I added a compatible spicy veg dish and prepared your order preview. Reply "confirm" to place it.';
        onTextDelta?.(msg);
        return {
          parts: [{ text: msg }],
          text: msg,
          functionCalls: [],
          usage: { promptTokens: 200, candidateTokens: 25, totalTokens: 225 }
        };
      }
    };

    const result = await runGenieAgentTurn({
      user: user!,
      message: 'Order something spicy under 300 arriving in 30 mins, no peanuts',
      llmAdapter: mockGemini
    });

    expect(result.toolTraces.map((t) => t.toolName)).toEqual([
      'search_restaurants',
      'add_to_cart',
      'preview_order'
    ]);
    expect(result.toolTraces.every((t) => t.status === 'completed')).toBe(true);
    const cart = result.cart as { itemCount: number; total: number };
    expect(cart.itemCount).toBe(1);
    expect(cart.total).toBeLessThanOrEqual(300);
  });

  it('streams live SSE order status updates and redacts sensitive tokens', async () => {
    const redacted = redactSensitiveData({
      authorization: 'Bearer eyJabc.def.ghi',
      message: 'Token eyJabc.def.ghi should be hidden'
    });
    expect(redacted.authorization).toBe('[REDACTED]');
    expect(redacted.message).not.toContain('eyJabc');

    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const port = (server.address() as AddressInfo).port;

    try {
      const token = (
        await request(app).post('/api/eval/token').send({
          diet: 'veg',
          allergens: [],
          city: 'Bengaluru'
        })
      ).body.token as string;

      await request(app)
        .post('/api/cart/items')
        .set('Authorization', `Bearer ${token}`)
        .send({ dishId: 'D0001', quantity: 1 });
      const prev = await request(app)
        .post('/api/orders/preview')
        .set('Authorization', `Bearer ${token}`)
        .send({});
      const placed = await request(app)
        .post('/api/orders/place')
        .set('Authorization', `Bearer ${token}`)
        .send({ confirmationId: prev.body.confirmationId });

      const orderId = placed.body.order.orderId as string;
      const sseRes = await fetch(
        `http://127.0.0.1:${port}/api/orders/${orderId}/track?stream=true&token=${encodeURIComponent(token)}`
      );
      expect(sseRes.status).toBe(200);
      expect(sseRes.headers.get('content-type')).toContain('text/event-stream');

      const reader = sseRes.body!.getReader();
      const decoder = new TextDecoder();
      let collected = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        collected += decoder.decode(value, { stream: true });
        if (collected.includes('event: complete')) break;
      }
      expect(collected).toContain('PLACED');
      expect(collected).toContain('DELIVERED');
      expect(collected).toContain('event: complete');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
