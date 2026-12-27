import crypto from 'node:crypto';
import mongoose from 'mongoose';
import {
  Cart,
  Dish,
  Order,
  OrderConfirmation,
  OrderPreference,
  Restaurant,
  type ICart,
  type ICartSnapshot,
  type IOrder,
  type IUser
} from '../models/index.js';
import {
  checkDishCompatibility,
  findCompatibleAlternatives
} from '../guardrails/index.js';
import {
  calculateDeliveryEta,
  calculateDeliveryFee,
  calculateTaxes
} from '../utils/geo.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  GuardrailError,
  NotFoundError
} from '../utils/errors.js';
import { ALLOWED_TRANSITIONS, orderSimulator } from '../simulator/orderSimulator.js';
import { recalculateAndSaveCart } from './cartService.js';

const CONFIRMATION_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const HIGH_VALUE_CONFIRMATION_THRESHOLD = 2000;

export function computeCartSnapshotHash(
  userId: string,
  snapshot: ICartSnapshot
): string {
  const canonical = {
    userId,
    restaurantId: snapshot.restaurantId,
    deliveryAddress: snapshot.deliveryAddress,
    deliveryCity: snapshot.deliveryCity,
    items: [...snapshot.items]
      .sort((a, b) => a.dishId.localeCompare(b.dishId))
      .map((i) => ({
        dishId: i.dishId,
        price: i.price,
        quantity: i.quantity,
        lineTotal: i.lineTotal
      })),
    subtotal: snapshot.subtotal,
    deliveryFee: snapshot.deliveryFee,
    taxes: snapshot.taxes,
    total: snapshot.total
  };
  return crypto.createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

async function validateAndBuildSnapshot(params: {
  user: IUser;
  cart: ICart;
  deliveryAddressOverride?: string;
  extraAllergens?: string[];
}): Promise<ICartSnapshot> {
  const { user, cart, deliveryAddressOverride, extraAllergens } = params;

  if (!cart || cart.items.length === 0 || !cart.restaurantId) {
    throw new BadRequestError(
      'Your cart is empty. Add items before previewing or placing an order.',
      'EMPTY_CART'
    );
  }

  const restaurant = await Restaurant.findOne({ id: cart.restaurantId });
  if (!restaurant) {
    throw new NotFoundError(
      `Restaurant ${cart.restaurantId} not found`,
      'RESTAURANT_NOT_FOUND'
    );
  }

  if (!restaurant.isOpen || restaurant.deliveryInfo?.acceptsOrders === false) {
    throw new GuardrailError(
      `${restaurant.name} (${restaurant.id}) is closed and cannot accept orders.`,
      'RESTAURANT_CLOSED',
      { restaurantId: restaurant.id }
    );
  }

  const dishIds = cart.items.map((i) => i.dishId);
  const dishes = await Dish.find({ id: { $in: dishIds } });
  const dishMap = new Map(dishes.map((d) => [d.id, d]));

  const snapshotItems: ICartSnapshot['items'] = [];
  let subtotal = 0;
  let maxPrep = 10;

  for (const cartItem of cart.items) {
    const dish = dishMap.get(cartItem.dishId);
    if (!dish) {
      throw new NotFoundError(
        `Dish ${cartItem.dishId} is no longer on the menu`,
        'DISH_NOT_FOUND'
      );
    }

    const check = checkDishCompatibility({
      dish,
      restaurant,
      userDiet: user.diet,
      userAllergens: user.allergens,
      extraAllergens
    });

    if (!check.allowed) {
      const suggestions = await findCompatibleAlternatives({
        userCity: user.city,
        userDiet: user.diet,
        userAllergens: [...user.allergens, ...(extraAllergens ?? [])],
        preferredRestaurantId: restaurant.id,
        maxPrice: dish.price + 100,
        limit: 4
      });
      throw new GuardrailError(
        check.reason ?? 'Dish failed dietary or allergen check',
        check.code ?? 'GUARDRAIL_VIOLATION',
        { dishId: dish.id, violatedAllergens: check.violatedAllergens },
        suggestions
      );
    }

    const lineTotal = dish.price * cartItem.quantity;
    subtotal += lineTotal;
    if (dish.preparationTime > maxPrep) maxPrep = dish.preparationTime;

    snapshotItems.push({
      dishId: dish.id,
      name: dish.name,
      price: dish.price,
      quantity: cartItem.quantity,
      vegType: dish.vegType,
      allergens: dish.allergens,
      lineTotal
    });
  }

  const deliveryAddress =
    deliveryAddressOverride?.trim() ||
    user.address?.trim() ||
    `${user.city} Central`;

  const eta = calculateDeliveryEta({
    prepMinutes: maxPrep,
    restaurantCoords: restaurant.location,
    userCity: user.city,
    userAddress: deliveryAddress,
    userLat: user.lat,
    userLng: user.lng
  });

  const deliveryFee = calculateDeliveryFee(subtotal, eta.distanceKm);
  const taxes = calculateTaxes(subtotal);
  const total = subtotal + deliveryFee + taxes;

  return {
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    deliveryAddress,
    deliveryCity: user.city,
    items: snapshotItems,
    subtotal,
    deliveryFee,
    taxes,
    total,
    estimatedDeliveryMinutes: eta.etaMinutes ?? maxPrep + 15
  };
}

export async function previewOrder(
  user: IUser,
  params: { deliveryAddress?: string; extraAllergens?: string[] } = {}
) {
  const cart = await Cart.findOne({ userId: user._id });
  if (!cart || cart.items.length === 0) {
    throw new BadRequestError(
      'Your cart is empty. Add items before previewing an order.',
      'EMPTY_CART'
    );
  }

  await recalculateAndSaveCart(cart, user);
  const snapshot = await validateAndBuildSnapshot({
    user,
    cart,
    deliveryAddressOverride: params.deliveryAddress,
    extraAllergens: params.extraAllergens
  });

  const cartSnapshotHash = computeCartSnapshotHash(user._id.toString(), snapshot);

  // Invalidate previous pending confirmations for this user
  await OrderConfirmation.updateMany(
    { userId: user._id, status: 'PENDING' },
    { $set: { status: 'INVALIDATED' } }
  );

  const confirmationId = `CONF-${crypto.randomBytes(12).toString('hex').toUpperCase()}`;
  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS);
  const requiresExtraConfirmation = snapshot.total > HIGH_VALUE_CONFIRMATION_THRESHOLD;
  const exceedsUserBudget = Boolean(
    user.defaultBudget > 0 && snapshot.total > user.defaultBudget
  );

  await OrderConfirmation.create({
    confirmationId,
    userId: user._id,
    cartSnapshotHash,
    cartSnapshot: snapshot,
    requiresExtraConfirmation,
    expiresAt,
    status: 'PENDING'
  });

  return {
    confirmationId,
    expiresAt,
    validationStatus: 'VALID',
    requiresExtraConfirmation,
    highValueThreshold: HIGH_VALUE_CONFIRMATION_THRESHOLD,
    exceedsUserBudget,
    userDefaultBudget: user.defaultBudget,
    budgetWarning: exceedsUserBudget
      ? `Total ₹${snapshot.total} exceeds your saved budget of ₹${user.defaultBudget}.`
      : null,
    highValueNotice: requiresExtraConfirmation
      ? `Order total ₹${snapshot.total} exceeds ₹${HIGH_VALUE_CONFIRMATION_THRESHOLD}. Explicit additional confirmation is required before placing the order.`
      : null,
    summary: snapshot
  };
}

