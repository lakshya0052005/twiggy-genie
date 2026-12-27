import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import {
  findDishByIdentifier,
  findRestaurantByIdentifier,
  getRestaurantMenu,
  listDishes,
  listRestaurants,
  searchRestaurants
} from '../services/restaurantService.js';
import { NotFoundError } from '../utils/errors.js';
import { sanitizeCatalogText } from '../guardrails/index.js';
import { calculateDeliveryEta } from '../utils/geo.js';
import { OrderPreference, Restaurant } from '../models/index.js';

export const restaurantRouter = Router();
export const dishRouter = Router();
export const preferencesRouter = Router();

restaurantRouter.get('/featured', async (_req, res, next) => {
  try {
    const featured = await Restaurant.find({ isOpen: true })
      .sort({ rating: -1, id: 1 })
      .limit(6)
      .lean();
    res.json({
      restaurants: featured.map((r) => ({
        restaurantId: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: sanitizeCatalogText(r.description).safeText,
        rating: r.rating,
        isOpen: r.isOpen,
        openingHours: r.openingHours,
        priceBand: r.priceBand
      }))
    });
  } catch (err) {
    next(err);
  }
});

const searchQuerySchema = z.object({
  city: z.string().optional(),
  cuisine: z.string().optional(),
  query: z.string().optional(),
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional(),
  maxBudget: z.coerce.number().positive().optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  maxEta: z.coerce.number().positive().optional(),
  spiceLevel: z.union([z.string(), z.coerce.number()]).optional(),
  minSpiceLevel: z.coerce.number().min(0).max(5).optional(),
  maxSpiceLevel: z.coerce.number().min(0).max(5).optional(),
  allergens: z
    .union([z.string(), z.array(z.string())])
    .optional()
    .transform((v) =>
      typeof v === 'string'
        ? v
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : v
    ),
  includeClosed: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  limit: z.coerce.number().int().min(1).max(50).optional()
});

restaurantRouter.get('/search', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const params = searchQuerySchema.parse(req.query);
    const result = await searchRestaurants(params, req.user!);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

restaurantRouter.get('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const city = typeof req.query.city === 'string' ? req.query.city : undefined;
    const cuisine = typeof req.query.cuisine === 'string' ? req.query.cuisine : undefined;
    const isOpen =
      req.query.isOpen === 'true' ? true : req.query.isOpen === 'false' ? false : undefined;
    const page = req.query.page ? Number(req.query.page) : 1;
    const limit = req.query.limit ? Number(req.query.limit) : 24;
    const result = await listRestaurants({ city, cuisine, isOpen, page, limit }, req.user);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

restaurantRouter.get('/:id/menu', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const result = await getRestaurantMenu(req.params.id, req.user!);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

restaurantRouter.get('/:id', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const restaurant = await findRestaurantByIdentifier(req.params.id);
    if (!restaurant) {
      throw new NotFoundError(`Restaurant ${req.params.id} not found`, 'RESTAURANT_NOT_FOUND');
    }
    const sanitized = sanitizeCatalogText(restaurant.description);
    const eta = calculateDeliveryEta({
      prepMinutes: 15,
      restaurantCoords: restaurant.location,
      userCity: req.user!.city,
      userAddress: req.user!.address,
      userLat: req.user!.lat,
      userLng: req.user!.lng
    });
    res.json({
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
        location: restaurant.location,
        etaMinutes: eta.etaMinutes,
        distanceKm: eta.distanceKm,
        etaNote: eta.note
      }
    });
  } catch (err) {
    next(err);
  }
});

dishRouter.get('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const dishes = await listDishes(
      {
        city: typeof req.query.city === 'string' ? req.query.city : undefined,
        cuisine: typeof req.query.cuisine === 'string' ? req.query.cuisine : undefined,
        vegType: typeof req.query.vegType === 'string' ? req.query.vegType : undefined,
        jainOnly: req.query.jainOnly === 'true',
        maxPrice: req.query.maxPrice ? Number(req.query.maxPrice) : undefined,
        spiceLevel: req.query.spiceLevel ? Number(req.query.spiceLevel) : undefined,
        query: typeof req.query.query === 'string' ? req.query.query : undefined,
        limit: req.query.limit ? Number(req.query.limit) : 30
      },
      req.user
    );
    res.json({ dishes });
  } catch (err) {
    next(err);
  }
});

dishRouter.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const dish = await findDishByIdentifier(req.params.id);
    if (!dish) {
      throw new NotFoundError(`Dish ${req.params.id} not found`, 'DISH_NOT_FOUND');
    }
    res.json({ dish });
  } catch (err) {
    next(err);
  }
});

preferencesRouter.get('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const pref = await OrderPreference.findOne({ userId: req.user!._id }).lean();
    const hour = new Date().getHours();
    const timeSlot =
      hour < 11
        ? { label: 'Breakfast & Morning Boost', suggestedCuisines: ['South Indian', 'Healthy'] }
        : hour < 16
          ? { label: 'Lunch Specials', suggestedCuisines: ['North Indian', 'Biryani', 'Healthy'] }
          : hour < 19
            ? { label: 'Evening Cravings', suggestedCuisines: ['Street Food', 'Desserts', 'South Indian'] }
            : { label: 'Dinner Favorites', suggestedCuisines: ['North Indian', 'Biryani', 'Chinese'] };

    res.json({
      preferences: pref ?? {
        frequentlyOrderedDishes: [],
        favoriteRestaurants: [],
        orderHistorySummary: {
          totalOrders: 0,
          totalSpend: 0,
          avgOrderValue: 0,
          preferredCuisines: [],
          lastOrderAt: null
        }
      },
      timeOfDayRecommendation: timeSlot
    });
  } catch (err) {
    next(err);
  }
});
