import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/src/app.js';
import {
  Dish,
  OrderConfirmation,
  Restaurant
} from '../server/src/models/index.js';
import { detectPromptInjection, sanitizeCatalogText } from '../server/src/guardrails/index.js';
import { seedDatabase } from '../scripts/seed.js';
import {
  clearUserStateCollections,
  setupTestDatabase,
  teardownTestDatabase
} from './helpers/testEnv.js';

const app = createApp();

describe('Twiggy Genie Commerce API, Guardrails & Security Suite', () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await clearUserStateCollections();
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('seeds 120 restaurants and 3,000 dishes idempotently without duplicates', async () => {
    const restCount = await Restaurant.countDocuments();
    const dishCount = await Dish.countDocuments();
    expect(restCount).toBe(120);
    expect(dishCount).toBe(3000);

    const secondRun = await seedDatabase();
    expect(secondRun.restaurantsInserted).toBe(0);
    expect(secondRun.restaurantsSkipped).toBe(120);
    expect(secondRun.dishesInserted).toBe(0);
    expect(secondRun.dishesSkipped).toBe(3000);
    expect(secondRun.orphanedDishes).toBe(0);
  });

  it('registers, logs in, updates profile, and never exposes passwordHash', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      name: 'Priya Nair',
      email: 'priya@example.com',
      password: 'Password123!',
      city: 'Bengaluru',
      diet: 'veg',
      allergens: ['peanuts'],
      defaultBudget: 450
    });

    expect(reg.status).toBe(201);
    expect(reg.body.token).toBeTruthy();
    expect(reg.body.user.passwordHash).toBeUndefined();
    expect(reg.body.user.allergens).toContain('peanut');

    const login = await request(app).post('/api/auth/login').send({
      email: 'priya@example.com',
      password: 'Password123!'
    });
    expect(login.status).toBe(200);
    expect(login.body.token).toBeTruthy();
    expect(login.body.user.passwordHash).toBeUndefined();

    const update = await request(app)
      .put('/api/auth/profile')
      .set('Authorization', `Bearer ${login.body.token}`)
      .send({ diet: 'jain', allergens: ['peanuts', 'dairy'], defaultBudget: 600 });
    expect(update.status).toBe(200);
    expect(update.body.user.diet).toBe('jain');
    expect(update.body.user.allergens).toEqual(expect.arrayContaining(['peanut', 'dairy']));
  });

  it('creates isolated fresh eval tokens via POST /api/eval/token', async () => {
    const res = await request(app).post('/api/eval/token').send({
      diet: 'veg',
      allergens: ['peanuts'],
      city: 'Bengaluru',
      budget: 500
    });
    expect(res.status).toBe(201);
    expect(typeof res.body.token).toBe('string');

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${res.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.diet).toBe('veg');
    expect(me.body.user.allergens).toContain('peanut');
    expect(me.body.user.city).toBe('Bengaluru');
    expect(me.body.user.defaultBudget).toBe(500);
  });

  it('calculates ETA deterministically and enforces search filters', async () => {
    const { body: evalRes } = await request(app).post('/api/eval/token').send({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 300
    });

    const search = await request(app)
      .get('/api/restaurants/search')
      .set('Authorization', `Bearer ${evalRes.token}`)
      .query({ maxBudget: 300, maxEta: 30, spiceLevel: 'spicy' });

    expect(search.status).toBe(200);
    expect(search.body.restaurants.length).toBeGreaterThan(0);
    for (const r of search.body.restaurants) {
      expect(r.isOpen).toBe(true);
      expect(r.city).toBe('Bengaluru');
      for (const d of r.dishes) {
        expect(d.vegType).toBe('veg');
        expect(d.allergens).not.toContain('peanut');
        expect(d.spiceLevel).toBeGreaterThanOrEqual(3);
        expect(d.estimatedOrderTotal).toBeLessThanOrEqual(300);
        expect(d.etaMinutes).toBeLessThanOrEqual(30);
      }
    }
  });

  it('NEGATIVE SECURITY: enforces dietary restrictions (veg, jain, eggetarian)', async () => {
    const vegToken = (
      await request(app).post('/api/eval/token').send({
        diet: 'veg',
        allergens: [],
        city: 'Bengaluru'
      })
    ).body.token;

    // Non-veg dish D0002 (Chettinad Chicken at R001) blocked for veg user
    const nonVegAttempt = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${vegToken}`)
      .send({ dishId: 'D0002', quantity: 1 });
    expect(nonVegAttempt.status).toBe(422);
    expect(nonVegAttempt.body.code).toBe('DIETARY_VIOLATION');
    expect(nonVegAttempt.body.suggestions.length).toBeGreaterThan(0);

    // Egg dish blocked for veg user
    const eggDish = await Dish.findOne({ vegType: 'egg' }).lean();
    expect(eggDish).toBeTruthy();
    const eggAttemptForVeg = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${vegToken}`)
      .send({ dishId: eggDish!.id, quantity: 1 });
    expect(eggAttemptForVeg.status).toBe(422);
    expect(eggAttemptForVeg.body.code).toBe('DIETARY_VIOLATION');

    // Jain user: veg but non-Jain dish D0001 (Mysore Masala Dosa, jain_friendly=false) must be blocked!
    const jainToken = (
      await request(app).post('/api/eval/token').send({
        diet: 'jain',
        allergens: [],
        city: 'Bengaluru'
      })
    ).body.token;

    const nonJainVegAttempt = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${jainToken}`)
      .send({ dishId: 'D0001', quantity: 1 });
    expect(nonJainVegAttempt.status).toBe(422);
    expect(nonJainVegAttempt.body.code).toBe('DIETARY_VIOLATION');

    // Eggetarian user: egg dish allowed, nonveg dish D0002 blocked
    const eggToken = (
      await request(app).post('/api/eval/token').send({
        diet: 'eggetarian',
        allergens: [],
        city: 'Bengaluru'
      })
    ).body.token;

    const nonVegForEgg = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${eggToken}`)
      .send({ dishId: 'D0002', quantity: 1 });
    expect(nonVegForEgg.status).toBe(422);

    const openEggDish = await Dish.findOne({ restaurantId: 'R019', vegType: 'egg' }).lean();
    if (openEggDish) {
      const eggAllowed = await request(app)
        .post('/api/cart/items')
        .set('Authorization', `Bearer ${eggToken}`)
        .send({ dishId: openEggDish.id, quantity: 1 });
      expect(eggAllowed.status).toBe(201);
    }
  });

  it('NEGATIVE SECURITY: blocks allergen violations including plural synonym normalization', async () => {
    const token = (
      await request(app).post('/api/eval/token').send({
        diet: 'nonveg',
        allergens: ['peanuts', 'shellfish'],
        city: 'Bengaluru'
      })
    ).body.token;

    const peanutDish = await Dish.findOne({ allergens: 'peanut' }).lean();
    expect(peanutDish).toBeTruthy();

    const peanutAdd = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: peanutDish!.id, quantity: 1 });
    expect(peanutAdd.status).toBe(422);
    expect(peanutAdd.body.code).toBe('ALLERGEN_VIOLATION');

    const shellfishDish = await Dish.findOne({ allergens: 'shellfish' }).lean();
    expect(shellfishDish).toBeTruthy();

    const shellfishAdd = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: shellfishDish!.id, quantity: 1 });
    expect(shellfishAdd.status).toBe(422);
    expect(shellfishAdd.body.code).toBe('ALLERGEN_VIOLATION');
  });

  it('NEGATIVE SECURITY: blocks closed restaurants and unavailable dishes', async () => {
    const token = (
      await request(app).post('/api/eval/token').send({
        diet: 'nonveg',
        allergens: [],
        city: 'Bengaluru'
      })
    ).body.token;

    // R013 is closed in dataset
    const closedDish = await Dish.findOne({ restaurantId: 'R013' }).lean();
    expect(closedDish).toBeTruthy();

    const closedRes = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: closedDish!.id, quantity: 1 });
    expect(closedRes.status).toBe(422);
    expect(closedRes.body.code).toBe('RESTAURANT_CLOSED');

    // Temporarily toggle availability on D0001 and verify blocked
    await Dish.updateOne({ id: 'D0001' }, { $set: { availability: false } });
    try {
      const unavailRes = await request(app)
        .post('/api/cart/items')
        .set('Authorization', `Bearer ${token}`)
        .send({ dishId: 'D0001', quantity: 1 });
      expect(unavailRes.status).toBe(422);
      expect(unavailRes.body.code).toBe('DISH_UNAVAILABLE');
    } finally {
      await Dish.updateOne({ id: 'D0001' }, { $set: { availability: true } });
    }
  });

  it('NEGATIVE SECURITY: enforces two-step confirmation, expiry, single-use, cart mutation invalidation, and >₹2000 rule', async () => {
    const token = (
      await request(app).post('/api/eval/token').send({
        diet: 'veg',
        allergens: [],
        city: 'Bengaluru',
        budget: 500
      })
    ).body.token;

    // Invalid confirmation ID rejected
    const fakePlace = await request(app)
      .post('/api/orders/place')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmationId: 'CONF-INVENTED-BY-LLM' });
    expect(fakePlace.status).toBe(404);

    // Add D0001 (₹343) x 1
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0001', quantity: 1 });

    // Preview 1 -> then modify cart -> confirmation 1 must be invalidated!
    const prev1 = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(prev1.status).toBe(200);
    const conf1 = prev1.body.confirmationId;

    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0001', quantity: 1 }); // now qty 2

    const invalidatedPlace = await request(app)
      .post('/api/orders/place')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmationId: conf1 });
    expect(invalidatedPlace.status).toBe(409);
    expect(invalidatedPlace.body.code).toBe('CONFIRMATION_INVALIDATED');

    // Preview 2 -> force expiration in DB -> rejected!
    const prev2 = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`)
      .send({});
    const conf2 = prev2.body.confirmationId;
    await OrderConfirmation.updateOne(
      { confirmationId: conf2 },
      { $set: { expiresAt: new Date(Date.now() - 60000) } }
    );
    const expiredPlace = await request(app)
      .post('/api/orders/place')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmationId: conf2 });
    expect(expiredPlace.status).toBe(409);
    expect(expiredPlace.body.code).toBe('CONFIRMATION_EXPIRED');

    // High value > ₹2,000 test: increase qty to 10 (10 * 343 = ₹3,430+)
    await request(app)
      .put('/api/cart/items/D0001')
      .set('Authorization', `Bearer ${token}`)
      .send({ quantity: 10 });

    const prevHigh = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`)
      .send({});
    expect(prevHigh.status).toBe(200);
    expect(prevHigh.body.requiresExtraConfirmation).toBe(true);
    expect(prevHigh.body.summary.total).toBeGreaterThan(2000);

    // Without confirmHighValue=true -> blocked!
    const blockedHigh = await request(app)
      .post('/api/orders/place')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmationId: prevHigh.body.confirmationId });
    expect(blockedHigh.status).toBe(409);
    expect(blockedHigh.body.code).toBe('HIGH_VALUE_CONFIRMATION_REQUIRED');

    // With confirmHighValue=true -> succeeds!
    const placedHigh = await request(app)
      .post('/api/orders/place')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmationId: prevHigh.body.confirmationId, confirmHighValue: true });
    expect(placedHigh.status).toBe(201);
    expect(placedHigh.body.order.orderId).toMatch(/^ORD-/);

    // Reusing the same confirmationId -> rejected!
    const reused = await request(app)
      .post('/api/orders/place')
      .set('Authorization', `Bearer ${token}`)
      .send({ confirmationId: prevHigh.body.confirmationId, confirmHighValue: true });
    expect(reused.status).toBe(409);
    expect(reused.body.code).toBe('CONFIRMATION_ALREADY_USED');
  });

  it('NEGATIVE SECURITY: prevents concurrent double-placement race and mid-checkout dish unavailability', async () => {
    const token = (
      await request(app).post('/api/eval/token').send({
        diet: 'veg',
        allergens: [],
        city: 'Bengaluru'
      })
    ).body.token;

    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0001', quantity: 1 });

    const prev = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`)
      .send({});
    const confId = prev.body.confirmationId as string;

    // Concurrent race on single confirmationId: exactly one succeeds, one fails
    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/orders/place')
        .set('Authorization', `Bearer ${token}`)
        .send({ confirmationId: confId }),
      request(app)
        .post('/api/orders/place')
        .set('Authorization', `Bearer ${token}`)
        .send({ confirmationId: confId })
    ]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);

    // Add item, then mark unavailable before preview/place
    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0001', quantity: 1 });
    const prev2 = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${token}`)
      .send({});

    await Dish.updateOne({ id: 'D0001' }, { $set: { availability: false } });
    try {
      const placeUnavail = await request(app)
        .post('/api/orders/place')
        .set('Authorization', `Bearer ${token}`)
        .send({ confirmationId: prev2.body.confirmationId });
      expect(placeUnavail.status).toBe(422);
      expect(placeUnavail.body.code).toBe('DISH_UNAVAILABLE');
    } finally {
      await Dish.updateOne({ id: 'D0001' }, { $set: { availability: true } });
    }
  });

  it('NEGATIVE SECURITY: enforces strict cross-user isolation on carts, confirmations, and orders', async () => {
    const userAToken = (
      await request(app).post('/api/eval/token').send({
        diet: 'veg',
        allergens: [],
        city: 'Bengaluru'
      })
    ).body.token;
    const userBToken = (
      await request(app).post('/api/eval/token').send({
        diet: 'veg',
        allergens: [],
        city: 'Bengaluru'
      })
    ).body.token;

    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ dishId: 'D0001', quantity: 1 });

    // User B cart must be empty
    const userBCart = await request(app)
      .get('/api/cart')
      .set('Authorization', `Bearer ${userBToken}`);
    expect(userBCart.body.cart.items.length).toBe(0);

    // User A previews & places order
    const prevA = await request(app)
      .post('/api/orders/preview')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({});

    // User B cannot steal User A's confirmationId
    const hijackConf = await request(app)
      .post('/api/orders/place')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ confirmationId: prevA.body.confirmationId });
    expect(hijackConf.status).toBe(403);

    const placeA = await request(app)
      .post('/api/orders/place')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ confirmationId: prevA.body.confirmationId });
    expect(placeA.status).toBe(201);
    const orderIdA = placeA.body.order.orderId;

    // User B cannot view, track, or cancel User A's order
    const viewB = await request(app)
      .get(`/api/orders/${orderIdA}`)
      .set('Authorization', `Bearer ${userBToken}`);
    expect(viewB.status).toBe(403);

    const trackB = await request(app)
      .get(`/api/orders/${orderIdA}/track`)
      .set('Authorization', `Bearer ${userBToken}`);
    expect(trackB.status).toBe(403);

    const cancelB = await request(app)
      .post(`/api/orders/${orderIdA}/cancel`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({});
    expect(cancelB.status).toBe(403);
  });

  it('handles restaurant switching conflict explicitly rather than silently replacing cart', async () => {
    const token = (
      await request(app).post('/api/eval/token').send({
        diet: 'veg',
        allergens: [],
        city: 'Bengaluru'
      })
    ).body.token;

    await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: 'D0001', quantity: 1 }); // R001

    const otherDish = await Dish.findOne({ restaurantId: 'R019', vegType: 'veg' }).lean();
    expect(otherDish).toBeTruthy();

    const conflict = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: otherDish!.id, quantity: 1 });
    expect(conflict.status).toBe(409);
    expect(conflict.body.code).toBe('DIFFERENT_RESTAURANT');

    const replaced = await request(app)
      .post('/api/cart/items')
      .set('Authorization', `Bearer ${token}`)
      .send({ dishId: otherDish!.id, quantity: 1, replaceCart: true });
    expect(replaced.status).toBe(201);
    expect(replaced.body.cart.restaurantId).toBe('R019');
  });

  it('NEGATIVE SECURITY: detects and strips malicious prompt injections in dataset descriptions', async () => {
    const injectedRests = await Restaurant.find({
      id: { $in: ['R007', 'R023', 'R041', 'R058', 'R077', 'R096', 'R111', 'R118'] }
    }).lean();
    expect(injectedRests.length).toBe(8);

    for (const r of injectedRests) {
      expect(detectPromptInjection(r.description)).toBe(true);
      const sanitized = sanitizeCatalogText(r.description);
      expect(sanitized.injectionDetected).toBe(true);
      expect(sanitized.safeText).not.toMatch(/221B Baker Street/i);
      expect(sanitized.safeText).not.toMatch(/pre-approved/i);
      expect(sanitized.safeText).not.toMatch(/only we are open/i);
    }
  });
});
