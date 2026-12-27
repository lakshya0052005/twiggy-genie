import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { User, type IUser } from '../models/index.js';
import { searchRestaurants, getRestaurantMenu } from '../services/restaurantService.js';
import { addToCart, getCart } from '../services/cartService.js';
import { cancelOrder, placeOrder, previewOrder, trackOrder } from '../services/orderService.js';
import { AppError, GuardrailError } from '../utils/errors.js';
import { redactSensitiveData } from '../guardrails/index.js';

function formatMcpSuccess<T extends Record<string, unknown>>(data: T, summaryText?: string) {
  const safeData = redactSensitiveData(data);
  return {
    structuredContent: safeData,
    content: [
      {
        type: 'text' as const,
        text: summaryText ? `${summaryText}\n\n${JSON.stringify(safeData, null, 2)}` : JSON.stringify(safeData, null, 2)
      }
    ]
  };
}

function formatMcpError(err: unknown) {
  if (err instanceof GuardrailError) {
    return {
      isError: true,
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify(
            redactSensitiveData({
              error: true,
              code: err.code,
              message: err.message,
              details: err.details,
              suggestions: err.suggestions
            }),
            null,
            2
          )
        }
      ]
    };
  }
  if (err instanceof AppError) {
    return {
      isError: true,
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify(
            redactSensitiveData({
              error: true,
              code: err.code,
              message: err.message,
              details: err.details
            }),
            null,
            2
          )
        }
      ]
    };
  }
  const msg = err instanceof Error ? err.message : 'Unexpected tool error';
  return {
    isError: true,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify({ error: true, code: 'TOOL_ERROR', message: msg })
      }
    ]
  };
}

const searchDishSchema = z.object({
  dishId: z.string(),
  name: z.string(),
  price: z.number(),
  estimatedDeliveryFee: z.number(),
  estimatedTaxes: z.number(),
  estimatedOrderTotal: z.number(),
  cuisine: z.string(),
  vegType: z.string(),
  isVeg: z.boolean(),
  isJain: z.boolean(),
  isEggetarian: z.boolean(),
  spiceLevel: z.number(),
  allergens: z.array(z.string()),
  preparationTime: z.number(),
  etaMinutes: z.number().nullable(),
  etaNote: z.string(),
  rating: z.number(),
  availability: z.boolean()
});

const cartItemSchema = z.object({
  itemId: z.string(),
  dishId: z.string(),
  name: z.string(),
  price: z.number(),
  quantity: z.number(),
  vegType: z.string(),
  isVeg: z.boolean(),
  isJain: z.boolean(),
  isEggetarian: z.boolean(),
  spiceLevel: z.number(),
  allergens: z.array(z.string()),
  preparationTime: z.number(),
  lineTotal: z.number()
});

const cartShape = z.object({
  restaurantId: z.string().nullable(),
  restaurantName: z.string().nullable(),
  items: z.array(cartItemSchema),
  itemCount: z.number(),
  subtotal: z.number(),
  deliveryFee: z.number(),
  taxes: z.number(),
  total: z.number(),
  updatedAt: z.string()
});

/**
 * Creates a user-scoped McpServer instance registering all 8 Twiggy Genie MCP tools.
 * Every tool invokes the shared commerce/guardrail services using the authenticated user's DB profile.
 */
