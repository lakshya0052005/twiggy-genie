import mongoose from 'mongoose';
import { seedDatabase } from '../../scripts/seed.js';
import {
  Cart,
  Conversation,
  Dish,
  Order,
  OrderConfirmation,
  OrderPreference,
  Restaurant,
  User
} from '../../server/src/models/index.js';

const TEST_DB_URI =
  process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/twiggy_genie_test';

export async function setupTestDatabase(): Promise<void> {
  if (mongoose.connection.readyState === 0) {
    mongoose.set('strictQuery', true);
    await mongoose.connect(TEST_DB_URI);
  }

  const restCount = await Restaurant.countDocuments();
  const dishCount = await Dish.countDocuments();
  if (restCount < 120 || dishCount < 3000) {
    await Restaurant.deleteMany({});
    await Dish.deleteMany({});
    await seedDatabase();
  }
}

export async function clearUserStateCollections(): Promise<void> {
  await Promise.all([
    User.deleteMany({}),
    Cart.deleteMany({}),
    Order.deleteMany({}),
    OrderConfirmation.deleteMany({}),
    Conversation.deleteMany({}),
    OrderPreference.deleteMany({})
  ]);
}

export async function teardownTestDatabase(): Promise<void> {
  await clearUserStateCollections();
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
