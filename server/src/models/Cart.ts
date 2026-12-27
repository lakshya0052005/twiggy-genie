import mongoose, { Schema, Document } from 'mongoose';
import type { DishVegType } from './Dish.js';

export interface ICartItem {
  _id: mongoose.Types.ObjectId;
  dishId: string;
  dishRef: mongoose.Types.ObjectId;
  name: string;
  price: number;
  quantity: number;
  vegType: DishVegType;
  isVeg: boolean;
  isJain: boolean;
  isEggetarian: boolean;
  spiceLevel: number;
  allergens: string[];
  preparationTime: number;
  lineTotal: number;
}

export interface ICart extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  restaurantId: string | null;
  restaurantName: string | null;
  restaurantRef: mongoose.Types.ObjectId | null;
  items: mongoose.Types.DocumentArray<ICartItem & mongoose.Types.Subdocument>;
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  total: number;
  updatedAt: Date;
}

const CartItemSchema = new Schema<ICartItem>(
  {
    dishId: { type: String, required: true },
    dishRef: { type: Schema.Types.ObjectId, ref: 'Dish', required: true },
    name: { type: String, required: true },
    price: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1, max: 50 },
    vegType: { type: String, enum: ['veg', 'egg', 'nonveg'], required: true },
    isVeg: { type: Boolean, required: true },
    isJain: { type: Boolean, required: true },
    isEggetarian: { type: Boolean, required: true },
    spiceLevel: { type: Number, required: true },
    allergens: { type: [String], default: [] },
    preparationTime: { type: Number, required: true },
    lineTotal: { type: Number, required: true, min: 0 }
  },
  { _id: true }
);

const CartSchema = new Schema<ICart>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
    restaurantId: { type: String, default: null },
    restaurantName: { type: String, default: null },
    restaurantRef: { type: Schema.Types.ObjectId, ref: 'Restaurant', default: null },
    items: { type: [CartItemSchema], default: [] },
    subtotal: { type: Number, required: true, default: 0, min: 0 },
    deliveryFee: { type: Number, required: true, default: 0, min: 0 },
    taxes: { type: Number, required: true, default: 0, min: 0 },
    total: { type: Number, required: true, default: 0, min: 0 }
  },
  { timestamps: { createdAt: false, updatedAt: true } }
);

export const Cart = mongoose.model<ICart>('Cart', CartSchema);
