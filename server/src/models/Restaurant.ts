import mongoose, { Schema, Document } from 'mongoose';

export interface IRestaurantLocation {
  address: string;
  lat: number;
  lng: number;
  coordinates: [number, number]; // [lng, lat]
}

export interface IRestaurantDeliveryInfo {
  baseFee: number;
  estimatedPrepBufferMinutes: number;
  acceptsOrders: boolean;
}

export interface IRestaurant extends Document {
  _id: mongoose.Types.ObjectId;
  id: string;
  name: string;
  description: string;
  cuisine: string;
  location: IRestaurantLocation;
  city: string;
  rating: number;
  isOpen: boolean;
  openingHours: string;
  deliveryInfo: IRestaurantDeliveryInfo;
  menuReferences: mongoose.Types.ObjectId[];
  priceBand: number;
  createdAt: Date;
  updatedAt: Date;
}

const RestaurantSchema = new Schema<IRestaurant>(
  {
    id: { type: String, required: true, unique: true, trim: true, index: true },
    name: { type: String, required: true, trim: true, index: true },
    description: { type: String, required: true, default: '' },
    cuisine: { type: String, required: true, trim: true, index: true },
    location: {
      address: { type: String, default: '' },
      lat: { type: Number, required: true },
      lng: { type: Number, required: true },
      coordinates: { type: [Number], required: true }
    },
    city: { type: String, required: true, trim: true, index: true },
    rating: { type: Number, required: true, min: 0, max: 5, index: true },
    isOpen: { type: Boolean, required: true, default: true, index: true },
    openingHours: { type: String, required: true, default: '10:00-23:00' },
    deliveryInfo: {
      baseFee: { type: Number, default: 20 },
      estimatedPrepBufferMinutes: { type: Number, default: 5 },
      acceptsOrders: { type: Boolean, default: true }
    },
    menuReferences: [{ type: Schema.Types.ObjectId, ref: 'Dish' }],
    priceBand: { type: Number, default: 2, min: 1, max: 4 }
  },
  { timestamps: true }
);

RestaurantSchema.index({ city: 1, cuisine: 1, isOpen: 1, rating: -1 });

export const Restaurant = mongoose.model<IRestaurant>('Restaurant', RestaurantSchema);