export async function placeOrder(
  user: IUser,
  params: {
    confirmationId: string;
    confirmHighValue?: boolean;
    extraAllergens?: string[];
  }
) {
  const confirmationId = (params.confirmationId ?? '').trim();
  if (!confirmationId) {
    throw new BadRequestError(
      'confirmationId is required. You must call preview_order first.',
      'MISSING_CONFIRMATION_ID'
    );
  }

  const confirmation = await OrderConfirmation.findOne({ confirmationId });
  if (!confirmation) {
    throw new NotFoundError(
      'Invalid confirmationId. Generate a fresh preview before placing an order.',
      'INVALID_CONFIRMATION_ID'
    );
  }

  if (confirmation.userId.toString() !== user._id.toString()) {
    throw new ForbiddenError(
      'This confirmation ID belongs to another user.',
      'CONFIRMATION_OWNERSHIP_MISMATCH'
    );
  }

  if (confirmation.status === 'USED') {
    throw new ConflictError(
      'This confirmation ID has already been used.',
      'CONFIRMATION_ALREADY_USED'
    );
  }

  if (confirmation.status === 'INVALIDATED') {
    throw new ConflictError(
      'This confirmation ID was invalidated after cart changes. Run preview_order again.',
      'CONFIRMATION_INVALIDATED'
    );
  }

  if (
    confirmation.status === 'EXPIRED' ||
    confirmation.expiresAt.getTime() <= Date.now()
  ) {
    if (confirmation.status !== 'EXPIRED') {
      confirmation.status = 'EXPIRED';
      await confirmation.save();
    }
    throw new ConflictError(
      'This confirmation ID has expired. Run preview_order again.',
      'CONFIRMATION_EXPIRED'
    );
  }

  if (confirmation.requiresExtraConfirmation && !params.confirmHighValue) {
    throw new ConflictError(
      `Order total ₹${confirmation.cartSnapshot.total} exceeds ₹${HIGH_VALUE_CONFIRMATION_THRESHOLD}. Please ask the user for additional explicit confirmation and pass confirmHighValue=true.`,
      'HIGH_VALUE_CONFIRMATION_REQUIRED',
      {
        total: confirmation.cartSnapshot.total,
        threshold: HIGH_VALUE_CONFIRMATION_THRESHOLD,
        confirmationId
      }
    );
  }

  const cart = await Cart.findOne({ userId: user._id });
  if (!cart || cart.items.length === 0) {
    confirmation.status = 'INVALIDATED';
    await confirmation.save();
    throw new ConflictError(
      'Cart is empty or changed after preview. Run preview_order again.',
      'CART_MODIFIED_AFTER_PREVIEW'
    );
  }

  const liveSnapshot = await validateAndBuildSnapshot({
    user,
    cart,
    deliveryAddressOverride: confirmation.cartSnapshot.deliveryAddress,
    extraAllergens: params.extraAllergens
  });
  const liveHash = computeCartSnapshotHash(user._id.toString(), liveSnapshot);

  if (liveHash !== confirmation.cartSnapshotHash) {
    confirmation.status = 'INVALIDATED';
    await confirmation.save();
    throw new ConflictError(
      'Cart items, quantities, or prices changed since preview. Run preview_order again.',
      'CART_MODIFIED_AFTER_PREVIEW'
    );
  }

  // Atomic single-use claim preventing race conditions and duplicate orders
  const claimed = await OrderConfirmation.findOneAndUpdate(
    {
      _id: confirmation._id,
      userId: user._id,
      status: 'PENDING',
      expiresAt: { $gt: new Date() },
      cartSnapshotHash: confirmation.cartSnapshotHash
    },
    { $set: { status: 'USED', usedAt: new Date() } },
    { new: true }
  );

  if (!claimed) {
    throw new ConflictError(
      'Confirmation ID could not be redeemed (already used, invalidated, or expired).',
      'CONFIRMATION_CONFLICT'
    );
  }

  const restaurant = await Restaurant.findOne({ id: liveSnapshot.restaurantId });
  if (!restaurant) {
    throw new NotFoundError('Restaurant not found', 'RESTAURANT_NOT_FOUND');
  }

  const dishDocs = await Dish.find({
    id: { $in: liveSnapshot.items.map((i) => i.dishId) }
  });
  const dishRefMap = new Map(dishDocs.map((d) => [d.id, d._id]));

  const now = new Date();
  const orderId = `ORD-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  const estimatedDeliveryAt = new Date(
    now.getTime() + liveSnapshot.estimatedDeliveryMinutes * 60 * 1000
  );

  const order = await Order.create({
    orderId,
    userId: user._id,
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    restaurantRef: restaurant._id,
    items: liveSnapshot.items.map((item) => ({
      dishId: item.dishId,
      dishRef: dishRefMap.get(item.dishId) as mongoose.Types.ObjectId,
      name: item.name,
      price: item.price,
      quantity: item.quantity,
      vegType: item.vegType,
      allergens: item.allergens,
      lineTotal: item.lineTotal
    })),
    deliveryAddress: liveSnapshot.deliveryAddress,
    deliveryCity: liveSnapshot.deliveryCity,
    subtotal: liveSnapshot.subtotal,
    deliveryFee: liveSnapshot.deliveryFee,
    taxes: liveSnapshot.taxes,
    total: liveSnapshot.total,
    status: 'PLACED',
    statusHistory: [
      {
        status: 'PLACED',
        timestamp: now,
        note: 'Order placed and confirmed'
      }
    ],
    estimatedDeliveryMinutes: liveSnapshot.estimatedDeliveryMinutes,
    estimatedDeliveryAt,
    confirmationId
  });

  // Clear user cart
  cart.items.splice(0, cart.items.length);
  cart.restaurantId = null;
  cart.restaurantName = null;
  cart.restaurantRef = null;
  cart.subtotal = 0;
  cart.deliveryFee = 0;
  cart.taxes = 0;
  cart.total = 0;
  await cart.save();

  // Update preference memory asynchronously/safely
  await updateOrderPreferences(user._id, order, restaurant.cuisine);

  // Start lifecycle simulator
  orderSimulator.startOrderSimulation(order);

  return formatOrderDto(order);
}

async function updateOrderPreferences(
  userId: mongoose.Types.ObjectId,
  order: IOrder,
  cuisine: string
): Promise<void> {
  let pref = await OrderPreference.findOne({ userId });
  if (!pref) {
    pref = new OrderPreference({
      userId,
      frequentlyOrderedDishes: [],
      favoriteRestaurants: [],
      orderHistorySummary: {
        totalOrders: 0,
        totalSpend: 0,
        avgOrderValue: 0,
        preferredCuisines: [],
        lastOrderAt: null
      }
    });
  }

  for (const item of order.items) {
    const existingDish = pref.frequentlyOrderedDishes.find((d) => d.dishId === item.dishId);
    if (existingDish) {
      existingDish.count += item.quantity;
      existingDish.lastOrderedAt = new Date();
    } else {
      pref.frequentlyOrderedDishes.push({
        dishId: item.dishId,
        name: item.name,
        restaurantId: order.restaurantId,
        count: item.quantity,
        lastOrderedAt: new Date()
      });
    }
  }
  pref.frequentlyOrderedDishes.sort((a, b) => b.count - a.count);
  pref.frequentlyOrderedDishes = pref.frequentlyOrderedDishes.slice(0, 20);

  const existingRest = pref.favoriteRestaurants.find(
    (r) => r.restaurantId === order.restaurantId
  );
  if (existingRest) {
    existingRest.orderCount += 1;
    existingRest.lastOrderedAt = new Date();
  } else {
    pref.favoriteRestaurants.push({
      restaurantId: order.restaurantId,
      name: order.restaurantName,
      cuisine,
      orderCount: 1,
      lastOrderedAt: new Date()
    });
  }
  pref.favoriteRestaurants.sort((a, b) => b.orderCount - a.orderCount);
  pref.favoriteRestaurants = pref.favoriteRestaurants.slice(0, 10);

  const summary = pref.orderHistorySummary;
  summary.totalOrders += 1;
  summary.totalSpend += order.total;
  summary.avgOrderValue = Math.round(summary.totalSpend / summary.totalOrders);
  summary.lastOrderAt = new Date();
  if (cuisine && !summary.preferredCuisines.includes(cuisine)) {
    summary.preferredCuisines.push(cuisine);
  }

  await pref.save();
}

export async function findUserOrder(user: IUser, orderIdentifier: string): Promise<IOrder> {
  const trimmed = orderIdentifier.trim();
  let order: IOrder | null = await Order.findOne({ orderId: trimmed });
  if (!order && mongoose.isValidObjectId(trimmed)) {
    order = await Order.findById(trimmed);
  }
  if (!order) {
    throw new NotFoundError(`Order ${orderIdentifier} not found`, 'ORDER_NOT_FOUND');
  }
  if (order.userId.toString() !== user._id.toString()) {
    throw new ForbiddenError('You do not have access to this order.', 'ORDER_FORBIDDEN');
  }
  return order;
}

export async function listUserOrders(user: IUser) {
  const orders = await Order.find({ userId: user._id }).sort({ createdAt: -1 }).limit(50);
  return orders.map(formatOrderDto);
}

export async function trackOrder(user: IUser, orderIdentifier: string) {
  const order = await findUserOrder(user, orderIdentifier);
  return {
    orderId: order.orderId,
    _id: order._id.toString(),
    restaurantId: order.restaurantId,
    restaurantName: order.restaurantName,
    status: order.status,
    statusHistory: order.statusHistory,
    estimatedDeliveryMinutes: order.estimatedDeliveryMinutes,
    estimatedDeliveryAt: order.estimatedDeliveryAt,
    deliveryAddress: order.deliveryAddress,
    deliveryCity: order.deliveryCity,
    items: order.items,
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    taxes: order.taxes,
    total: order.total,
    canCancel: ALLOWED_TRANSITIONS[order.status].includes('CANCELLED'),
    createdAt: order.createdAt,
    updatedAt: order.updatedAt
  };
}

export async function cancelOrder(user: IUser, orderIdentifier: string, reason?: string) {
  const order = await findUserOrder(user, orderIdentifier);

  if (order.status === 'CANCELLED') {
    throw new ConflictError('Order is already cancelled.', 'ORDER_ALREADY_CANCELLED');
  }

  if (!ALLOWED_TRANSITIONS[order.status].includes('CANCELLED')) {
    throw new ConflictError(
      `Order cannot be cancelled once it is ${order.status}.`,
      'CANCELLATION_NOT_ALLOWED'
    );
  }

  const cancellationReason = reason?.trim() || 'Cancelled by user';
  const now = new Date();

  const updated = await Order.findOneAndUpdate(
    { _id: order._id, userId: user._id, status: { $in: ['PLACED', 'ACCEPTED'] } },
    {
      $set: {
        status: 'CANCELLED',
        cancellationReason,
        cancelledAt: now
      },
      $push: {
        statusHistory: {
          status: 'CANCELLED',
          timestamp: now,
          note: cancellationReason
        }
      }
    },
    { new: true }
  );

  if (!updated) {
    throw new ConflictError(
      'Order status advanced before cancellation could complete.',
      'CANCELLATION_NOT_ALLOWED'
    );
  }

  orderSimulator.stopOrderSimulation(updated.orderId);
  orderSimulator.emitOrderUpdate(updated);

  return {
    orderId: updated.orderId,
    status: updated.status,
    cancellationReason: updated.cancellationReason,
    cancelledAt: updated.cancelledAt
  };
}

export function formatOrderDto(order: IOrder) {
  return {
    orderId: order.orderId,
    _id: order._id.toString(),
    restaurantId: order.restaurantId,
    restaurantName: order.restaurantName,
    items: order.items,
    deliveryAddress: order.deliveryAddress,
    deliveryCity: order.deliveryCity,
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    taxes: order.taxes,
    total: order.total,
    status: order.status,
    statusHistory: order.statusHistory,
    estimatedDeliveryMinutes: order.estimatedDeliveryMinutes,
    estimatedDeliveryAt: order.estimatedDeliveryAt,
    confirmationId: order.confirmationId,
    cancellationReason: order.cancellationReason,
    cancelledAt: order.cancelledAt,
    canCancel: ALLOWED_TRANSITIONS[order.status].includes('CANCELLED'),
    createdAt: order.createdAt,
    updatedAt: order.updatedAt
  };
}
