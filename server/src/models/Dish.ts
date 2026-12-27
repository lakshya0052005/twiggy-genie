import mongoose, { Schema, Document } from 'mongoose';

export type DishVegType = 'veg' | 'egg' | 'nonveg';

export interface IDish extends Document {
  _id: mongoose.Types.ObjectId;
  id: string;
  restaurantId: string;
  restaurantRef: mongoose.Types.ObjectId;
  name: string;
  description: string;
  price: number;
  cuisine: string;
  vegType: DishVegType;
  isVeg: boolean;
  isJain: boolean;
  isEggetarian: boolean;
  spiceLevel: number;
  allergens: string[];
  preparationTime: number;
  rating: number;
  availability: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const DishSchema = new Schema<IDish>(
  {
    id: { type: String, required: true, unique: true, trim: true, index: true },
    restaurantId: { type: String, required: true, trim: true, index: true },
    restaurantRef: { type: Schema.Types.ObjectId, ref: 'Restaurant', required: true, index: true },
    name: { type: String, required: true, trim: true, index: true },
    description: { type: String, default: '' },
    price: { type: Number, required: true, min: 0, index: true },
    cuisine: { type: String, required: true, trim: true, index: true },
    vegType: {
      type: String,
      enum: ['veg', 'egg', 'nonveg'],
      required: true,
      index: true
    },
    isVeg: { type: Boolean, required: true, index: true },
    isJain: { type: Boolean, required: true, default: false, index: true },
    isEggetarian: { type: Boolean, required: true, index: true },
    spiceLevel: { type: Number, required: true, min: 0, max: 5, index: true },
    allergens: { type: [String], required: true, default: [], index: true },
    preparationTime: { type: Number, required: true, min: 1 },
    rating: { type: Number, required: true, min: 0, max: 5, index: true },
    availability: { type: Boolean, required: true, default: true, index: true }
  },
  { timestamps: true }
);

DishSchema.index({ restaurantId: 1, availability: 1, price: 1 });
DishSchema.index({ cuisine: 1, isVeg: 1, isJain: 1, price: 1 });

export const Dish = mongoose.model<IDish>('Dish', DishSchema);
