import React from 'react';
import { CakeSlice, Coffee, Fish, Flame, Salad, Soup, UtensilsCrossed } from 'lucide-react';

const CUISINE_THEMES: Record<string, { bg: string; icon: React.ReactNode }> = {
  'South Indian': {
    bg: 'from-amber-500/15 via-orange-500/10 to-yellow-500/15 text-amber-700',
    icon: <Coffee className="h-6 w-6" />
  },
  'North Indian': {
    bg: 'from-orange-500/20 via-red-500/10 to-amber-500/15 text-orange-700',
    icon: <Flame className="h-6 w-6" />
  },
  Chinese: {
    bg: 'from-rose-500/15 via-orange-500/10 to-amber-500/15 text-rose-700',
    icon: <Soup className="h-6 w-6" />
  },
  Biryani: {
    bg: 'from-amber-600/20 via-orange-500/15 to-rose-500/10 text-amber-800',
    icon: <Flame className="h-6 w-6" />
  },
  Desserts: {
    bg: 'from-pink-500/15 via-rose-400/10 to-amber-400/15 text-pink-700',
    icon: <CakeSlice className="h-6 w-6" />
  },
  Healthy: {
    bg: 'from-emerald-500/15 via-teal-500/10 to-lime-500/15 text-emerald-700',
    icon: <Salad className="h-6 w-6" />
  },
  Seafood: {
    bg: 'from-sky-500/15 via-cyan-500/10 to-indigo-500/15 text-sky-700',
    icon: <Fish className="h-6 w-6" />
  },
  'Street Food': {
    bg: 'from-orange-500/20 via-yellow-500/15 to-red-500/10 text-orange-700',
    icon: <UtensilsCrossed className="h-6 w-6" />
  }
};

export const DishVisual: React.FC<{ cuisine: string; size?: 'sm' | 'md' }> = ({
  cuisine,
  size = 'md'
}) => {
  const theme = CUISINE_THEMES[cuisine] ?? {
    bg: 'from-orange-500/15 to-amber-500/15 text-brand-orangeDark',
    icon: <UtensilsCrossed className="h-6 w-6" />
  };

  const dims = size === 'sm' ? 'h-11 w-11 rounded-xl' : 'h-14 w-14 rounded-2xl';
  return (
    <div
      className={`flex shrink-0 items-center justify-center bg-gradient-to-br ${theme.bg} ${dims} border border-white/60 shadow-inner`}
    >
      {theme.icon}
    </div>
  );
};
