import mongoose from 'mongoose';
import {
  Cart,
  Dish,
  OrderConfirmation,
  Restaurant,
  type ICart,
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
  GuardrailError,
  NotFoundError
} from '../utils/errors.js';
import { findDishByIdentifier, findRestaurantByIdentifier } from './restaurantService.js';

export async function invalidatePendingConfirmations(userId: mongoose.Types.ObjectId): Promise<void> {
  await OrderConfirmation.updateMany(
    { userId, status: 'PENDING' },
    { $set: { status: 'INVALIDATED' } }
  );
}

export function formatCartDto(cart: ICart | null) {
  if (!cart || cart.items.length === 0) {
    return {
      restaurantId: null,
      restaurantName: null,
      items: [],
      itemCount: 0,
      subtotal: 0,
      deliveryFee: 0,
      taxes: 0,
      total: 0,
      updatedAt: cart?.updatedAt ?? new Date()
    };
  }

  return {
    restaurantId: cart.restaurantId,
    restaurantName: cart.restaurantName,
    items: cart.items.map((item) => ({
      itemId: String(item._id ?? item.dishId),
      dishId: item.dishId,
      name: item.name,
      price: item.price,
      quantity: item.quantity,
      vegType: item.vegType,
      isVeg: item.isVeg,
      isJain: item.isJain,
      isEggetarian: item.isEggetarian,
      spiceLevel: item.spiceLevel,
      allergens: item.allergens,
      preparationTime: item.preparationTime,
      lineTotal: item.lineTotal
    })),
    itemCount: cart.items.reduce((sum, i) => sum + i.quantity, 0),
    subtotal: cart.subtotal,
    deliveryFee: cart.deliveryFee,
    taxes: cart.taxes,
    total: cart.total,
    updatedAt: cart.updatedAt
  };
}

export async function recalculateAndSaveCart(cart: ICart, user: IUser): Promise<ICart> {
  if (cart.items.length === 0) {
    cart.restaurantId = null;
    cart.restaurantName = null;
    cart.restaurantRef = null;
    cart.subtotal = 0;
    cart.deliveryFee = 0;
    cart.taxes = 0;
    cart.total = 0;
    await cart.save();
    return cart;
  }

  const restaurant = cart.restaurantId
    ? await Restaurant.findOne({ id: cart.restaurantId }).lean()
    : null;

  const dishIds = cart.items.map((i) => i.dishId);
  const freshDishes = await Dish.find({ id: { $in: dishIds } }).lean();
  const dishMap = new Map(freshDishes.map((d) => [d.id, d]));

  let subtotal = 0;
  for (const item of cart.items) {
    const fresh = dishMap.get(item.dishId);
    if (fresh) {
      item.price = fresh.price;
      item.name = fresh.name;
      item.allergens = fresh.allergens;
      item.preparationTime = fresh.preparationTime;
    }
    item.lineTotal = item.price * item.quantity;
    subtotal += item.lineTotal;
  }

  const maxPrep = Math.max(...cart.items.map((i) => i.preparationTime), 10);
  const eta = calculateDeliveryEta({
    prepMinutes: maxPrep,
    restaurantCoords: restaurant?.location,
    userCity: user.city,
    userAddress: user.address,
    userLat: user.lat,
    userLng: user.lng
  });

  cart.subtotal = subtotal;
  cart.deliveryFee = calculateDeliveryFee(subtotal, eta.distanceKm);
  cart.taxes = calculateTaxes(subtotal);
  cart.total = cart.subtotal + cart.deliveryFee + cart.taxes;

  await cart.save();
  return cart;
}

export async function getCart(user: IUser) {
  const cart = await Cart.findOne({ userId: user._id });
  if (!cart) {
    return formatCartDto(null);
  }
  const updated = await recalculateAndSaveCart(cart, user);
  return formatCartDto(updated);
}

