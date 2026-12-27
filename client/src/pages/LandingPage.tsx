import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Clock,
  Lock,
  ShieldCheck,
  Sparkles,
  Star,
  Terminal,
  Utensils
} from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import type { RestaurantSearchResult } from '../types';

const EXAMPLE_PROMPTS = [
  'Order something spicy under ₹300 that arrives in 30 minutes. No peanuts. I am vegetarian.',
  'Get me a light Jain lunch without gluten.',
  '10 paneer biryanis for our team lunch — preview before placing.',
  'Bhai kuch mast South Indian breakfast suggest karo 250 ke andar.'
];

export const LandingPage: React.FC = () => {
  const { user } = useAuth();
  const [featured, setFeatured] = useState<RestaurantSearchResult[]>([]);

  useEffect(() => {
    api
      .get<{ restaurants: RestaurantSearchResult[] }>('/api/restaurants/featured')
      .then((res) => setFeatured(res.data.restaurants))
      .catch(() => setFeatured([]));
  }, []);

  return (
    <div className="min-h-screen bg-white text-brand-charcoal">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-100 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-orange text-white shadow-md shadow-orange-500/20">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <span className="text-lg font-extrabold tracking-tight text-brand-charcoal">
                Twiggy Genie
              </span>
              <span className="ml-2 hidden rounded-full bg-brand-orangeLight px-2.5 py-0.5 text-[11px] font-bold text-brand-orangeDark sm:inline-block">
                MCP v1
              </span>
            </div>
          </Link>

          <nav className="flex items-center gap-3">
            {user ? (
              <Link
                to="/app/chat"
                className="inline-flex items-center gap-2 rounded-xl bg-brand-orange px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-brand-orangeDark"
              >
                Open Genie App
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="rounded-xl px-4 py-2 text-sm font-semibold text-brand-slate transition hover:bg-slate-100"
                >
                  Log in
                </Link>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand-orange px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-brand-orangeDark"
                >
                  Sign Up
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-orange-50/70 via-white to-white py-16 sm:py-24">
        <div className="mx-auto grid max-w-7xl gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:items-center lg:px-8">
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-orange-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-brand-orangeDark shadow-sm">
              <Bot className="h-3.5 w-3.5" />
              Powered by Gemini Tool Calling + Official TypeScript MCP Server
            </div>

            <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-brand-charcoal sm:text-5xl lg:text-6xl">
              Order food with <span className="text-brand-orange">natural language</span> &amp;
              zero dietary guesswork.
            </h1>

            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-brand-muted">
              Chat with Twiggy Genie or connect Claude Desktop, Cursor, and MCP clients directly to
              our Commerce API. Backend-enforced Veg, Jain, Eggetarian, and Allergen guardrails
              with two-step cryptographic order confirmations.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                to={user ? '/app/chat' : '/register'}
                className="inline-flex items-center gap-2 rounded-2xl bg-brand-orange px-7 py-3.5 text-base font-bold text-white shadow-lg shadow-orange-500/25 transition hover:bg-brand-orangeDark"
              >
                Start Ordering
                <ArrowRight className="h-5 w-5" />
              </Link>
              <Link
                to={user ? '/app' : '/login'}
                className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 bg-white px-6 py-3.5 text-base font-semibold text-brand-charcoal transition hover:bg-slate-50"
              >
                Browse Restaurants
              </Link>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-6 text-xs font-semibold text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                Strict Allergen Guardrails
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Lock className="h-4 w-4 text-brand-orange" />
                Single-Use Confirmation IDs
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Terminal className="h-4 w-4 text-indigo-600" />
                8 Remote MCP Tools (/mcp)
              </span>
            </div>
          </div>

          {/* Interactive Preview Card */}
          <div className="lg:col-span-5">
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xl shadow-slate-200/60">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-orange text-white">
                    <Bot className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-brand-charcoal">Genie MCP Trace</p>
                    <p className="text-[11px] text-emerald-600">Veg • No Peanut • Bengaluru</p>
                  </div>
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                  Live Stream
                </span>
              </div>

              <div className="mt-4 space-y-3 text-xs">
                <div className="ml-auto max-w-[85%] rounded-2xl rounded-tr-sm bg-brand-charcoal px-3.5 py-2.5 text-white">
                  Order something spicy under ₹300 arriving in 30 mins. No peanuts.
                </div>

                <div className="space-y-1.5 rounded-2xl border border-slate-100 bg-slate-50 p-3">
                  <div className="flex items-center justify-between text-emerald-700">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      search_restaurants
                    </span>
                    <span className="text-[10px] text-slate-400">veg • no peanut • ≤30m</span>
                  </div>
                  <div className="flex items-center justify-between text-emerald-700">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      add_to_cart (D0925)
                    </span>
                    <span className="text-[10px] text-slate-400">₹170 • verified</span>
                  </div>
                  <div className="flex items-center justify-between text-amber-700">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <Lock className="h-3.5 w-3.5" />
                      preview_order (CONF-...)
                    </span>
                    <span className="text-[10px] text-slate-400">awaiting confirmation</span>
                  </div>
                </div>

                <div className="max-w-[90%] rounded-2xl rounded-tl-sm border border-orange-100 bg-orange-50/70 px-3.5 py-2.5 text-brand-charcoal">
                  Found <strong>Pav Bhaji (Combo)</strong> (Spice 4/5, ₹170, Total ₹203 with
                  delivery &amp; GST, ~21 mins). Ready to place once you confirm!
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="border-y border-slate-100 bg-slate-50/60 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <h2 className="text-3xl font-extrabold text-brand-charcoal">How Twiggy Genie Works</h2>
            <p className="mt-2 text-sm text-brand-muted">
              Unified Commerce API, Streamable HTTP MCP Server, and Gemini Agent sharing one
              verified backend.
            </p>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {[
              {
                icon: <Bot className="h-6 w-6 text-brand-orange" />,
                title: '1. Natural Language Intent',
                desc: 'Describe cravings, spice level, budget, ETA, or Hinglish requests. Gemini calls real MCP tools dynamically.'
              },
              {
                icon: <ShieldCheck className="h-6 w-6 text-emerald-600" />,
                title: '2. Backend Safety Guardrails',
                desc: 'Every cart & order check enforces Veg, Jain, Eggetarian, and Allergen constraints in code — immune to prompt injections.'
              },
              {
                icon: <Clock className="h-6 w-6 text-indigo-600" />,
                title: '3. Two-Step Confirmation & Live SSE',
                desc: 'Preview generates a single-use cryptographic confirmation ID. Track live order status via Server-Sent Events.'
              }
            ].map((card) => (
              <div
                key={card.title}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-50">
                  {card.icon}
                </div>
                <h3 className="mt-4 text-lg font-bold text-brand-charcoal">{card.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-brand-muted">{card.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Example AI Prompts */}
      <section className="py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-extrabold text-brand-charcoal">
                Try Natural Language Prompts
              </h2>
              <p className="mt-1 text-sm text-brand-muted">
                Real intents supported across web chat, Claude Desktop, and Cursor.
              </p>
            </div>
            <Link
              to={user ? '/app/chat' : '/register'}
              className="text-sm font-bold text-brand-orange hover:text-brand-orangeDark"
            >
              Launch Genie Chat →
            </Link>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {EXAMPLE_PROMPTS.map((prompt) => (
              <Link
                key={prompt}
                to={user ? `/app/chat?prompt=${encodeURIComponent(prompt)}` : '/register'}
                className="group flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-brand-orange hover:shadow-md"
              >
                <p className="text-sm font-medium text-brand-charcoal">“{prompt}”</p>
                <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-1 group-hover:text-brand-orange" />
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Featured Restaurants from MongoDB */}
      <section className="border-t border-slate-100 bg-slate-50/50 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-extrabold text-brand-charcoal">
                Featured Restaurants
              </h2>
              <p className="mt-1 text-sm text-brand-muted">
                Live top-rated open kitchens across 6 Indian cities.
              </p>
            </div>
          </div>

          {featured.length === 0 ? (
            <p className="mt-6 text-sm text-brand-muted">
              Sign in to explore all 120 restaurants and 3,000 dishes.
            </p>
          ) : (
            <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {featured.map((r) => (
                <div
                  key={r.restaurantId}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-orangeDark">
                        <Utensils className="h-3 w-3" />
                        {r.cuisine}
                      </span>
                      <h3 className="mt-2 text-lg font-bold text-brand-charcoal">{r.name}</h3>
                      <p className="text-xs text-brand-muted">
                        {r.city} • {r.openingHours}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
                      <Star className="h-3.5 w-3.5 fill-emerald-600 text-emerald-600" />
                      {r.rating.toFixed(1)}
                    </span>
                  </div>
                  <p className="mt-3 line-clamp-2 text-xs text-slate-600">{r.description}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
