import { Router } from 'express';
import { z } from 'zod';
import { createEvalToken } from '../services/authService.js';

export const evalRouter = Router();

const evalTokenSchema = z.object({
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']),
  allergens: z.array(z.string()).optional().default([]),
  city: z.string().trim().min(1),
  budget: z.coerce.number().min(0).optional(),
  name: z.string().trim().optional(),
  address: z.string().trim().optional()
});

evalRouter.post('/token', async (req, res, next) => {
  try {
    const input = evalTokenSchema.parse(req.body);
    const result = await createEvalToken(input);
    res.status(201).json({ token: result.token });
  } catch (err) {
    next(err);
  }
});
