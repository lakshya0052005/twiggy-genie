import { EventEmitter } from 'node:events';
import { Order, type IOrder, type OrderStatus } from '../models/index.js';
import { env } from '../config/env.js';

export const ORDER_FLOW: OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED'
];

export const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PLACED: ['ACCEPTED', 'CANCELLED'],
  ACCEPTED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['OUT_FOR_DELIVERY'],
  OUT_FOR_DELIVERY: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: []
};

const STATUS_NOTES: Record<OrderStatus, string> = {
  PLACED: 'Order confirmed and sent to the restaurant.',
  ACCEPTED: 'Restaurant accepted your order.',
  PREPARING: 'Chef is freshly preparing your dishes.',
  OUT_FOR_DELIVERY: 'Delivery partner picked up your order and is on the way.',
  DELIVERED: 'Order delivered! Enjoy your meal.',
  CANCELLED: 'Order was cancelled.'
};

class OrderSimulator extends EventEmitter {
  private timers = new Map<string, NodeJS.Timeout>();
  private stepIntervalMs = env.SIMULATOR_INTERVAL_MS;

  public setStepIntervalMs(ms: number): void {
    this.stepIntervalMs = Math.max(50, ms);
  }

  public getStepIntervalMs(): number {
    return this.stepIntervalMs;
  }

  public startOrderSimulation(order: Pick<IOrder, 'orderId' | 'status'>): void {
    if (order.status === 'DELIVERED' || order.status === 'CANCELLED') return;
    if (this.timers.has(order.orderId)) return;
    this.scheduleNextStep(order.orderId);
  }

  public stopOrderSimulation(orderId: string): void {
    const existing = this.timers.get(orderId);
    if (existing) {
      clearTimeout(existing);
      this.timers.delete(orderId);
    }
  }

  public stopAll(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
  }

  public emitOrderUpdate(order: IOrder): void {
    this.emit(`order:${order.orderId}`, {
      orderId: order.orderId,
      status: order.status,
      statusHistory: order.statusHistory,
      estimatedDeliveryMinutes: order.estimatedDeliveryMinutes,
      estimatedDeliveryAt: order.estimatedDeliveryAt,
      updatedAt: order.updatedAt
    });
  }

  private scheduleNextStep(orderId: string): void {
    const timer = setTimeout(async () => {
      this.timers.delete(orderId);
      try {
        await this.advanceOrder(orderId);
      } catch (err) {
        // Ignore errors if DB disconnected during shutdown/tests
        if (env.NODE_ENV === 'development') {
          console.error(`Simulator error for ${orderId}:`, (err as Error).message);
        }
      }
    }, this.stepIntervalMs);
    timer.unref();
    this.timers.set(orderId, timer);
  }

  public async advanceOrder(orderId: string): Promise<IOrder | null> {
    const order = await Order.findOne({ orderId });
    if (!order) return null;

    if (order.status === 'DELIVERED' || order.status === 'CANCELLED') {
      return order;
    }

    const currentIdx = ORDER_FLOW.indexOf(order.status);
    if (currentIdx === -1 || currentIdx >= ORDER_FLOW.length - 1) {
      return order;
    }

    const nextStatus = ORDER_FLOW[currentIdx + 1];
    if (!ALLOWED_TRANSITIONS[order.status].includes(nextStatus)) {
      return order;
    }

    const updated = await Order.findOneAndUpdate(
      { orderId, status: order.status },
      {
        $set: { status: nextStatus },
        $push: {
          statusHistory: {
            status: nextStatus,
            timestamp: new Date(),
            note: STATUS_NOTES[nextStatus]
          }
        }
      },
      { new: true }
    );

    if (updated) {
      this.emitOrderUpdate(updated);
      if (updated.status !== 'DELIVERED' && updated.status !== 'CANCELLED') {
        this.scheduleNextStep(updated.orderId);
      }
    }

    return updated;
  }
}

export const orderSimulator = new OrderSimulator();
