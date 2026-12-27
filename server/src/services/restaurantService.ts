import mongoose from 'mongoose';
import {
  Dish,
  Restaurant,
  type DietType,
  type IDish,
  type IRestaurant,
  type IUser
} from '../models/index.js';
import {
  buildDietaryMongoFilter,
  escapeRegex,
  sanitizeCatalogText
} from '../guardrails/index.js';
import { normalizeAllergens } from '../utils/allergens.js';
import {
  calculateDeliveryEta,
  calculateDeliveryFee,
  calculateTaxes,
  normalizeCityName
} from '../utils/geo.js';
import { NotFoundError } from '../utils/errors.js';

export interface SearchRestaurantsParams {
  city?: string;
  cuisine?: string;
  query?: string;
  diet?: DietType;
  maxBudget?: number;
  minRating?: number;
  maxEta?: number;
  spiceLevel?: number | string;
  minSpiceLevel?: number;
  maxSpiceLevel?: number;
  allergens?: string[];
  includeClosed?: boolean;
  limit?: number;
}

const DIET_STRICTNESS: Record<DietType, number> = {
  jain: 3,
  veg: 2,
  eggetarian: 1,
  nonveg: 0
};

/**
 * Resolves the strictest applicable diet between the authenticated user's profile and search filter.
 * Prevents weakening the user's dietary restrictions via query params or tool arguments.
 */
export function resolveEffectiveDiet(userDiet: DietType, requestedDiet?: DietType): DietType {
  if (!requestedDiet) return userDiet;
  return DIET_STRICTNESS[requestedDiet] > DIET_STRICTNESS[userDiet] ? requestedDiet : userDiet;
}

export async function findRestaurantByIdentifier(idOrObjectId: string): Promise<IRestaurant | null> {
  const trimmed = idOrObjectId.trim();
  const byDatasetId = await Restaurant.findOne({ id: trimmed });
  if (byDatasetId) return byDatasetId;
  if (mongoose.isValidObjectId(trimmed)) {
    return Restaurant.findById(trimmed);
  }
  return null;
}

export async function findDishByIdentifier(idOrObjectId: string): Promise<IDish | null> {
  const trimmed = idOrObjectId.trim();
  const byDatasetId = await Dish.findOne({ id: trimmed });
  if (byDatasetId) return byDatasetId;
  if (mongoose.isValidObjectId(trimmed)) {
    return Dish.findById(trimmed);
  }
  return null;
}

function parseSpiceFilter(params: SearchRestaurantsParams): Record<string, number> | null {
  const cond: Record<string, number> = {};
  if (typeof params.minSpiceLevel === 'number') {
    cond.$gte = params.minSpiceLevel;
  }
  if (typeof params.maxSpiceLevel === 'number') {
    cond.$lte = params.maxSpiceLevel;
  }
  if (params.spiceLevel !== undefined && params.spiceLevel !== '') {
    if (typeof params.spiceLevel === 'string') {
      const lower = params.spiceLevel.trim().toLowerCase();
      if (lower === 'mild' || lower === 'low') {
        cond.$lte = 1;
      } else if (lower === 'medium') {
        cond.$gte = 2;
        cond.$lte = 3;
      } else if (lower === 'spicy' || lower === 'hot' || lower === 'high') {
        cond.$gte = 3;
      } else {
        const parsed = Number(lower);
        if (!Number.isNaN(parsed)) {
          if (parsed >= 3) cond.$gte = parsed;
          else if (parsed <= 1) cond.$lte = parsed;
          else cond.$eq = parsed;
        }
      }
    } else if (typeof params.spiceLevel === 'number' && !Number.isNaN(params.spiceLevel)) {
      if (params.spiceLevel >= 3) cond.$gte = params.spiceLevel;
      else if (params.spiceLevel <= 1) cond.$lte = params.spiceLevel;
      else cond.$eq = params.spiceLevel;
    }
  }
  return Object.keys(cond).length > 0 ? cond : null;
}

