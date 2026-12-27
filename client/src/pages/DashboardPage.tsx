import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bot,
  Clock,
  Flame,
  Plus,
  Search,
  Sparkles,
  Star,
  UtensilsCrossed
} from 'lucide-react';
import { api, extractApiError } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import type { RestaurantSearchResult, UserPreferencesData } from '../types';
import { JainBadge, SpiceBadge, VegMark } from '../components/DietBadge';
import { DishVisual } from '../components/DishVisual';
import { RestaurantMenuModal } from '../components/RestaurantMenuModal';

const CUISINES = [
  'All',
  'South Indian',
  'North Indian',
  'Biryani',
  'Chinese',
  'Street Food',
  'Healthy',
  'Desserts',
  'Seafood'
];

export const DashboardPage: React.FC = () => {
  const { user } = useAuth();
  const { addItem } = useCart();

  const [query, setQuery] = useState('');
  const [selectedCuisine, setSelectedCuisine] = useState('All');
  const [maxBudget, setMaxBudget] = useState<string>('');
  const [maxEta, setMaxEta] = useState<string>('');
  const [spiceFilter, setSpiceFilter] = useState<string>('');
  const [results, setResults] = useState<RestaurantSearchResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRestId, setSelectedRestId] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<UserPreferencesData | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const runSearch = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string | number> = { limit: 18 };
      if (query.trim()) params.query = query.trim();
      if (selectedCuisine !== 'All') params.cuisine = selectedCuisine;
      if (maxBudget) params.maxBudget = Number(maxBudget);
      if (maxEta) params.maxEta = Number(maxEta);
      if (spiceFilter) params.spiceLevel = spiceFilter;

      const res = await api.get<{ restaurants: RestaurantSearchResult[] }>(
        '/api/restaurants/search',
        { params }
      );
      setResults(res.data.restaurants);
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, [query, selectedCuisine, maxBudget, maxEta, spiceFilter]);

  useEffect(() => {
    void runSearch();
  }, [runSearch]);

  useEffect(() => {
    api
      .get<UserPreferencesData>('/api/preferences')
      .then((res) => setPrefs(res.data))
      .catch(() => setPrefs(null));
  }, []);

  const handleQuickAdd = async (dishId: string) => {
    setNotice(null);
    try {
      const res = await addItem(dishId, 1, false);
      if (res.conflict) {
        setNotice(
          `Cart has items from ${res.conflict.currentRestaurantName}. Clear cart or open menu to switch.`
        );
      } else {
        setNotice('Dish added to cart!');
      }
    } catch (err) {
      setNotice(extractApiError(err).message);
    }
  };

  return (
    <div className="space-y-6">
      {/* Greeting + Genie Banner */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-gradient-to-r from-brand-charcoal via-slate-800 to-brand-charcoal p-6 text-white shadow-md">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-orange-300">
            <Sparkles className="h-3.5 w-3.5" />
            {prefs?.timeOfDayRecommendation.label ?? 'Personalized for You'}
          </span>
          <h1 className="mt-2 text-2xl font-extrabold">
            Hey {user?.name?.split(' ')[0] ?? 'there'}, hungry in {user?.city}?
          </h1>
          <p className="mt-1 text-sm text-slate-300">
            Showing <strong className="capitalize text-white">{user?.diet}</strong>-safe matches
            {user?.allergens.length ? ` excluding ${user.allergens.join(', ')}` : ''}.
          </p>
        </div>
        <Link
          to="/app/chat"
          className="inline-flex items-center gap-2 rounded-2xl bg-brand-orange px-5 py-3 text-sm font-bold text-white shadow-lg shadow-orange-500/20 transition hover:bg-brand-orangeDark"
        >
          <Bot className="h-4 w-4" />
          Ask Twiggy Genie
        </Link>
      </section>

      {notice && (
        <div className="rounded-2xl border border-orange-200 bg-orange-50 px-4 py-2.5 text-xs font-semibold text-brand-orangeDark">
          {notice}
        </div>
      )}

      {/* Search & Filters */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid gap-3 md:grid-cols-5">
          <div className="relative md:col-span-2">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search paneer, biryani, dosa, restaurant..."
              className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm focus:border-brand-orange focus:outline-none"
            />
          </div>

          <input
            type="number"
            min={50}
            value={maxBudget}
            onChange={(e) => setMaxBudget(e.target.value)}
            placeholder="Max Budget (₹)"
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-brand-orange focus:outline-none"
          />

          <input
            type="number"
            min={10}
            value={maxEta}
            onChange={(e) => setMaxEta(e.target.value)}
            placeholder="Max ETA (mins)"
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-brand-orange focus:outline-none"
          />

          <select
            value={spiceFilter}
            onChange={(e) => setSpiceFilter(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-brand-orange focus:outline-none"
          >
            <option value="">Any Spice</option>
            <option value="mild">Mild (0-1)</option>
            <option value="medium">Medium (2-3)</option>
            <option value="spicy">Spicy (3-5)</option>
          </select>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {CUISINES.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setSelectedCuisine(c)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                selectedCuisine === c
                  ? 'bg-brand-orange text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </section>

      {/* Recommended Restaurants & Matching Dishes */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-brand-charcoal">
            Compatible Restaurants &amp; Dishes ({results.length})
          </h2>
        </div>

        {loading ? (
          <div className="grid gap-4 md:grid-cols-2">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-44 animate-pulse rounded-2xl bg-slate-200/70" />
            ))}
          </div>
        ) : results.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <UtensilsCrossed className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-2 text-sm font-bold text-brand-charcoal">
              No compatible dishes matched your current filters
            </p>
            <p className="mt-1 text-xs text-brand-muted">
              Try loosening budget/ETA or ask Twiggy Genie for tailored alternatives.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {results.map((r) => (
              <div
                key={r.restaurantId}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-orange-200 hover:shadow-md"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-brand-orange">
                        {r.cuisine} • {r.restaurantId}
                      </span>
                      <h3 className="text-base font-bold text-brand-charcoal">{r.name}</h3>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
                      <Star className="h-3.5 w-3.5 fill-emerald-600 text-emerald-600" />
                      {r.rating.toFixed(1)}
                    </span>
                  </div>

                  <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-brand-muted">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-brand-orange" />
                      {r.etaMinutes ? `${r.etaMinutes} mins` : 'ETA N/A'}
                    </span>
                    {r.distanceKm !== null && <span>{r.distanceKm} km</span>}
                    <span>{r.openingHours}</span>
                  </div>

                  {/* Top 2 matching dishes */}
                  {r.dishes && r.dishes.length > 0 && (
                    <div className="mt-4 space-y-2 border-t border-slate-100 pt-3">
                      {r.dishes.slice(0, 2).map((d) => (
                        <div
                          key={d.dishId}
                          className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <DishVisual cuisine={d.cuisine} size="sm" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <VegMark vegType={d.vegType} />
                                <p className="truncate text-xs font-bold text-brand-charcoal">
                                  {d.name}
                                </p>
                                {d.isJain && <JainBadge />}
                              </div>
                              <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-500">
                                <span className="font-bold text-brand-charcoal">₹{d.price}</span>
                                <span>(Total ~₹{d.estimatedOrderTotal})</span>
                                {d.spiceLevel >= 3 && (
                                  <span className="inline-flex items-center text-rose-600">
                                    <Flame className="h-3 w-3" /> {d.spiceLevel}
                                  </span>
                                )}
                                <SpiceBadge level={d.spiceLevel} />
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleQuickAdd(d.dishId)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-bold text-brand-orange shadow-sm ring-1 ring-slate-200 transition hover:bg-brand-orange hover:text-white"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            Add
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedRestId(r.restaurantId)}
                  className="mt-4 w-full rounded-xl border border-slate-200 py-2 text-xs font-bold text-brand-slate transition hover:bg-slate-50"
                >
                  View Full Menu ({r.matchingDishesCount ?? 0} compatible)
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <RestaurantMenuModal
        restaurantId={selectedRestId}
        onClose={() => setSelectedRestId(null)}
      />
    </div>
  );
};
