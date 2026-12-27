import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { User, type DietType, type IUser } from '../models/index.js';
import { signAuthToken } from '../middleware/auth.js';
import { AppError, ConflictError, ForbiddenError, UnauthorizedError } from '../utils/errors.js';
import { normalizeAllergens } from '../utils/allergens.js';
import { normalizeCityName } from '../utils/geo.js';
import { env } from '../config/env.js';

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
  phone?: string;
  address?: string;
  city?: string;
  diet?: DietType;
  allergens?: string[];
  defaultBudget?: number;
}

export interface ProfileUpdateInput {
  name?: string;
  phone?: string;
  address?: string;
  city?: string;
  diet?: DietType;
  allergens?: string[];
  defaultBudget?: number;
  lat?: number | null;
  lng?: number | null;
}

export interface EvalTokenInput {
  diet: DietType;
  allergens?: string[];
  city: string;
  budget?: number;
  name?: string;
  address?: string;
}

export function sanitizeUserDto(user: IUser) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    phone: user.phone,
    address: user.address,
    city: user.city,
    lat: user.lat,
    lng: user.lng,
    diet: user.diet,
    allergens: user.allergens,
    defaultBudget: user.defaultBudget,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt
  };
}

export async function registerUser(input: RegisterInput) {
  const email = input.email.trim().toLowerCase();
  const existing = await User.findOne({ email }).lean();
  if (existing) {
    throw new ConflictError('An account with this email already exists', 'EMAIL_EXISTS');
  }

  const passwordHash = await bcrypt.hash(input.password, 10);
  const city = normalizeCityName(input.city || 'Bengaluru') || 'Bengaluru';

  const user = await User.create({
    name: input.name.trim(),
    email,
    passwordHash,
    phone: input.phone?.trim() ?? '',
    address: input.address?.trim() || `${city} Central`,
    city,
    diet: input.diet ?? 'veg',
    allergens: normalizeAllergens(input.allergens),
    defaultBudget: input.defaultBudget ?? 500,
    isEvalUser: false
  });

  const token = signAuthToken(user);
  return {
    token,
    user: sanitizeUserDto(user)
  };
}

export async function loginUser(emailRaw: string, password: string) {
  const email = emailRaw.trim().toLowerCase();
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user) {
    throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  const token = signAuthToken(user);
  return {
    token,
    user: sanitizeUserDto(user)
  };
}

export async function updateUserProfile(user: IUser, updates: ProfileUpdateInput) {
  if (updates.name !== undefined) user.name = updates.name.trim();
  if (updates.phone !== undefined) user.phone = updates.phone.trim();
  if (updates.address !== undefined) user.address = updates.address.trim();
  if (updates.city !== undefined) user.city = normalizeCityName(updates.city) || user.city;
  if (updates.diet !== undefined) user.diet = updates.diet;
  if (updates.allergens !== undefined) user.allergens = normalizeAllergens(updates.allergens);
  if (updates.defaultBudget !== undefined) user.defaultBudget = updates.defaultBudget;
  if (updates.lat !== undefined) user.lat = updates.lat;
  if (updates.lng !== undefined) user.lng = updates.lng;

  await user.save();
  return sanitizeUserDto(user);
}

export async function createEvalToken(input: EvalTokenInput): Promise<{ token: string; userId: string }> {
  if (!env.EVAL_TOKEN_ENABLED) {
    throw new ForbiddenError(
      'Evaluation token endpoint is disabled in this environment (EVAL_TOKEN_ENABLED=false)',
      'EVAL_TOKEN_DISABLED'
    );
  }

  if (!['veg', 'jain', 'eggetarian', 'nonveg'].includes(input.diet)) {
    throw new AppError('Invalid diet value', 400, 'INVALID_DIET');
  }

  const city = normalizeCityName(input.city);
  if (!city) {
    throw new AppError('City is required', 400, 'INVALID_CITY');
  }

  const uniqueId = crypto.randomUUID();
  const passwordHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 6);

  const user = await User.create({
    name: input.name?.trim() || `Eval User (${input.diet})`,
    email: `eval_${uniqueId}@eval.twiggygenie.local`,
    passwordHash,
    phone: '+91-9999999999',
    address: input.address?.trim() || `${city} Tech Park, ${city}`,
    city,
    diet: input.diet,
    allergens: normalizeAllergens(input.allergens),
    defaultBudget: typeof input.budget === 'number' && input.budget >= 0 ? input.budget : 500,
    isEvalUser: true
  });

  const token = signAuthToken(user);
  return {
    token,
    userId: user._id.toString()
  };
}
