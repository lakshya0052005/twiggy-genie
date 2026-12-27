import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, extractApiError } from '../services/api';
import { useAuth } from './AuthContext';
import type { CartState, OrderPreview, OrderRecord } from '../types';

const EMPTY_CART: CartState = {
  restaurantId: null,
  restaurantName: null,
  items: [],
  itemCount: 0,
  subtotal: 0,
  deliveryFee: 0,
  taxes: 0,
  total: 0,
  updatedAt: new Date().toISOString()
};

interface CartContextValue {
  cart: CartState;
  cartLoading: boolean;
  preview: OrderPreview | null;
  previewLoading: boolean;
  cartNotice: string | null;
  clearCartNotice: () => void;
  setCartDirect: (cart: CartState) => void;
  refreshCart: () => Promise<void>;
  addItem: (
    dishId: string,
    quantity?: number,
    replaceCart?: boolean
  ) => Promise<{ conflict?: { currentRestaurantName: string; requestedRestaurantName: string } }>;
  updateQuantity: (itemId: string, quantity: number) => Promise<void>;
  removeItem: (itemId: string) => Promise<void>;
  clearCart: () => Promise<void>;
  requestPreview: (deliveryAddress?: string) => Promise<OrderPreview>;
  confirmAndPlaceOrder: (
    confirmationId: string,
    confirmHighValue?: boolean
  ) => Promise<OrderRecord>;
  clearPreview: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const [cart, setCart] = useState<CartState>(EMPTY_CART);
  const [cartLoading, setCartLoading] = useState(false);
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [cartNotice, setCartNotice] = useState<string | null>(null);

  const refreshCart = useCallback(async () => {
    if (!user) {
      setCart(EMPTY_CART);
      setPreview(null);
      return;
    }
    setCartLoading(true);
    try {
      const res = await api.get<{ cart: CartState }>('/api/cart');
      setCart(res.data.cart);
    } finally {
      setCartLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void refreshCart();
  }, [refreshCart]);

  const addItem = async (dishId: string, quantity = 1, replaceCart = false) => {
    setCartNotice(null);
    try {
      const res = await api.post<{ cart: CartState }>('/api/cart/items', {
        dishId,
        quantity,
        replaceCart
      });
      setCart(res.data.cart);
      setPreview(null);
      return {};
    } catch (err) {
      const parsed = extractApiError(err);
      if (parsed.code === 'DIFFERENT_RESTAURANT' && parsed.details) {
        return {
          conflict: {
            currentRestaurantName: String(parsed.details.currentRestaurantName ?? 'current restaurant'),
            requestedRestaurantName: String(
              parsed.details.requestedRestaurantName ?? 'new restaurant'
            )
          }
        };
      }
      setCartNotice(parsed.message);
      throw err;
    }
  };

  const updateQuantity = async (itemId: string, quantity: number) => {
    setCartNotice(null);
    const res = await api.put<{ cart: CartState }>(`/api/cart/items/${itemId}`, { quantity });
    setCart(res.data.cart);
    setPreview(null);
  };

  const removeItem = async (itemId: string) => {
    setCartNotice(null);
    const res = await api.delete<{ cart: CartState }>(`/api/cart/items/${itemId}`);
    setCart(res.data.cart);
    setPreview(null);
  };

  const clearCart = async () => {
    setCartNotice(null);
    const res = await api.delete<{ cart: CartState }>('/api/cart');
    setCart(res.data.cart);
    setPreview(null);
  };

  const requestPreview = async (deliveryAddress?: string) => {
    setPreviewLoading(true);
    setCartNotice(null);
    try {
      const res = await api.post<OrderPreview>('/api/orders/preview', { deliveryAddress });
      setPreview(res.data);
      return res.data;
    } catch (err) {
      const parsed = extractApiError(err);
      setCartNotice(parsed.message);
      throw err;
    } finally {
      setPreviewLoading(false);
    }
  };

  const confirmAndPlaceOrder = async (confirmationId: string, confirmHighValue = false) => {
    setCartNotice(null);
    const res = await api.post<{ order: OrderRecord }>('/api/orders/place', {
      confirmationId,
      confirmHighValue
    });
    setPreview(null);
    setCart(EMPTY_CART);
    return res.data.order;
  };

  return (
    <CartContext.Provider
      value={{
        cart,
        cartLoading,
        preview,
        previewLoading,
        cartNotice,
        clearCartNotice: () => setCartNotice(null),
        setCartDirect: (c) => {
          setCart(c);
          setPreview(null);
        },
        refreshCart,
        addItem,
        updateQuantity,
        removeItem,
        clearCart,
        requestPreview,
        confirmAndPlaceOrder,
        clearPreview: () => setPreview(null)
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
