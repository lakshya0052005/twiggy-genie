import React, { useEffect, useState } from 'react';
import { Check, Copy, Heart, Save, ShieldCheck, Terminal } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, extractApiError } from '../services/api';
import type { DietType, UserPreferencesData } from '../types';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Pune', 'Chennai'];
const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'egg', 'soy', 'gluten', 'shellfish'];

export const ProfilePage: React.FC = () => {
  const { user, updateProfile } = useAuth();

  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [address, setAddress] = useState(user?.address ?? '');
  const [city, setCity] = useState(user?.city ?? 'Bengaluru');
  const [diet, setDiet] = useState<DietType>(user?.diet ?? 'veg');
  const [allergens, setAllergens] = useState<string[]>(user?.allergens ?? []);
  const [defaultBudget, setDefaultBudget] = useState<number>(user?.defaultBudget ?? 500);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<UserPreferencesData | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (user) {
      setName(user.name);
      setPhone(user.phone);
      setAddress(user.address);
      setCity(user.city);
      setDiet(user.diet);
      setAllergens(user.allergens);
      setDefaultBudget(user.defaultBudget);
    }
  }, [user]);

  useEffect(() => {
    api
      .get<UserPreferencesData>('/api/preferences')
      .then((res) => setPrefs(res.data))
      .catch(() => setPrefs(null));
  }, []);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      await updateProfile({
        name,
        phone,
        address,
        city,
        diet,
        allergens,
        defaultBudget: Number(defaultBudget) || 500
      });
      setStatusMsg('Profile & safety preferences saved!');
    } catch (err) {
      setStatusMsg(extractApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        'twiggy-genie': {
          url: `${window.location.origin.replace(':5173', ':4000')}/mcp`,
          headers: {
            Authorization: 'Bearer <YOUR_JWT_TOKEN>'
          }
        }
      }
    },
    null,
    2
  );

  const copyConfig = () => {
    void navigator.clipboard.writeText(mcpSnippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-5 w-5 text-emerald-600" />
          <h1 className="text-xl font-extrabold text-brand-charcoal">
            Profile &amp; Dietary Guardrails
          </h1>
        </div>
        <p className="mt-1 text-xs text-brand-muted">
          Account: {user?.email} (used automatically by REST API, Genie AI, and MCP server)
        </p>

        {statusMsg && (
          <div className="mt-4 rounded-xl bg-emerald-50 px-4 py-2.5 text-xs font-bold text-emerald-800">
            {statusMsg}
          </div>
        )}

        <form onSubmit={(e) => void handleSave(e)} className="mt-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-brand-slate">Full Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-brand-orange focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-brand-slate">Phone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 9876543210"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-brand-orange focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-brand-slate">City</label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-brand-orange focus:outline-none"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-brand-slate">
                Delivery Address
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-brand-orange focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-brand-slate">
                Dietary Restriction
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['veg', 'jain', 'eggetarian', 'nonveg'] as DietType[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDiet(d)}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold capitalize transition ${
                      diet === d
                        ? 'border-brand-orange bg-brand-orangeLight text-brand-orangeDark'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-brand-slate">
                Default Budget (₹)
              </label>
              <input
                type="number"
                min={50}
                value={defaultBudget}
                onChange={(e) => setDefaultBudget(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm focus:border-brand-orange focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-brand-slate">
              Restricted Allergens
            </label>
            <div className="flex flex-wrap gap-2">
              {ALLERGENS.map((a) => {
                const active = allergens.includes(a);
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAllergen(a)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                      active
                        ? 'border-rose-500 bg-rose-50 text-rose-700'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {active ? `Blocked: ${a}` : a}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-brand-orange px-5 py-2.5 text-sm font-bold text-white transition hover:bg-brand-orangeDark disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : 'Save Preferences'}
          </button>
        </form>
      </div>

      {/* Preference Memory */}
      {prefs && (
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2">
            <Heart className="h-5 w-5 text-brand-orange" />
            <h2 className="text-lg font-extrabold text-brand-charcoal">
              Order Memory &amp; Favorites
            </h2>
          </div>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl bg-slate-50 p-4">
              <p className="text-xs text-brand-muted">Total Orders</p>
              <p className="mt-1 text-2xl font-extrabold text-brand-charcoal">
                {prefs.preferences.orderHistorySummary.totalOrders}
              </p>
            </div>
            <div className="rounded-2xl bg-slate-50 p-4">
              <p className="text-xs text-brand-muted">Total Spend</p>
              <p className="mt-1 text-2xl font-extrabold text-brand-charcoal">
                ₹{prefs.preferences.orderHistorySummary.totalSpend}
              </p>
            </div>
            <div className="rounded-2xl bg-slate-50 p-4">
              <p className="text-xs text-brand-muted">Average Order</p>
              <p className="mt-1 text-2xl font-extrabold text-brand-charcoal">
                ₹{prefs.preferences.orderHistorySummary.avgOrderValue}
              </p>
            </div>
          </div>

          {prefs.preferences.frequentlyOrderedDishes.length > 0 && (
            <div className="mt-4">
              <p className="text-xs font-bold text-slate-500">Frequently Ordered Dishes</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {prefs.preferences.frequentlyOrderedDishes.map((d) => (
                  <span
                    key={d.dishId}
                    className="rounded-full bg-orange-50 px-3 py-1 text-xs font-semibold text-brand-orangeDark"
                  >
                    {d.name} ({d.count}×)
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* MCP Client Configuration */}
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Terminal className="h-5 w-5 text-indigo-600" />
            <h2 className="text-lg font-extrabold text-brand-charcoal">
              Connect Cursor / Claude Desktop / MCP Inspector
            </h2>
          </div>
          <button
            type="button"
            onClick={copyConfig}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy JSON'}
          </button>
        </div>
        <pre className="mt-3 overflow-auto rounded-2xl bg-slate-900 p-4 text-xs text-slate-100">
          {mcpSnippet}
        </pre>
      </div>
    </div>
  );
};
