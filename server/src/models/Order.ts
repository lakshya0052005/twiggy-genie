import mongoose, { Schema, Document } from 'mongoose';
import type { DishVegType } from './Dish.js';

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface IOrderItem {
  dishId: string;
  dishRef: mongoose.Types.ObjectId;
  name: string;
  price: number;
  quantity: number;
  vegType: DishVegType;
  allergens: string[];
  lineTotal: number;
}

export interface IOrderStatusHistoryEntry {
  status: OrderStatus;
  timestamp: Date;
  note: string;
}

export interface IOrder extends Document {
  _id: mongoose.Types.ObjectId;
  orderId: string;
  userId: mongoose.Types.ObjectId;
  restaurantId: string;
  restaurantName: string;
  restaurantRef: mongoose.Types.ObjectId;
  items: IOrderItem[];
  deliveryAddress: string;
  deliveryCity: string;
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  total: number;
  status: OrderStatus;
  statusHistory: IOrderStatusHistoryEntry[];
  estimatedDeliveryMinutes: number;
  estimatedDeliveryAt: Date;
  confirmationId: string;
  cancellationReason: string | null;
  cancelledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const OrderItemSchema = new Schema<IOrderItem>(
  {
    dishId: { type: String, required: true },
    dishRef: { type: Schema.Types.ObjectId, ref: 'Dish', required: true },
    name: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1 },
    vegType: { type: String, enum: ['veg', 'egg', 'nonveg'], required: true },
    allergens: { type: [String], default: [] },
    lineTotal: { type: Number, required: true, min: 0 }
  },
  { _id: false }
);

const StatusHistorySchema = new Schema<IOrderStatusHistoryEntry>(
  {
    status: {
      type: String,
      enum: ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'],
      required: true
    },
    timestamp: { type: Date, required: true, default: Date.now },
    note: { type: String, default: '' }
  },
  { _id: false }
);

const OrderSchema = new Schema<IOrder>(
  {
    orderId: { type: String, required: true, unique: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    restaurantId: { type: String, required: true, index: true },
    restaurantName: { type: String, required: true },
    restaurantRef: { type: Schema.Types.ObjectId, ref: 'Restaurant', required: true },
    items: { type: [OrderItemSchema], required: true },
    deliveryAddress: { type: String, required: true },
    deliveryCity: { type: String, required: true },
    subtotal: { type: Number, required: true, min: 0 },
    deliveryFee: { type: Number, required: true, min: 0 },
    taxes: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'],
      required: true,
      default: 'PLACED',
      index: true
    },
    statusHistory: { type: [StatusHistorySchema], required: true, default: [] },
    estimatedDeliveryMinutes: { type: Number, required: true, min: 1 },
    estimatedDeliveryAt: { type: Date, required: true },
    confirmationId: { type: String, required: true, unique: true, index: true },
    cancellationReason: { type: String, default: null },
    cancelledAt: { type: Date, default: null }
  },
  { timestamps: true }
);

OrderSchema.index({ userId: 1, createdAt: -1 });

export const Order = mongoose.model<IOrder>('Order', OrderSchema);
