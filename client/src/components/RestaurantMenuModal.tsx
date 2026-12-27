import React, { useEffect, useState } from 'react';
import { AlertCircle, Clock, Plus, Star, X } from 'lucide-react';
import { api, extractApiError } from '../services/api';
import { useCart } from '../context/CartContext';
import type { MenuItem, RestaurantSearchResult } from '../types';
import { JainBadge, SpiceBadge, VegMark } from './DietBadge';
import { DishVisual } from './DishVisual';

interface RestaurantMenuModalProps {
  restaurantId: string | null;
  onClose: () => void;
}

export const RestaurantMenuModal: React.FC<RestaurantMenuModalProps> = ({
  restaurantId,
  onClose
}) => {
  const { addItem } = useCart();
  const [loading, setLoading] = useState(false);
  const [restaurant, setRestaurant] = useState<RestaurantSearchResult | null>(null);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [conflictPrompt, setConflictPrompt] = useState<{
    dishId: string;
    currentRestaurantName: string;
    requestedRestaurantName: string;
  } | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!restaurantId) return;
    setLoading(true);
    setError(null);
    setActionMsg(null);
    api
      .get<{ restaurant: RestaurantSearchResult; menu: MenuItem[] }>(
        `/api/restaurants/${restaurantId}/menu`
      )
      .then((res) => {
        setRestaurant(res.data.restaurant);
        setMenu(res.data.menu);
      })
      .catch((err) => {
        setError(extractApiError(err).message);
      })
      .finally(() => setLoading(false));
  }, [restaurantId]);

  if (!restaurantId) return null;

  const handleAdd = async (dishId: string, replaceCart = false) => {
    setActionMsg(null);
    try {
      const res = await addItem(dishId, 1, replaceCart);
      if (res.conflict) {
        setConflictPrompt({ dishId, ...res.conflict });
      } else {
        setConflictPrompt(null);
        setActionMsg('Added to cart!');
      }
    } catch (err) {
      setActionMsg(extractApiError(err).message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-4">
          {restaurant ? (
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-xl font-bold text-brand-charcoal">{restaurant.name}</h3>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    restaurant.isOpen
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  {restaurant.isOpen ? 'Open Now' : 'Closed'}
                </span>
              </div>
              <p className="mt-0.5 text-sm text-brand-muted">
                {restaurant.cuisine} • {restaurant.city} • {restaurant.openingHours}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1 font-semibold text-amber-600">
                  <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                  {restaurant.rating.toFixed(1)}
                </span>
                {restaurant.etaMinutes && (
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-brand-orange" />
                    ~{restaurant.etaMinutes} mins ({restaurant.distanceKm ?? '?'} km)
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="h-12 w-48 animate-pulse rounded-xl bg-slate-100" />
          )}

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {actionMsg && (
          <div className="mx-6 mt-3 rounded-xl border border-orange-200 bg-orange-50 px-4 py-2 text-xs font-medium text-brand-orangeDark">
            {actionMsg}
          </div>
        )}

        {conflictPrompt && (
          <div className="mx-6 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <span>
              Cart already has items from <strong>{conflictPrompt.currentRestaurantName}</strong>.
              Replace cart with <strong>{conflictPrompt.requestedRestaurantName}</strong>?
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleAdd(conflictPrompt.dishId, true)}
                className="rounded-lg bg-brand-orange px-3 py-1.5 font-semibold text-white"
              >
                Replace Cart
              </button>
              <button
                type="button"
                onClick={() => setConflictPrompt(null)}
                className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-semibold"
              >
                Keep Current
              </button>
            </div>
          </div>
        )}

        <div className="scrollbar-thin flex-1 overflow-y-auto p-6">
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-20 animate-pulse rounded-2xl bg-slate-100" />
              ))}
            </div>
          ) : error ? (
            <div className="flex items-center gap-2 rounded-2xl bg-rose-50 p-4 text-sm text-rose-700">
              <AlertCircle className="h-5 w-5" />
              {error}
            </div>
          ) : (
            <div className="space-y-3">
              {menu.map((dish) => (
                <div
                  key={dish.dishId}
                  className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 transition ${
                    dish.isCompatibleWithProfile
                      ? 'border-slate-200 bg-white hover:border-orange-200'
                      : 'border-slate-100 bg-slate-50 opacity-75'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3.5">
                    <DishVisual cuisine={dish.cuisine} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <VegMark vegType={dish.vegType} />
                        <h4 className="font-semibold text-brand-charcoal">{dish.name}</h4>
                        {dish.isJain && <JainBadge />}
                        <SpiceBadge level={dish.spiceLevel} />
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-brand-muted">
                        <span className="font-bold text-brand-charcoal">₹{dish.price}</span>
                        <span>★ {dish.rating.toFixed(1)}</span>
                        <span>{dish.etaMinutes ?? dish.preparationTime} mins</span>
                        {dish.allergens.length > 0 && (
                          <span className="text-amber-700">
                            Allergens: {dish.allergens.join(', ')}
                          </span>
                        )}
                      </div>
                      {!dish.isCompatibleWithProfile && dish.compatibilityIssues.length > 0 && (
                        <p className="mt-1.5 text-xs font-medium text-rose-600">
                          Blocked: {dish.compatibilityIssues.join(' • ')}
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={!dish.isCompatibleWithProfile}
                    onClick={() => void handleAdd(dish.dishId)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-brand-orange px-4 py-2 text-xs font-bold text-white transition hover:bg-brand-orangeDark disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
