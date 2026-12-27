import mongoose, { Schema, Document } from 'mongoose';

export type ConfirmationStatus = 'PENDING' | 'USED' | 'EXPIRED' | 'INVALIDATED';

export interface ICartSnapshotItem {
  dishId: string;
  name: string;
  price: number;
  quantity: number;
  vegType: 'veg' | 'egg' | 'nonveg';
  allergens: string[];
  lineTotal: number;
}

export interface ICartSnapshot {
  restaurantId: string;
  restaurantName: string;
  deliveryAddress: string;
  deliveryCity: string;
  items: ICartSnapshotItem[];
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  total: number;
  estimatedDeliveryMinutes: number;
}

export interface IOrderConfirmation extends Document {
  _id: mongoose.Types.ObjectId;
  confirmationId: string;
  userId: mongoose.Types.ObjectId;
  cartSnapshotHash: string;
  cartSnapshot: ICartSnapshot;
  requiresExtraConfirmation: boolean;
  expiresAt: Date;
  usedAt: Date | null;
  status: ConfirmationStatus;
  createdAt: Date;
  updatedAt: Date;
}

const OrderConfirmationSchema = new Schema<IOrderConfirmation>(
  {
    confirmationId: { type: String, required: true, unique: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    cartSnapshotHash: { type: String, required: true },
    cartSnapshot: { type: Schema.Types.Mixed, required: true },
    requiresExtraConfirmation: { type: Boolean, required: true, default: false },
    expiresAt: { type: Date, required: true, index: true },
    usedAt: { type: Date, default: null },
    status: {
      type: String,
      enum: ['PENDING', 'USED', 'EXPIRED', 'INVALIDATED'],
      required: true,
      default: 'PENDING',
      index: true
    }
  },
  { timestamps: true }
);

OrderConfirmationSchema.index({ userId: 1, status: 1, expiresAt: 1 });

export const OrderConfirmation = mongoose.model<IOrderConfirmation>(
  'OrderConfirmation',
  OrderConfirmationSchema
);