export async function searchRestaurants(params: SearchRestaurantsParams, user: IUser) {
  const effectiveCity = normalizeCityName(params.city || user.city);
  const effectiveDiet = resolveEffectiveDiet(user.diet, params.diet);
  const effectiveAllergens = normalizeAllergens([
    ...user.allergens,
    ...(params.allergens ?? [])
  ]);

  const restaurantFilter: Record<string, unknown> = {};
  if (effectiveCity) {
    restaurantFilter.city = new RegExp(`^${escapeRegex(effectiveCity)}$`, 'i');
  }
  if (params.cuisine) {
    restaurantFilter.cuisine = new RegExp(escapeRegex(params.cuisine.trim()), 'i');
  }
  if (typeof params.minRating === 'number' && params.minRating > 0) {
    restaurantFilter.rating = { $gte: params.minRating };
  }
  if (!params.includeClosed) {
    restaurantFilter.isOpen = true;
  }

  const restaurants = await Restaurant.find(restaurantFilter)
    .sort({ rating: -1, id: 1 })
    .lean();

  if (restaurants.length === 0) {
    return {
      city: effectiveCity,
      effectiveDiet,
      effectiveAllergens,
      totalMatches: 0,
      restaurants: []
    };
  }

  const restaurantIds = restaurants.map((r) => r.id);
  const dishFilter = buildDietaryMongoFilter({
    diet: effectiveDiet,
    allergens: effectiveAllergens
  });
  dishFilter.restaurantId = { $in: restaurantIds };

  if (typeof params.maxBudget === 'number' && params.maxBudget > 0) {
    dishFilter.price = { $lte: params.maxBudget };
  }
  if (typeof params.minRating === 'number' && params.minRating > 0) {
    dishFilter.rating = { $gte: Math.max(0, params.minRating - 0.5) };
  }
  const spiceCond = parseSpiceFilter(params);
  if (spiceCond) {
    dishFilter.spiceLevel = spiceCond;
  }

  if (params.query && params.query.trim()) {
    const q = escapeRegex(params.query.trim());
    const matchingRestIds = restaurants
      .filter(
        (r) =>
          new RegExp(q, 'i').test(r.name) ||
          new RegExp(q, 'i').test(r.cuisine)
      )
      .map((r) => r.id);

    if (matchingRestIds.length > 0) {
      dishFilter.$or = [
        { name: new RegExp(q, 'i') },
        { restaurantId: { $in: matchingRestIds } }
      ];
    } else {
      dishFilter.name = new RegExp(q, 'i');
    }
  }

  const dishes = await Dish.find(dishFilter)
    .sort({ rating: -1, price: 1 })
    .lean();

  const dishesByRestaurant = new Map<string, typeof dishes>();
  for (const d of dishes) {
    const list = dishesByRestaurant.get(d.restaurantId) ?? [];
    list.push(d);
    dishesByRestaurant.set(d.restaurantId, list);
  }

  const maxResults = params.limit ?? 12;
  const results = [];

  for (const r of restaurants) {
    const rDishes = dishesByRestaurant.get(r.id) ?? [];
    if (rDishes.length === 0) continue;

    // Filter each dish by ETA & total budget
    const enrichedDishes = [];
    for (const d of rDishes) {
      const eta = calculateDeliveryEta({
        prepMinutes: d.preparationTime,
        restaurantCoords: r.location,
        userCity: user.city || effectiveCity,
        userAddress: user.address,
        userLat: user.lat,
        userLng: user.lng
      });

      if (
        typeof params.maxEta === 'number' &&
        params.maxEta > 0 &&
        (eta.etaMinutes === null || eta.etaMinutes > params.maxEta)
      ) {
        continue;
      }

      const deliveryFee = calculateDeliveryFee(d.price, eta.distanceKm);
      const taxes = calculateTaxes(d.price);
      const estimatedOrderTotal = d.price + deliveryFee + taxes;

      if (
        typeof params.maxBudget === 'number' &&
        params.maxBudget > 0 &&
        estimatedOrderTotal > params.maxBudget
      ) {
        continue;
      }

      enrichedDishes.push({
        dishId: d.id,
        name: d.name,
        price: d.price,
        estimatedDeliveryFee: deliveryFee,
        estimatedTaxes: taxes,
        estimatedOrderTotal,
        cuisine: d.cuisine,
        vegType: d.vegType,
        isVeg: d.isVeg,
        isJain: d.isJain,
        isEggetarian: d.isEggetarian,
        spiceLevel: d.spiceLevel,
        allergens: d.allergens,
        preparationTime: d.preparationTime,
        etaMinutes: eta.etaMinutes,
        etaNote: eta.note,
        rating: d.rating,
        availability: d.availability
      });
    }

    if (enrichedDishes.length === 0) continue;

    const restEta = calculateDeliveryEta({
      prepMinutes: Math.min(...enrichedDishes.map((x) => x.preparationTime)),
      restaurantCoords: r.location,
      userCity: user.city || effectiveCity,
      userAddress: user.address,
      userLat: user.lat,
      userLng: user.lng
    });

    const sanitizedDesc = sanitizeCatalogText(r.description);

    results.push({
      restaurantId: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: sanitizedDesc.safeText,
      rating: r.rating,
      isOpen: r.isOpen,
      openingHours: r.openingHours,
      priceBand: r.priceBand,
      distanceKm: restEta.distanceKm,
      etaMinutes: restEta.etaMinutes,
      etaConfidence: restEta.etaConfidence,
      etaNote: restEta.note,
      matchingDishesCount: enrichedDishes.length,
      dishes: enrichedDishes.slice(0, 8)
    });

    if (results.length >= maxResults) break;
  }

  return {
    city: effectiveCity,
    effectiveDiet,
    effectiveAllergens,
    totalMatches: results.length,
    restaurants: results
  };
}

