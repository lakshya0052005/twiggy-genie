import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import {
  addToCart,
  clearCart,
  getCart,
  removeCartItem,
  updateCartItemQuantity
} from '../services/cartService.js';

export const cartRouter = Router();

const addItemSchema = z.object({
  dishId: z.string().trim().min(1),
  quantity: z.coerce.number().int().min(1).max(50).optional().default(1),
  replaceCart: z.boolean().optional().default(false),
  extraAllergens: z.array(z.string()).optional()
});

const updateItemSchema = z.object({
  quantity: z.coerce.number().int().min(0).max(50)
});

cartRouter.get('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const cart = await getCart(req.user!);
    res.json({ cart });
  } catch (err) {
    next(err);
  }
});

cartRouter.post('/items', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = addItemSchema.parse(req.body);
    const result = await addToCart(req.user!, body);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

cartRouter.put('/items/:itemId', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = updateItemSchema.parse(req.body);
    const cart = await updateCartItemQuantity(req.user!, req.params.itemId, body.quantity);
    res.json({ cart });
  } catch (err) {
    next(err);
  }
});

cartRouter.delete('/items/:itemId', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const cart = await removeCartItem(req.user!, req.params.itemId);
    res.json({ cart });
  } catch (err) {
    next(err);
  }
});

cartRouter.delete('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const cart = await clearCart(req.user!);
    res.json({ cart });
  } catch (err) {
    next(err);
  }
});
