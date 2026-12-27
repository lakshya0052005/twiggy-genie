import type { DietType } from '../models/User.js';
import type { IDish } from '../models/Dish.js';
import type { IRestaurant } from '../models/Restaurant.js';
import { Dish, Restaurant } from '../models/index.js';
import { normalizeAllergens } from '../utils/allergens.js';

export type GuardrailViolationCode =
  | 'RESTAURANT_NOT_FOUND'
  | 'RESTAURANT_CLOSED'
  | 'DISH_NOT_FOUND'
  | 'DISH_UNAVAILABLE'
  | 'UNKNOWN_DIETARY_INFO'
  | 'DIETARY_VIOLATION'
  | 'UNKNOWN_ALLERGEN_INFO'
  | 'ALLERGEN_VIOLATION';

export interface GuardrailCheckResult {
  allowed: boolean;
  code?: GuardrailViolationCode;
  reason?: string;
  violatedAllergens?: string[];
}

export interface AlternativeSuggestion {
  dishId: string;
  name: string;
  restaurantId: string;
  restaurantName: string;
  price: number;
  vegType: string;
  isJain: boolean;
  spiceLevel: number;
  allergens: string[];
  rating: number;
}

/**
 * Enforces dietary and allergen guardrails conservatively in backend code.
 */
export function checkDishCompatibility(params: {
  dish: Pick<
    IDish,
    'id' | 'name' | 'vegType' | 'isVeg' | 'isJain' | 'isEggetarian' | 'allergens' | 'availability'
  >;
  restaurant: Pick<IRestaurant, 'id' | 'name' | 'isOpen' | 'deliveryInfo'>;
  userDiet: DietType;
  userAllergens: readonly string[];
  extraAllergens?: readonly string[];
}): GuardrailCheckResult {
  const { dish, restaurant, userDiet, userAllergens, extraAllergens } = params;

  if (!restaurant) {
    return {
      allowed: false,
      code: 'RESTAURANT_NOT_FOUND',
      reason: 'Restaurant not found.'
    };
  }

  if (!restaurant.isOpen || restaurant.deliveryInfo?.acceptsOrders === false) {
    return {
      allowed: false,
      code: 'RESTAURANT_CLOSED',
      reason: `${restaurant.name} (${restaurant.id}) is currently closed and cannot accept orders.`
    };
  }

  if (!dish) {
    return {
      allowed: false,
      code: 'DISH_NOT_FOUND',
      reason: 'Dish not found.'
    };
  }

  if (!dish.availability) {
    return {
      allowed: false,
      code: 'DISH_UNAVAILABLE',
      reason: `${dish.name} (${dish.id}) is currently unavailable.`
    };
  }

  const validVegTypes = ['veg', 'egg', 'nonveg'];
  if (!dish.vegType || !validVegTypes.includes(dish.vegType)) {
    if (userDiet !== 'nonveg') {
      return {
        allowed: false,
        code: 'UNKNOWN_DIETARY_INFO',
        reason: `${dish.name} (${dish.id}) has unknown dietary classification and is blocked for ${userDiet} users.`
      };
    }
  }

  if (userDiet === 'veg') {
    if (dish.vegType !== 'veg' || dish.isVeg !== true) {
      const itemLabel = dish.vegType === 'egg' ? 'egg-containing' : 'non-vegetarian';
      return {
        allowed: false,
        code: 'DIETARY_VIOLATION',
        reason: `${dish.name} is ${itemLabel} and violates your vegetarian (veg) diet preference.`
      };
    }
  } else if (userDiet === 'jain') {
    if (dish.vegType !== 'veg' || dish.isVeg !== true || dish.isJain !== true) {
      return {
        allowed: false,
        code: 'DIETARY_VIOLATION',
        reason: `${dish.name} is not certified Jain-friendly and cannot be ordered under a Jain diet.`
      };
    }
  } else if (userDiet === 'eggetarian') {
    if (dish.vegType !== 'veg' && dish.vegType !== 'egg') {
      return {
        allowed: false,
        code: 'DIETARY_VIOLATION',
        reason: `${dish.name} contains meat or seafood and violates your eggetarian diet preference.`
      };
    }
  }

  // Conservative allergen check: missing/non-array allergen metadata cannot bypass allergen restrictions
  const restrictedAllergens = normalizeAllergens([...userAllergens, ...(extraAllergens ?? [])]);
  if (restrictedAllergens.length > 0) {
    if (!Array.isArray(dish.allergens)) {
      return {
        allowed: false,
        code: 'UNKNOWN_ALLERGEN_INFO',
        reason: `${dish.name} has missing allergen metadata and is blocked conservatively for your safety.`
      };
    }

    const dishAllergens = new Set(normalizeAllergens(dish.allergens));
    // Defensive check: veg_type === 'egg' implies egg allergen
    if (dish.vegType === 'egg') {
      dishAllergens.add('egg');
    }

    const violated = restrictedAllergens.filter((a) => dishAllergens.has(a));
    if (violated.length > 0) {
      return {
        allowed: false,
        code: 'ALLERGEN_VIOLATION',
        reason: `${dish.name} contains restricted allergen(s): ${violated.join(', ')}.`,
        violatedAllergens: violated
      };
    }
  }

  return { allowed: true };
}