export async function listRestaurants(
  params: { city?: string; cuisine?: string; isOpen?: boolean; page?: number; limit?: number },
  user?: IUser
) {
  const filter: Record<string, unknown> = {};
  if (params.city) filter.city = new RegExp(`^${escapeRegex(normalizeCityName(params.city))}$`, 'i');
  if (params.cuisine) filter.cuisine = new RegExp(escapeRegex(params.cuisine), 'i');
  if (typeof params.isOpen === 'boolean') filter.isOpen = params.isOpen;

  const page = Math.max(1, params.page ?? 1);
  const limit = Math.min(120, Math.max(1, params.limit ?? 24));
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    Restaurant.find(filter).sort({ rating: -1, id: 1 }).skip(skip).limit(limit).lean(),
    Restaurant.countDocuments(filter)
  ]);

  const enriched = items.map((r) => {
    const eta = calculateDeliveryEta({
      prepMinutes: 15,
      restaurantCoords: r.location,
      userCity: user?.city || r.city,
      userAddress: user?.address,
      userLat: user?.lat,
      userLng: user?.lng
    });
    const sanitized = sanitizeCatalogText(r.description);
    return {
      restaurantId: r.id,
      _id: r._id.toString(),
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: sanitized.safeText,
      rating: r.rating,
      isOpen: r.isOpen,
      openingHours: r.openingHours,
      priceBand: r.priceBand,
      location: r.location,
      etaMinutes: eta.etaMinutes,
      distanceKm: eta.distanceKm
    };
  });

  return {
    items: enriched,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit)
  };
}

