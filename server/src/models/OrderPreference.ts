import mongoose, { Schema, Document } from 'mongoose';

export interface IFrequentDish {
  dishId: string;
  name: string;
  restaurantId: string;
  count: number;
  lastOrderedAt: Date;
}

export interface IFavoriteRestaurant {
  restaurantId: string;
  name: string;
  cuisine: string;
  orderCount: number;
  lastOrderedAt: Date;
}

export interface IOrderPreference extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  frequentlyOrderedDishes: IFrequentDish[];
  favoriteRestaurants: IFavoriteRestaurant[];
  orderHistorySummary: {
    totalOrders: number;
    totalSpend: number;
    avgOrderValue: number;
    preferredCuisines: string[];
    lastOrderAt: Date | null;
  };
  createdAt: Date;
  updatedAt: Date;
}

const OrderPreferenceSchema = new Schema<IOrderPreference>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
    frequentlyOrderedDishes: {
      type: [
        new Schema<IFrequentDish>(
          {
            dishId: { type: String, required: true },
            name: { type: String, required: true },
            restaurantId: { type: String, required: true },
            count: { type: Number, required: true, default: 1 },
            lastOrderedAt: { type: Date, required: true }
          },
          { _id: false }
        )
      ],
      default: []
    },
    favoriteRestaurants: {
      type: [
        new Schema<IFavoriteRestaurant>(
          {
            restaurantId: { type: String, required: true },
            name: { type: String, required: true },
            cuisine: { type: String, required: true },
            orderCount: { type: Number, required: true, default: 1 },
            lastOrderedAt: { type: Date, required: true }
          },
          { _id: false }
        )
      ],
      default: []
    },
    orderHistorySummary: {
      totalOrders: { type: Number, default: 0 },
      totalSpend: { type: Number, default: 0 },
      avgOrderValue: { type: Number, default: 0 },
      preferredCuisines: { type: [String], default: [] },
      lastOrderAt: { type: Date, default: null }
    }
  },
  { timestamps: true }
);

export const OrderPreference = mongoose.model<IOrderPreference>(
  'OrderPreference',
  OrderPreferenceSchema
);
