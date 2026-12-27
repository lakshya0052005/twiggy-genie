export type DietType = 'veg' | 'jain' | 'eggetarian' | 'nonveg';
export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  diet: DietType;
  allergens: string[];
  defaultBudget: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface DishSearchResult {
  dishId: string;
  name: string;
  price: number;
  estimatedDeliveryFee: number;
  estimatedTaxes: number;
  estimatedOrderTotal: number;
  cuisine: string;
  vegType: 'veg' | 'egg' | 'nonveg';
  isVeg: boolean;
  isJain: boolean;
  isEggetarian: boolean;
  spiceLevel: number;
  allergens: string[];
  preparationTime: number;
  etaMinutes: number | null;
  etaNote: string;
  rating: number;
  availability: boolean;
}

export interface RestaurantSearchResult {
  restaurantId: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  rating: number;
  isOpen: boolean;
  openingHours: string;
  priceBand: number;
  distanceKm: number | null;
  etaMinutes: number | null;
  etaConfidence?: string;
  etaNote?: string;
  matchingDishesCount?: number;
  dishes?: DishSearchResult[];
}

export interface MenuItem {
  dishId: string;
  _id: string;
  restaurantId: string;
  name: string;
  description: string;
  price: number;
  cuisine: string;
  vegType: 'veg' | 'egg' | 'nonveg';
  isVeg: boolean;
  isJain: boolean;
  isEggetarian: boolean;
  spiceLevel: number;
  allergens: string[];
  preparationTime: number;
  etaMinutes: number | null;
  rating: number;
  availability: boolean;
  isCompatibleWithProfile: boolean;
  compatibilityIssues: string[];
}

export interface CartItem {
  itemId: string;
  dishId: string;
  name: string;
  price: number;
  quantity: number;
  vegType: 'veg' | 'egg' | 'nonveg';
  isVeg: boolean;
  isJain: boolean;
  isEggetarian: boolean;
  spiceLevel: number;
  allergens: string[];
  preparationTime: number;
  lineTotal: number;
}

export interface CartState {
  restaurantId: string | null;
  restaurantName: string | null;
  items: CartItem[];
  itemCount: number;
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  total: number;
  updatedAt: string;
}

export interface OrderPreview {
  confirmationId: string;
  expiresAt: string;
  validationStatus: string;
  requiresExtraConfirmation: boolean;
  highValueThreshold: number;
  exceedsUserBudget: boolean;
  userDefaultBudget: number;
  budgetWarning: string | null;
  highValueNotice: string | null;
  summary: {
    restaurantId: string;
    restaurantName: string;
    deliveryAddress: string;
    deliveryCity: string;
    items: Array<{
      dishId: string;
      name: string;
      price: number;
      quantity: number;
      vegType: string;
      allergens: string[];
      lineTotal: number;
    }>;
    subtotal: number;
    deliveryFee: number;
    taxes: number;
    total: number;
    estimatedDeliveryMinutes: number;
  };
}

export interface OrderStatusHistoryEntry {
  status: OrderStatus;
  timestamp: string;
  note: string;
}

export interface OrderRecord {
  orderId: string;
  _id: string;
  restaurantId: string;
  restaurantName: string;
  items: Array<{
    dishId: string;
    name: string;
    price: number;
    quantity: number;
    vegType: string;
    allergens: string[];
    lineTotal: number;
  }>;
  deliveryAddress: string;
  deliveryCity: string;
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  total: number;
  status: OrderStatus;
  statusHistory: OrderStatusHistoryEntry[];
  estimatedDeliveryMinutes: number;
  estimatedDeliveryAt: string;
  confirmationId: string;
  cancellationReason?: string | null;
  cancelledAt?: string | null;
  canCancel: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ToolTrace {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  status: 'started' | 'completed' | 'error';
  summary: string;
  result?: unknown;
  error?: string;
  durationMs?: number;
  timestamp: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  toolTraces?: ToolTrace[];
}

export interface ConversationSummary {
  conversationId: string;
  title: string;
  updatedAt: string;
  createdAt: string;
}

export interface UserPreferencesData {
  preferences: {
    frequentlyOrderedDishes: Array<{
      dishId: string;
      name: string;
      restaurantId: string;
      count: number;
      lastOrderedAt: string;
    }>;
    favoriteRestaurants: Array<{
      restaurantId: string;
      name: string;
      cuisine: string;
      orderCount: number;
      lastOrderedAt: string;
    }>;
    orderHistorySummary: {
      totalOrders: number;
      totalSpend: number;
      avgOrderValue: number;
      preferredCuisines: string[];
      lastOrderAt: string | null;
    };
  };
  timeOfDayRecommendation: {
    label: string;
    suggestedCuisines: string[];
  };
}