export async function getRestaurantMenu(restaurantIdentifier: string, user: IUser) {
  const restaurant = await findRestaurantByIdentifier(restaurantIdentifier);
  if (!restaurant) {
    throw new NotFoundError(`Restaurant ${restaurantIdentifier} not found`, 'RESTAURANT_NOT_FOUND');
  }

  const dishes = await Dish.find({ restaurantId: restaurant.id }).sort({ rating: -1, id: 1 }).lean();
  const userAllergenSet = new Set(normalizeAllergens(user.allergens));
  const sanitized = sanitizeCatalogText(restaurant.description);

  const etaBase = calculateDeliveryEta({
    prepMinutes: 15,
    restaurantCoords: restaurant.location,
    userCity: user.city,
    userAddress: user.address,
    userLat: user.lat,
    userLng: user.lng
  });

  const menu = dishes.map((d) => {
    const dishAllergens = normalizeAllergens(d.allergens);
    const allergenConflict = dishAllergens.filter((a) => userAllergenSet.has(a));
    let dietCompatible = true;
    if (user.diet === 'veg') dietCompatible = d.vegType === 'veg' && d.isVeg;
    else if (user.diet === 'jain') dietCompatible = d.vegType === 'veg' && d.isVeg && d.isJain;
    else if (user.diet === 'eggetarian') dietCompatible = d.vegType === 'veg' || d.vegType === 'egg';

    const dishEta = calculateDeliveryEta({
      prepMinutes: d.preparationTime,
      restaurantCoords: restaurant.location,
      userCity: user.city,
      userAddress: user.address,
      userLat: user.lat,
      userLng: user.lng
    });

    return {
      dishId: d.id,
      _id: d._id.toString(),
      restaurantId: d.restaurantId,
      name: d.name,
      description: d.description,
      price: d.price,
      cuisine: d.cuisine,
      vegType: d.vegType,
      isVeg: d.isVeg,
      isJain: d.isJain,
      isEggetarian: d.isEggetarian,
      spiceLevel: d.spiceLevel,
      allergens: d.allergens,
      preparationTime: d.preparationTime,
      etaMinutes: dishEta.etaMinutes,
      rating: d.rating,
      availability: d.availability,
      isCompatibleWithProfile: Boolean(
        restaurant.isOpen && d.availability && dietCompatible && allergenConflict.length === 0
      ),
      compatibilityIssues: [
        ...(!restaurant.isOpen ? ['Restaurant is closed'] : []),
        ...(!d.availability ? ['Dish is currently unavailable'] : []),
        ...(!dietCompatible ? [`Incompatible with ${user.diet} diet`] : []),
        ...(allergenConflict.length > 0 ? [`Contains restricted allergen: ${allergenConflict.join(', ')}`] : [])
      ]
    };
  });

  return {
    restaurant: {
      restaurantId: restaurant.id,
      _id: restaurant._id.toString(),
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      description: sanitized.safeText,
      rating: restaurant.rating,
      isOpen: restaurant.isOpen,
      openingHours: restaurant.openingHours,
      priceBand: restaurant.priceBand,
      distanceKm: etaBase.distanceKm,
      etaMinutes: etaBase.etaMinutes,
      etaNote: etaBase.note
    },
    menuCount: menu.length,
    menu
  };
}

export async function listDishes(
  params: {
    city?: string;
    cuisine?: string;
    vegType?: string;
    jainOnly?: boolean;
    maxPrice?: number;
    spiceLevel?: number;
    query?: string;
    limit?: number;
  },
  user?: IUser
) {
  const filter: Record<string, unknown> = { availability: true };
  if (params.cuisine) filter.cuisine = new RegExp(escapeRegex(params.cuisine), 'i');
  if (params.vegType && ['veg', 'egg', 'nonveg'].includes(params.vegType)) {
    filter.vegType = params.vegType;
  }
  if (params.jainOnly) {
    filter.isJain = true;
    filter.isVeg = true;
  }
  if (typeof params.maxPrice === 'number' && params.maxPrice > 0) {
    filter.price = { $lte: params.maxPrice };
  }
  if (typeof params.spiceLevel === 'number') {
    filter.spiceLevel = { $gte: params.spiceLevel };
  }
  if (params.query) {
    filter.name = new RegExp(escapeRegex(params.query.trim()), 'i');
  }

  if (params.city || user?.city) {
    const city = normalizeCityName(params.city || user?.city);
    const cityRests = await Restaurant.find({
      city: new RegExp(`^${escapeRegex(city)}$`, 'i'),
      isOpen: true
    })
      .select({ id: 1 })
      .lean();
    filter.restaurantId = { $in: cityRests.map((r) => r.id) };
  }

  const dishes = await Dish.find(filter)
    .sort({ rating: -1, price: 1 })
    .limit(Math.min(100, Math.max(1, params.limit ?? 30)))
    .lean();

  return dishes;
}
