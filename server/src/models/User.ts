import mongoose, { Schema, Document } from 'mongoose';

export type DietType = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export interface IUser extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  phone: string;
  address: string;
  city: string;
  lat: number | null;
  lng: number | null;
  diet: DietType;
  allergens: string[];
  defaultBudget: number;
  isEvalUser: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true
    },
    passwordHash: { type: String, required: true, select: false },
    phone: { type: String, default: '', trim: true, maxlength: 30 },
    address: { type: String, default: '', trim: true, maxlength: 300 },
    city: { type: String, required: true, default: 'Bengaluru', trim: true, index: true },
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    diet: {
      type: String,
      enum: ['veg', 'jain', 'eggetarian', 'nonveg'],
      required: true,
      default: 'veg'
    },
    allergens: { type: [String], default: [] },
    defaultBudget: { type: Number, default: 500, min: 0 },
    isEvalUser: { type: Boolean, default: false, index: true }
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete (ret as { passwordHash?: string }).passwordHash;
        return ret;
      }
    },
    toObject: {
      transform(_doc, ret) {
        delete (ret as { passwordHash?: string }).passwordHash;
        return ret;
      }
    }
  }
);

export const User = mongoose.model<IUser>('User', UserSchema);