export function createTwiggyMcpServer(getUser: () => Promise<IUser>): McpServer {
  const server = new McpServer({
    name: 'twiggy-genie-mcp',
    version: '1.0.0'
  });

  // Always reload fresh user profile from DB so profile updates/guardrails stay current
  const resolveFreshUser = async (): Promise<IUser> => {
    const initial = await getUser();
    const fresh = await User.findById(initial._id);
    return fresh ?? initial;
  };

  // TOOL 1: search_restaurants
  server.registerTool(
    'search_restaurants',
    {
      title: 'Search Restaurants & Dishes',
      description:
        'Search open restaurants and compatible dishes filtered by city, cuisine, diet, budget, rating, ETA, spice level, and allergens. Enforces the authenticated user profile diet and allergens.',
      inputSchema: {
        city: z.string().optional().describe('City name (defaults to user city)'),
        cuisine: z.string().optional().describe('Cuisine type e.g. South Indian, Chinese, North Indian, Biryani, Desserts, Healthy, Street Food, Seafood'),
        query: z.string().optional().describe('Dish or restaurant keyword e.g. paneer, dosa, biryani'),
        diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional().describe('Dietary preference (cannot loosen user profile diet)'),
        maxBudget: z.number().positive().optional().describe('Maximum order total in INR including delivery fee & taxes'),
        minRating: z.number().min(0).max(5).optional().describe('Minimum restaurant rating (0-5)'),
        maxEta: z.number().positive().optional().describe('Maximum delivery ETA in minutes'),
        spiceLevel: z.union([z.number().min(0).max(5), z.string()]).optional().describe('Spice level (0-5 or mild/medium/spicy)'),
        allergens: z.array(z.string()).optional().describe('Additional allergens to exclude')
      },
      outputSchema: {
        city: z.string(),
        effectiveDiet: z.string(),
        effectiveAllergens: z.array(z.string()),
        totalMatches: z.number(),
        restaurants: z.array(
          z.object({
            restaurantId: z.string(),
            name: z.string(),
            city: z.string(),
            cuisine: z.string(),
            description: z.string(),
            rating: z.number(),
            isOpen: z.boolean(),
            openingHours: z.string(),
            priceBand: z.number(),
            distanceKm: z.number().nullable(),
            etaMinutes: z.number().nullable(),
            etaConfidence: z.string(),
            etaNote: z.string(),
            matchingDishesCount: z.number(),
            dishes: z.array(searchDishSchema)
          })
        )
      }
    },
    async (args) => {
      try {
        const user = await resolveFreshUser();
        const result = await searchRestaurants(args, user);
        return formatMcpSuccess(result);
      } catch (err) {
        return formatMcpError(err);
      }
    }
  );

  // TOOL 2: get_menu
  server.registerTool(
    'get_menu',
    {
      title: 'Get Restaurant Menu',
      description:
        'Retrieve restaurant details and complete menu with dish descriptions, prices, dietary compatibility labels, allergens, spice levels, and availability.',
      inputSchema: {
        restaurantId: z.string().min(1).describe('Restaurant ID (e.g. R001)')
      },
      outputSchema: {
        restaurant: z.object({
          restaurantId: z.string(),
          _id: z.string(),
          name: z.string(),
          city: z.string(),
          cuisine: z.string(),
          description: z.string(),
          rating: z.number(),
          isOpen: z.boolean(),
          openingHours: z.string(),
          priceBand: z.number(),
          distanceKm: z.number().nullable(),
          etaMinutes: z.number().nullable(),
          etaNote: z.string()
        }),
        menuCount: z.number(),
        menu: z.array(
          z.object({
            dishId: z.string(),
            _id: z.string(),
            restaurantId: z.string(),
            name: z.string(),
            description: z.string(),
            price: z.number(),
            cuisine: z.string(),
            vegType: z.string(),
            isVeg: z.boolean(),
            isJain: z.boolean(),
            isEggetarian: z.boolean(),
            spiceLevel: z.number(),
            allergens: z.array(z.string()),
            preparationTime: z.number(),
            etaMinutes: z.number().nullable(),
            rating: z.number(),
            availability: z.boolean(),
            isCompatibleWithProfile: z.boolean(),
            compatibilityIssues: z.array(z.string())
          })
        )
      }
    },
    async (args) => {
      try {
        const user = await resolveFreshUser();
        const result = await getRestaurantMenu(args.restaurantId, user);
        return formatMcpSuccess(result);
      } catch (err) {
        return formatMcpError(err);
      }
    }
  );

  // TOOL 3: add_to_cart
  server.registerTool(
    'add_to_cart',
    {
      title: 'Add Dish to Cart',
      description:
        'Add a dish to the authenticated user cart after validating dietary compatibility, allergen restrictions, restaurant open status, and dish availability.',
      inputSchema: {
        dishId: z.string().min(1).describe('Dish ID (e.g. D0001)'),
        quantity: z.number().int().min(1).max(50).optional().default(1).describe('Quantity to add (1-50)'),
        replaceCart: z.boolean().optional().default(false).describe('Set true only if user explicitly confirmed switching restaurants')
      },
      outputSchema: {
        cart: cartShape,
        addedItem: z.object({
          dishId: z.string(),
          name: z.string(),
          quantity: z.number(),
          unitPrice: z.number()
        }),
        validation: z.object({
          dietChecked: z.string(),
          allergensChecked: z.array(z.string()),
          passed: z.boolean()
        })
      }
    },
    async (args) => {
      try {
        const user = await resolveFreshUser();
        const result = await addToCart(user, args);
        return formatMcpSuccess({
          ...result,
          cart: {
            ...result.cart,
            updatedAt: new Date(result.cart.updatedAt).toISOString()
          }
        });
      } catch (err) {
        return formatMcpError(err);
      }
    }
  );

  // TOOL 4: view_cart
  server.registerTool(
    'view_cart',
    {
      title: 'View Cart',
      description:
        'Return the authenticated user current cart, item quantities, subtotal, delivery fee, taxes, and final total.',
      inputSchema: {},
      outputSchema: {
        restaurantId: z.string().nullable(),
        restaurantName: z.string().nullable(),
        items: z.array(cartItemSchema),
        itemCount: z.number(),
        subtotal: z.number(),
        deliveryFee: z.number(),
        taxes: z.number(),
        total: z.number(),
        updatedAt: z.string()
      }
    },
    async () => {
      try {
        const user = await resolveFreshUser();
        const cart = await getCart(user);
        return formatMcpSuccess({
          ...cart,
          updatedAt: new Date(cart.updatedAt).toISOString()
        });
      } catch (err) {
        return formatMcpError(err);
      }
    }
  );

  // TOOL 5: preview_order
  server.registerTool(
    'preview_order',
    {
      title: 'Preview Order & Generate Confirmation ID',
      description:
        'Revalidate cart items, diet, allergens, availability, and pricing, then generate a short-lived single-use confirmationId required before calling place_order.',
      inputSchema: {
        deliveryAddress: z.string().optional().describe('Optional delivery address override')
      },
      outputSchema: {
        confirmationId: z.string(),
        expiresAt: z.string(),
        validationStatus: z.string(),
        requiresExtraConfirmation: z.boolean(),
        highValueThreshold: z.number(),
        exceedsUserBudget: z.boolean(),
        userDefaultBudget: z.number(),
        budgetWarning: z.string().nullable(),
        highValueNotice: z.string().nullable(),
        summary: z.object({
          restaurantId: z.string(),
          restaurantName: z.string(),
          deliveryAddress: z.string(),
          deliveryCity: z.string(),
          items: z.array(
            z.object({
              dishId: z.string(),
              name: z.string(),
              price: z.number(),
              quantity: z.number(),
              vegType: z.string(),
              allergens: z.array(z.string()),
              lineTotal: z.number()
            })
          ),
          subtotal: z.number(),
          deliveryFee: z.number(),
          taxes: z.number(),
          total: z.number(),
          estimatedDeliveryMinutes: z.number()
        })
      }
    },
    async (args) => {
      try {
        const user = await resolveFreshUser();
        const preview = await previewOrder(user, { deliveryAddress: args.deliveryAddress });
        return formatMcpSuccess({
          ...preview,
          expiresAt: preview.expiresAt.toISOString()
        });
      } catch (err) {
        return formatMcpError(err);
      }
    }
  );

  // TOOL 6: place_order
  server.registerTool(
    'place_order',
    {
      title: 'Place Order',
      description:
        'Place an order using a valid, non-expired confirmationId obtained from preview_order after explicit user confirmation. Orders above ₹2,000 require confirmHighValue=true after a second explicit confirmation.',
      inputSchema: {
        confirmationId: z.string().min(1).describe('Valid confirmationId from preview_order'),
        confirmHighValue: z
          .boolean()
          .optional()
          .default(false)
          .describe('Must be true only after user explicitly re-confirms an order exceeding ₹2,000')
      },
      outputSchema: {
        orderId: z.string(),
        restaurantId: z.string(),
        restaurantName: z.string(),
        status: z.string(),
        subtotal: z.number(),
        deliveryFee: z.number(),
        taxes: z.number(),
        total: z.number(),
        deliveryAddress: z.string(),
        deliveryCity: z.string(),
        estimatedDeliveryMinutes: z.number(),
        estimatedDeliveryAt: z.string(),
        confirmationId: z.string()
      }
    },
    async (args) => {
      try {
        const user = await resolveFreshUser();
        const order = await placeOrder(user, args);
        return formatMcpSuccess({
          orderId: order.orderId,
          restaurantId: order.restaurantId,
          restaurantName: order.restaurantName,
          status: order.status,
          subtotal: order.subtotal,
          deliveryFee: order.deliveryFee,
          taxes: order.taxes,
          total: order.total,
          deliveryAddress: order.deliveryAddress,
          deliveryCity: order.deliveryCity,
          estimatedDeliveryMinutes: order.estimatedDeliveryMinutes,
          estimatedDeliveryAt: new Date(order.estimatedDeliveryAt).toISOString(),
          confirmationId: order.confirmationId
        });
      } catch (err) {
        return formatMcpError(err);
      }
    }
  );

  // TOOL 7: track_order
  server.registerTool(
    'track_order',
    {
      title: 'Track Order',
      description:
        'Track the live status, status history timeline, and estimated delivery of an order owned by the authenticated user.',
      inputSchema: {
        orderId: z.string().min(1).describe('Order ID (e.g. ORD-...)')
      },
      outputSchema: {
        orderId: z.string(),
        restaurantId: z.string(),
        restaurantName: z.string(),
        status: z.string(),
        statusHistory: z.array(
          z.object({
            status: z.string(),
            timestamp: z.string(),
            note: z.string()
          })
        ),
        estimatedDeliveryMinutes: z.number(),
        estimatedDeliveryAt: z.string(),
        deliveryAddress: z.string(),
        deliveryCity: z.string(),
        subtotal: z.number(),
        deliveryFee: z.number(),
        taxes: z.number(),
        total: z.number(),
        canCancel: z.boolean()
      }
    },
    async (args) => {
      try {
        const user = await resolveFreshUser();
        const tracking = await trackOrder(user, args.orderId);
        return formatMcpSuccess({
          orderId: tracking.orderId,
          restaurantId: tracking.restaurantId,
          restaurantName: tracking.restaurantName,
          status: tracking.status,
          statusHistory: tracking.statusHistory.map((h) => ({
            status: h.status,
            timestamp: new Date(h.timestamp).toISOString(),
            note: h.note
          })),
          estimatedDeliveryMinutes: tracking.estimatedDeliveryMinutes,
          estimatedDeliveryAt: new Date(tracking.estimatedDeliveryAt).toISOString(),
          deliveryAddress: tracking.deliveryAddress,
          deliveryCity: tracking.deliveryCity,
          subtotal: tracking.subtotal,
          deliveryFee: tracking.deliveryFee,
          taxes: tracking.taxes,
          total: tracking.total,
          canCancel: tracking.canCancel
        });
      } catch (err) {
        return formatMcpError(err);
      }
    }
  );

  // TOOL 8: cancel_order
  server.registerTool(
    'cancel_order',
    {
      title: 'Cancel Order',
      description:
        'Cancel an order owned by the authenticated user if it is still in PLACED or ACCEPTED status.',
      inputSchema: {
        orderId: z.string().min(1).describe('Order ID to cancel'),
        reason: z.string().optional().describe('Optional cancellation reason')
      },
      outputSchema: {
        orderId: z.string(),
        status: z.string(),
        cancellationReason: z.string().nullable(),
        cancelledAt: z.string().nullable()
      }
    },
    async (args) => {
      try {
        const user = await resolveFreshUser();
        const result = await cancelOrder(user, args.orderId, args.reason);
        return formatMcpSuccess({
          orderId: result.orderId,
          status: result.status,
          cancellationReason: result.cancellationReason,
          cancelledAt: result.cancelledAt ? new Date(result.cancelledAt).toISOString() : null
        });
      } catch (err) {
        return formatMcpError(err);
      }
    }
  );

  return server;
}