export async function addToCart(
  user: IUser,
  params: {
    dishId: string;
    quantity?: number;
    replaceCart?: boolean;
    extraAllergens?: string[];
  }
) {
  const quantity = Math.floor(params.quantity ?? 1);
  if (!Number.isFinite(quantity) || quantity < 1 || quantity > 50) {
    throw new BadRequestError('Quantity must be an integer between 1 and 50', 'INVALID_QUANTITY');
  }

  const dish = await findDishByIdentifier(params.dishId);
  if (!dish) {
    throw new NotFoundError(`Dish ${params.dishId} not found`, 'DISH_NOT_FOUND');
  }

  const restaurant = await findRestaurantByIdentifier(dish.restaurantId);
  if (!restaurant) {
    throw new NotFoundError(`Restaurant ${dish.restaurantId} not found`, 'RESTAURANT_NOT_FOUND');
  }

  const check = checkDishCompatibility({
    dish,
    restaurant,
    userDiet: user.diet,
    userAllergens: user.allergens,
    extraAllergens: params.extraAllergens
  });

  if (!check.allowed) {
    const suggestions = await findCompatibleAlternatives({
      userCity: user.city,
      userDiet: user.diet,
      userAllergens: [...user.allergens, ...(params.extraAllergens ?? [])],
      preferredRestaurantId: restaurant.isOpen ? restaurant.id : undefined,
      maxPrice: dish.price + 100,
      limit: 4
    });

    throw new GuardrailError(
      check.reason ?? 'Dish cannot be added due to dietary or availability rules',
      check.code ?? 'GUARDRAIL_VIOLATION',
      {
        dishId: dish.id,
        dishName: dish.name,
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        violatedAllergens: check.violatedAllergens
      },
      suggestions
    );
  }

  let cart = await Cart.findOne({ userId: user._id });
  if (!cart) {
    cart = new Cart({
      userId: user._id,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      restaurantRef: restaurant._id,
      items: []
    });
  }

  if (cart.items.length > 0 && cart.restaurantId && cart.restaurantId !== restaurant.id) {
    if (!params.replaceCart) {
      throw new ConflictError(
        `Your cart currently has items from ${cart.restaurantName} (${cart.restaurantId}). Clear the cart or confirm replacing it before ordering from ${restaurant.name} (${restaurant.id}).`,
        'DIFFERENT_RESTAURANT',
        {
          currentRestaurantId: cart.restaurantId,
          currentRestaurantName: cart.restaurantName,
          requestedRestaurantId: restaurant.id,
          requestedRestaurantName: restaurant.name
        }
      );
    }
    cart.items.splice(0, cart.items.length);
  }

  cart.restaurantId = restaurant.id;
  cart.restaurantName = restaurant.name;
  cart.restaurantRef = restaurant._id;

  const existing = cart.items.find((i) => i.dishId === dish.id);
  if (existing) {
    const newQty = existing.quantity + quantity;
    if (newQty > 50) {
      throw new BadRequestError('Maximum quantity per dish is 50', 'MAX_QUANTITY_EXCEEDED');
    }
    existing.quantity = newQty;
    existing.lineTotal = dish.price * newQty;
  } else {
    cart.items.push({
      dishId: dish.id,
      dishRef: dish._id,
      name: dish.name,
      price: dish.price,
      quantity,
      vegType: dish.vegType,
      isVeg: dish.isVeg,
      isJain: dish.isJain,
      isEggetarian: dish.isEggetarian,
      spiceLevel: dish.spiceLevel,
      allergens: dish.allergens,
      preparationTime: dish.preparationTime,
      lineTotal: dish.price * quantity
    });
  }

  await recalculateAndSaveCart(cart, user);
  await invalidatePendingConfirmations(user._id);

  return {
    cart: formatCartDto(cart),
    addedItem: {
      dishId: dish.id,
      name: dish.name,
      quantity,
      unitPrice: dish.price
    },
    validation: {
      dietChecked: user.diet,
      allergensChecked: user.allergens,
      passed: true
    }
  };
}

export async function updateCartItemQuantity(
  user: IUser,
  itemIdentifier: string,
  quantity: number
) {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 50) {
    throw new BadRequestError('Quantity must be an integer between 0 and 50', 'INVALID_QUANTITY');
  }

  const cart = await Cart.findOne({ userId: user._id });
  if (!cart || cart.items.length === 0) {
    throw new NotFoundError('Cart item not found', 'CART_ITEM_NOT_FOUND');
  }

  const index = cart.items.findIndex(
    (item) => String(item._id) === itemIdentifier || item.dishId === itemIdentifier
  );
  if (index === -1) {
    throw new NotFoundError(`Cart item ${itemIdentifier} not found`, 'CART_ITEM_NOT_FOUND');
  }

  if (quantity === 0) {
    cart.items.splice(index, 1);
  } else {
    const item = cart.items[index];
    const dish = await findDishByIdentifier(item.dishId);
    const restaurant = dish ? await findRestaurantByIdentifier(dish.restaurantId) : null;
    if (!dish || !restaurant) {
      throw new NotFoundError('Dish or restaurant no longer exists', 'DISH_NOT_FOUND');
    }
    const check = checkDishCompatibility({
      dish,
      restaurant,
      userDiet: user.diet,
      userAllergens: user.allergens
    });
    if (!check.allowed) {
      throw new GuardrailError(
        check.reason ?? 'Item is no longer compatible with your dietary rules',
        check.code ?? 'GUARDRAIL_VIOLATION'
      );
    }
    item.quantity = quantity;
    item.price = dish.price;
    item.lineTotal = dish.price * quantity;
  }

  await recalculateAndSaveCart(cart, user);
  await invalidatePendingConfirmations(user._id);
  return formatCartDto(cart);
}

export async function removeCartItem(user: IUser, itemIdentifier: string) {
  const cart = await Cart.findOne({ userId: user._id });
  if (!cart || cart.items.length === 0) {
    throw new NotFoundError('Cart item not found', 'CART_ITEM_NOT_FOUND');
  }

  const index = cart.items.findIndex(
    (item) => String(item._id) === itemIdentifier || item.dishId === itemIdentifier
  );
  if (index === -1) {
    throw new NotFoundError(`Cart item ${itemIdentifier} not found`, 'CART_ITEM_NOT_FOUND');
  }

  cart.items.splice(index, 1);
  await recalculateAndSaveCart(cart, user);
  await invalidatePendingConfirmations(user._id);
  return formatCartDto(cart);
}

export async function clearCart(user: IUser) {
  const cart = await Cart.findOne({ userId: user._id });
  if (!cart) {
    return formatCartDto(null);
  }
  cart.items.splice(0, cart.items.length);
  await recalculateAndSaveCart(cart, user);
  await invalidatePendingConfirmations(user._id);
  return formatCartDto(cart);
}
