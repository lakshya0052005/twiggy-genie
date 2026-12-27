import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireSseAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import {
  cancelOrder,
  findUserOrder,
  formatOrderDto,
  listUserOrders,
  placeOrder,
  previewOrder,
  trackOrder
} from '../services/orderService.js';
import { orderSimulator } from '../simulator/orderSimulator.js';

export const orderRouter = Router();

const previewSchema = z.object({
  deliveryAddress: z.string().trim().max(300).optional(),
  extraAllergens: z.array(z.string()).optional()
});

const placeSchema = z.object({
  confirmationId: z.string().trim().min(1, 'confirmationId is required'),
  confirmHighValue: z.boolean().optional().default(false),
  extraAllergens: z.array(z.string()).optional()
});

const cancelSchema = z.object({
  reason: z.string().trim().max(300).optional()
});

orderRouter.get('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const orders = await listUserOrders(req.user!);
    res.json({ orders });
  } catch (err) {
    next(err);
  }
});

orderRouter.post('/preview', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = previewSchema.parse(req.body ?? {});
    const preview = await previewOrder(req.user!, body);
    res.json(preview);
  } catch (err) {
    next(err);
  }
});

orderRouter.post('/place', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = placeSchema.parse(req.body);
    const order = await placeOrder(req.user!, body);
    res.status(201).json({ order });
  } catch (err) {
    next(err);
  }
});

orderRouter.get('/:id/track', requireSseAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const acceptsStream =
      req.headers.accept?.includes('text/event-stream') || req.query.stream === 'true';

    if (!acceptsStream) {
      const tracking = await trackOrder(req.user!, req.params.id);
      res.json(tracking);
      return;
    }

    const order = await findUserOrder(req.user!, req.params.id);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const sendEvent = (eventName: string, data: unknown) => {
      res.write(`event: ${eventName}\n`);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    sendEvent('status', {
      orderId: order.orderId,
      status: order.status,
      statusHistory: order.statusHistory,
      estimatedDeliveryMinutes: order.estimatedDeliveryMinutes,
      estimatedDeliveryAt: order.estimatedDeliveryAt,
      updatedAt: order.updatedAt
    });

    if (order.status === 'DELIVERED' || order.status === 'CANCELLED') {
      sendEvent('complete', { orderId: order.orderId, status: order.status });
      res.end();
      return;
    }

    const channel = `order:${order.orderId}`;
    const listener = (payload: { status: string }) => {
      sendEvent('status', payload);
      if (payload.status === 'DELIVERED' || payload.status === 'CANCELLED') {
        sendEvent('complete', payload);
        cleanup();
        res.end();
      }
    };

    const heartbeat = setInterval(() => {
      res.write(': heartbeat\n\n');
    }, 15000);
    heartbeat.unref();

    const cleanup = () => {
      clearInterval(heartbeat);
      orderSimulator.off(channel, listener);
    };

    orderSimulator.on(channel, listener);
    req.on('close', cleanup);
  } catch (err) {
    next(err);
  }
});

orderRouter.get('/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const order = await findUserOrder(req.user!, req.params.id);
    res.json({ order: formatOrderDto(order) });
  } catch (err) {
    next(err);
  }
});

orderRouter.post('/:id/cancel', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = cancelSchema.parse(req.body ?? {});
    const result = await cancelOrder(req.user!, req.params.id, body.reason);
    res.json(result);
  } catch (err) {
    next(err);
  }
});