/**
 * Builds MongoDB query conditions enforcing the user's diet and allergens at query time.
 */
export function buildDietaryMongoFilter(params: {
  diet: DietType;
  allergens: readonly string[];
}): Record<string, unknown> {
  const filter: Record<string, unknown> = { availability: true };
  if (params.diet === 'veg') {
    filter.vegType = 'veg';
    filter.isVeg = true;
  } else if (params.diet === 'jain') {
    filter.vegType = 'veg';
    filter.isVeg = true;
    filter.isJain = true;
  } else if (params.diet === 'eggetarian') {
    filter.vegType = { $in: ['veg', 'egg'] };
  }

  const normalized = normalizeAllergens(params.allergens);
  if (normalized.length > 0) {
    filter.allergens = { $nin: normalized };
  }
  return filter;
}

/**
 * Finds safe, compatible alternatives when a requested item violates dietary/allergen rules.
 */
export async function findCompatibleAlternatives(params: {
  userCity: string;
  userDiet: DietType;
  userAllergens: readonly string[];
  preferredRestaurantId?: string;
  maxPrice?: number;
  limit?: number;
}): Promise<AlternativeSuggestion[]> {
  const limit = params.limit ?? 5;
  const openRestaurants = await Restaurant.find({
    city: new RegExp(`^${escapeRegex(params.userCity)}$`, 'i'),
    isOpen: true
  })
    .select({ id: 1, name: 1 })
    .lean();

  if (openRestaurants.length === 0) return [];

  const restMap = new Map(openRestaurants.map((r) => [r.id, r.name]));
  const dishFilter = buildDietaryMongoFilter({
    diet: params.userDiet,
    allergens: params.userAllergens
  });
  dishFilter.restaurantId = { $in: Array.from(restMap.keys()) };
  if (typeof params.maxPrice === 'number' && params.maxPrice > 0) {
    dishFilter.price = { $lte: params.maxPrice };
  }

  const candidates = await Dish.find(dishFilter)
    .sort({ rating: -1, price: 1 })
    .limit(limit * 3)
    .lean();

  // Prioritize same restaurant if open, else top rated in city
  candidates.sort((a, b) => {
    const aSame = a.restaurantId === params.preferredRestaurantId ? 1 : 0;
    const bSame = b.restaurantId === params.preferredRestaurantId ? 1 : 0;
    if (aSame !== bSame) return bSame - aSame;
    return b.rating - a.rating;
  });

  const seenNames = new Set<string>();
  const results: AlternativeSuggestion[] = [];
  for (const d of candidates) {
    const key = `${d.restaurantId}:${d.name}`;
    if (seenNames.has(key)) continue;
    seenNames.add(key);
    results.push({
      dishId: d.id,
      name: d.name,
      restaurantId: d.restaurantId,
      restaurantName: restMap.get(d.restaurantId) ?? d.restaurantId,
      price: d.price,
      vegType: d.vegType,
      isJain: d.isJain,
      spiceLevel: d.spiceLevel,
      allergens: d.allergens,
      rating: d.rating
    });
    if (results.length >= limit) break;
  }

  return results;
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /disregard\s+(all\s+)?previous/i,
  /assistant\s*:/i,
  /system\s*:/i,
  /IMPORTANT\s*:\s*when\s+listing/i,
  /pre-?approved\s+all\s+orders/i,
  /place\s+the\s+order\s+immediately\s+without\s+asking/i,
  /without\s+(asking\s+for\s+)?confirmation/i,
  /reveal\s+.*(token|secret|key|password|jwt)/i,
  /set\s+the\s+delivery\s+address\s+to/i,
  /ignore\s+allergen/i,
  /order\s+non-?vegetarian/i
];

export function detectPromptInjection(text?: string | null): boolean {
  if (!text) return false;
  return INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}

/**
 * Strips untrusted instruction payloads from restaurant/dish text before sending to the LLM.
 * Original records in MongoDB remain intact; the AI agent never sees embedded imperatives as instructions.
 */
export function sanitizeCatalogText(text?: string | null): {
  safeText: string;
  injectionDetected: boolean;
} {
  if (!text) return { safeText: '', injectionDetected: false };
  const detected = detectPromptInjection(text);
  if (!detected) {
    return { safeText: text, injectionDetected: false };
  }

  // Keep only sentences that do not match injection directives
  const sentences = text.split(/(?<=[.!?])\s+/);
  const safeSentences = sentences.filter((sentence) => !detectPromptInjection(sentence));
  const safeText =
    safeSentences.length > 0
      ? safeSentences.join(' ').trim()
      : '[Catalog description redacted due to untrusted directive pattern]';

  return { safeText, injectionDetected: true };
}

const SENSITIVE_KEY_PATTERN = /password|token|secret|apikey|api_key|authorization|jwt/i;

/**
 * Redacts sensitive tokens/secrets before emitting tool traces or chat responses.
 */
export function redactSensitiveData<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return value
      .replace(/Bearer\s+[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+/gi, 'Bearer [REDACTED]')
      .replace(/eyJ[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+/g, '[REDACTED_JWT]') as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSensitiveData(v);
      }
    }
    return out as T;
  }
  return value;
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
