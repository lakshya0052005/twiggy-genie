import React from 'react';
import { Flame } from 'lucide-react';

export const VegMark: React.FC<{ vegType: 'veg' | 'egg' | 'nonveg' | string }> = ({ vegType }) => {
  const color =
    vegType === 'veg'
      ? 'border-emerald-600 text-emerald-600'
      : vegType === 'egg'
        ? 'border-amber-500 text-amber-500'
        : 'border-rose-600 text-rose-600';
  const dot =
    vegType === 'veg' ? 'bg-emerald-600' : vegType === 'egg' ? 'bg-amber-500' : 'bg-rose-600';
  const label = vegType === 'veg' ? 'Vegetarian' : vegType === 'egg' ? 'Eggetarian' : 'Non-Veg';

  return (
    <span
      title={label}
      className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border ${color}`}
    >
      <span className={`h-2 w-2 rounded-full ${dot}`} />
    </span>
  );
};

export const SpiceBadge: React.FC<{ level: number }> = ({ level }) => {
  if (level <= 0) {
    return (
      <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
        No Spice
      </span>
    );
  }
  const color =
    level >= 4
      ? 'bg-rose-50 text-rose-700 border-rose-200'
      : level >= 2
        ? 'bg-amber-50 text-amber-700 border-amber-200'
        : 'bg-emerald-50 text-emerald-700 border-emerald-200';
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${color}`}
    >
      <Flame className="h-3 w-3" />
      Spice {level}/5
    </span>
  );
};

export const JainBadge: React.FC = () => (
  <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
    Jain
  </span>
);
