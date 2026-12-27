import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { connectDb, disconnectDb } from '../server/src/config/db.js';
import { Restaurant, Dish } from '../server/src/models/index.js';
import { normalizeAllergens } from '../server/src/utils/allergens.js';

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface SeedReport {
  restaurantsTotal: number;
  restaurantsInserted: number;
  restaurantsSkipped: number;
  dishesTotal: number;
  dishesInserted: number;
  dishesSkipped: number;
  orphanedDishes: number;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATASET_DIR = path.resolve(__dirname, '../dataset/twiggy_genie_v1');

export async function seedDatabase(datasetDir: string = DEFAULT_DATASET_DIR): Promise<SeedReport> {
  const restaurantsPath = path.join(datasetDir, 'restaurants.json');
  const dishesPath = path.join(datasetDir, 'dishes.json');

  let rawRestaurants: RawRestaurant[];
  let rawDishes: RawDish[];

  try {
    const [restRaw, dishRaw] = await Promise.all([
      fs.readFile(restaurantsPath, 'utf-8'),
      fs.readFile(dishesPath, 'utf-8')
    ]);
    rawRestaurants = JSON.parse(restRaw) as RawRestaurant[];
    rawDishes = JSON.parse(dishRaw) as RawDish[];
  } catch (err) {
    throw new Error(
      `Dataset files missing or unreadable in ${datasetDir}. Ensure restaurants.json and dishes.json exist. Original error: ${(err as Error).message}`
    );
  }

  if (!Array.isArray(rawRestaurants) || rawRestaurants.length === 0) {
    throw new Error('restaurants.json is empty or invalid.');
  }
  if (!Array.isArray(rawDishes) || rawDishes.length === 0) {
    throw new Error('dishes.json is empty or invalid.');
  }

  const existingRestaurants = await Restaurant.find({}, { id: 1, _id: 1 }).lean();
  const restaurantMap = new Map<string, mongoose.Types.ObjectId>(
    existingRestaurants.map((r) => [r.id, r._id as mongoose.Types.ObjectId])
  );

  let restaurantsInserted = 0;
  let restaurantsSkipped = 0;

  const restaurantsToInsert = [];
  for (const r of rawRestaurants) {
    if (restaurantMap.has(r.id)) {
      restaurantsSkipped++;
      continue;
    }
    restaurantsToInsert.push({
      id: r.id,
      name: r.name,
      description: r.description,
      cuisine: r.cuisine,
      location: {
        address: `${r.name}, ${r.city}`,
        lat: r.lat,
        lng: r.lng,
        coordinates: [r.lng, r.lat] as [number, number]
      },
      city: r.city,
      rating: r.rating,
      isOpen: Boolean(r.is_open),
      openingHours: r.open_hours || '10:00-23:00',
      deliveryInfo: {
        baseFee: r.price_band === 1 ? 15 : r.price_band === 2 ? 20 : 25,
        estimatedPrepBufferMinutes: 5,
        acceptsOrders: Boolean(r.is_open)
      },
      menuReferences: [],
      priceBand: r.price_band ?? 2
    });
  }

  if (restaurantsToInsert.length > 0) {
    const insertedDocs = await Restaurant.insertMany(restaurantsToInsert, { ordered: true });
    for (const doc of insertedDocs) {
      restaurantMap.set(doc.id, doc._id);
    }
    restaurantsInserted = insertedDocs.length;
  }

  const restaurantCuisineMap = new Map<string, string>(
    rawRestaurants.map((r) => [r.id, r.cuisine])
  );

  const existingDishes = await Dish.find({}, { id: 1, _id: 1, restaurantId: 1 }).lean();
  const existingDishIds = new Set(existingDishes.map((d) => d.id));

  let dishesInserted = 0;
  let dishesSkipped = 0;
  let orphanedDishes = 0;

  const dishesToInsert = [];
  for (const d of rawDishes) {
    if (existingDishIds.has(d.id)) {
      dishesSkipped++;
      continue;
    }
    const restaurantRef = restaurantMap.get(d.restaurant_id);
    if (!restaurantRef) {
      orphanedDishes++;
      throw new Error(
        `Relationship validation failed: dish ${d.id} references missing restaurant ${d.restaurant_id}`
      );
    }

    const vegType = d.veg_type;
    const isVeg = vegType === 'veg';
    const isEggetarian = vegType === 'veg' || vegType === 'egg';
    const isJain = Boolean(d.jain_friendly) && isVeg;
    const cuisine = restaurantCuisineMap.get(d.restaurant_id) ?? 'Indian';

    dishesToInsert.push({
      id: d.id,
      restaurantId: d.restaurant_id,
      restaurantRef,
      name: d.name,
      description: `${d.name} (${cuisine})`,
      price: d.price,
      cuisine,
      vegType,
      isVeg,
      isJain,
      isEggetarian,
      spiceLevel: d.spice_level,
      allergens: normalizeAllergens(d.allergens),
      preparationTime: d.prep_minutes,
      rating: d.rating,
      availability: true
    });
  }

  if (dishesToInsert.length > 0) {
    await Dish.insertMany(dishesToInsert, { ordered: true });
    dishesInserted = dishesToInsert.length;
  }

  // Validate and synchronize menuReferences on all restaurants
  const allDishes = await Dish.find({}, { _id: 1, restaurantId: 1 }).lean();
  const menuByRestaurant = new Map<string, mongoose.Types.ObjectId[]>();
  for (const dish of allDishes) {
    const arr = menuByRestaurant.get(dish.restaurantId) ?? [];
    arr.push(dish._id as mongoose.Types.ObjectId);
    menuByRestaurant.set(dish.restaurantId, arr);
  }

  const bulkOps = Array.from(menuByRestaurant.entries()).map(([restId, dishRefs]) => ({
    updateOne: {
      filter: { id: restId },
      update: { $set: { menuReferences: dishRefs } }
    }
  }));

  if (bulkOps.length > 0) {
    await Restaurant.bulkWrite(bulkOps);
  }

  return {
    restaurantsTotal: rawRestaurants.length,
    restaurantsInserted,
    restaurantsSkipped,
    dishesTotal: rawDishes.length,
    dishesInserted,
    dishesSkipped,
    orphanedDishes
  };
}

async function main() {
  try {
    await connectDb();
    console.log('Connected to MongoDB. Seeding Twiggy Genie dataset...');
    const report = await seedDatabase();
    console.log('Seed complete:');
    console.log(
      `  Restaurants: total=${report.restaurantsTotal}, inserted=${report.restaurantsInserted}, skipped=${report.restaurantsSkipped}`
    );
    console.log(
      `  Dishes:      total=${report.dishesTotal}, inserted=${report.dishesInserted}, skipped=${report.dishesSkipped}, orphaned=${report.orphanedDishes}`
    );
  } catch (err) {
    console.error('Seed failed:', (err as Error).message);
    process.exitCode = 1;
  } finally {
    await disconnectDb();
  }
}

const isEntryPoint =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isEntryPoint) {
  void main();
}
