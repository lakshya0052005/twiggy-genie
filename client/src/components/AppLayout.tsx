import React, { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Bot,
  LayoutDashboard,
  LogOut,
  MapPin,
  PackageCheck,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  User as UserIcon
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { CartPanel } from './CartDrawer';

export const AppLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const { cart } = useCart();
  const navigate = useNavigate();
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  const navItems = [
    { to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/app/chat', label: 'Genie AI Chat', icon: Bot, end: false },
    { to: '/app/orders', label: 'Live Orders', icon: PackageCheck, end: false },
    { to: '/app/profile', label: 'Profile & MCP', icon: UserIcon, end: false }
  ];

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="flex items-center gap-2.5 border-b border-slate-100 px-6 py-5">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-brand-orange text-white shadow-md shadow-orange-500/20">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <span className="block text-base font-extrabold tracking-tight text-brand-charcoal">
                Twiggy Genie
              </span>
              <span className="block text-[11px] font-medium text-brand-orangeDark">
                MCP Food AI
              </span>
            </div>
          </Link>
        </div>

        <nav className="flex-1 space-y-1.5 px-3 py-5">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                    isActive
                      ? 'bg-brand-orangeLight text-brand-orangeDark'
                      : 'text-brand-slate hover:bg-slate-100'
                  }`
                }
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </NavLink>
            );
          })}
        </nav>

        {user && (
          <div className="m-3 rounded-2xl border border-slate-100 bg-slate-50 p-3.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-brand-charcoal">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Active Guardrails
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
              <span className="rounded-full bg-white px-2 py-0.5 font-semibold capitalize text-brand-charcoal shadow-sm">
                Diet: {user.diet}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 font-medium text-slate-600 shadow-sm">
                <MapPin className="h-3 w-3 text-brand-orange" />
                {user.city}
              </span>
            </div>
            {user.allergens.length > 0 && (
              <p className="mt-1.5 text-[11px] font-medium text-rose-600">
                No: {user.allergens.join(', ')}
              </p>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:px-8">
          <div className="flex items-center gap-3">
            <Link to="/" className="flex items-center gap-2 lg:hidden">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-orange text-white">
                <Sparkles className="h-4 w-4" />
              </div>
              <span className="font-extrabold text-brand-charcoal">Twiggy Genie</span>
            </Link>
            <div className="hidden items-center gap-2 text-xs text-brand-muted sm:flex">
              <MapPin className="h-3.5 w-3.5 text-brand-orange" />
              <span>
                Delivering to <strong className="text-brand-charcoal">{user?.city}</strong>
                {user?.address ? ` — ${user.address}` : ''}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Mobile quick nav */}
            <div className="flex items-center gap-1 lg:hidden">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `rounded-lg p-2 ${
                        isActive ? 'bg-brand-orangeLight text-brand-orangeDark' : 'text-slate-600'
                      }`
                    }
                    title={item.label}
                  >
                    <Icon className="h-4 w-4" />
                  </NavLink>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setMobileCartOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-orange-200 bg-brand-orangeLight px-3 py-1.5 text-xs font-bold text-brand-orangeDark transition hover:bg-orange-100 lg:hidden"
            >
              <ShoppingBag className="h-4 w-4" />
              <span>{cart.itemCount}</span>
              {cart.total > 0 && <span>• ₹{cart.total}</span>}
            </button>
          </div>
        </header>

        <div className="flex min-h-0 flex-1 gap-6 p-4 lg:p-6">
          <main className="min-w-0 flex-1">
            <Outlet />
          </main>

          {/* Persistent Desktop Live Cart Panel */}
          <aside className="hidden w-80 shrink-0 xl:block">
            <div className="sticky top-20 h-[calc(100vh-6.5rem)]">
              <CartPanel />
            </div>
          </aside>
        </div>
      </div>

      {/* Mobile Cart Slide-Over */}
      {mobileCartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-sm xl:hidden">
          <div className="h-full w-full max-w-sm bg-white p-3">
            <CartPanel compact onCloseMobile={() => setMobileCartOpen(false)} />
          </div>
        </div>
      )}
    </div>
  );
};
