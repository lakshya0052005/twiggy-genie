import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  X
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { extractApiError } from '../services/api';
import { VegMark } from './DietBadge';

interface CartPanelProps {
  compact?: boolean;
  onCloseMobile?: () => void;
}

export const CartPanel: React.FC<CartPanelProps> = ({ compact = false, onCloseMobile }) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const {
    cart,
    preview,
    previewLoading,
    cartNotice,
    clearCartNotice,
    updateQuantity,
    removeItem,
    clearCart,
    requestPreview,
    confirmAndPlaceOrder,
    clearPreview
  } = useCart();

  const [deliveryAddress, setDeliveryAddress] = useState(user?.address || '');
  const [highValueChecked, setHighValueChecked] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);

  useEffect(() => {
    if (user?.address && !deliveryAddress) {
      setDeliveryAddress(user.address);
    }
  }, [user?.address, deliveryAddress]);

  useEffect(() => {
    setHighValueChecked(false);
    setPlaceError(null);
    if (!preview?.expiresAt) {
      setRemainingSeconds(0);
      return;
    }
    const updateTimer = () => {
      const diff = Math.max(
        0,
        Math.floor((new Date(preview.expiresAt).getTime() - Date.now()) / 1000)
      );
      setRemainingSeconds(diff);
    };
    updateTimer();
    const id = setInterval(updateTimer, 1000);
    return () => clearInterval(id);
  }, [preview]);

  const handlePreview = async () => {
    setPlaceError(null);
    try {
      await requestPreview(deliveryAddress.trim() || undefined);
    } catch {
      // handled by cartNotice
    }
  };

  const handlePlaceOrder = async () => {
    if (!preview) return;
    if (preview.requiresExtraConfirmation && !highValueChecked) {
      setPlaceError('Please tick the high-value order confirmation above ₹2,000 before placing.');
      return;
    }
    setPlacing(true);
    setPlaceError(null);
    try {
      const order = await confirmAndPlaceOrder(
        preview.confirmationId,
        preview.requiresExtraConfirmation ? highValueChecked : false
      );
      onCloseMobile?.();
      navigate(`/app/orders/${order.orderId}`);
    } catch (err) {
      setPlaceError(extractApiError(err).message);
    } finally {
      setPlacing(false);
    }
  };

  const mins = Math.floor(remainingSeconds / 60);
  const secs = remainingSeconds % 60;

  return (
    <div
      className={`flex h-full flex-col rounded-2xl border border-slate-200 bg-white shadow-sm ${
        compact ? '' : 'p-4'
      }`}
    >
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-orangeLight text-brand-orange">
            <ShoppingBag className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-brand-charcoal">Live Cart</h2>
            <p className="text-xs text-brand-muted">
              {cart.restaurantName ? cart.restaurantName : 'No restaurant selected'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {cart.items.length > 0 && (
            <button
              type="button"
              onClick={() => void clearCart()}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-rose-600 transition hover:bg-rose-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 lg:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {cartNotice && (
        <div className="mx-4 mt-3 flex items-start justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          <span>{cartNotice}</span>
          <button type="button" onClick={clearCartNotice} className="shrink-0 font-bold">
            ×
          </button>
        </div>
      )}

      <div className="scrollbar-thin flex-1 overflow-y-auto px-4 py-3">
        {cart.items.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center text-center">
            <ShoppingBag className="mb-2 h-10 w-10 text-slate-300" />
            <p className="text-sm font-semibold text-slate-600">Your cart is empty</p>
            <p className="mt-1 max-w-[220px] text-xs text-slate-400">
              Ask Twiggy Genie to find dishes or browse menus to add items safely.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {cart.items.map((item) => (
              <div
                key={item.itemId}
                className="flex items-start justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <VegMark vegType={item.vegType} />
                    <p className="truncate text-sm font-semibold text-brand-charcoal">
                      {item.name}
                    </p>
                  </div>
                  <p className="mt-0.5 text-xs text-brand-muted">
                    ₹{item.price} × {item.quantity} ={' '}
                    <span className="font-semibold text-brand-charcoal">₹{item.lineTotal}</span>
                  </p>
                  {item.allergens.length > 0 && (
                    <p className="mt-1 text-[11px] text-slate-400">
                      Allergens: {item.allergens.join(', ')}
                    </p>
                  )}
                </div>

                <div className="flex flex-col items-end gap-1.5">
                  <div className="flex items-center rounded-lg border border-slate-200 bg-white">
                    <button
                      type="button"
                      onClick={() => void updateQuantity(item.itemId, item.quantity - 1)}
                      className="p-1.5 text-slate-600 hover:bg-slate-100"
                      aria-label={`Decrease ${item.name}`}
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="min-w-[24px] text-center text-xs font-bold">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => void updateQuantity(item.itemId, item.quantity + 1)}
                      className="p-1.5 text-brand-orange hover:bg-orange-50"
                      aria-label={`Increase ${item.name}`}
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => void removeItem(item.itemId)}
                    className="text-[11px] font-medium text-slate-400 hover:text-rose-600"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {cart.items.length > 0 && (
        <div className="border-t border-slate-100 px-4 py-3.5">
          <div className="mb-3">
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Delivery Address
            </label>
            <input
              type="text"
              value={deliveryAddress}
              onChange={(e) => setDeliveryAddress(e.target.value)}
              placeholder={`${user?.city ?? 'Bengaluru'} street address`}
              className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs focus:border-brand-orange focus:outline-none"
            />
          </div>

          <div className="space-y-1.5 text-xs text-brand-slate">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>₹{cart.subtotal}</span>
            </div>
            <div className="flex justify-between">
              <span>Delivery Fee</span>
              <span>₹{cart.deliveryFee}</span>
            </div>
            <div className="flex justify-between">
              <span>Taxes (5% GST)</span>
              <span>₹{cart.taxes}</span>
            </div>
            <div className="flex justify-between border-t border-slate-100 pt-2 text-sm font-bold text-brand-charcoal">
              <span>Total</span>
              <span>₹{cart.total}</span>
            </div>
          </div>

          {!preview ? (
            <button
              type="button"
              disabled={previewLoading}
              onClick={() => void handlePreview()}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-brand-orange px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-orangeDark disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              {previewLoading ? 'Validating Cart...' : 'Preview Order'}
            </button>
          ) : (
            <div className="mt-3 rounded-xl border border-orange-200 bg-orange-50/70 p-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-xs font-bold text-brand-charcoal">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  Order Preview Ready
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-brand-orangeDark">
                  <Clock className="h-3 w-3" />
                  {mins}:{secs.toString().padStart(2, '0')}
                </span>
              </div>

              <div className="mt-2 rounded-lg bg-white px-2.5 py-1.5 text-[11px]">
                <span className="text-slate-500">Confirmation ID: </span>
                <span className="font-mono font-bold text-brand-charcoal">
                  {preview.confirmationId}
                </span>
              </div>

              {preview.budgetWarning && (
                <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-amber-100/80 px-2.5 py-1.5 text-[11px] text-amber-900">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {preview.budgetWarning}
                </p>
              )}

              {preview.requiresExtraConfirmation && (
                <label className="mt-2 flex cursor-pointer items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-2 text-[11px] font-medium text-rose-800">
                  <input
                    type="checkbox"
                    checked={highValueChecked}
                    onChange={(e) => setHighValueChecked(e.target.checked)}
                    className="mt-0.5 rounded border-rose-300 text-brand-orange focus:ring-brand-orange"
                  />
                  <span>
                    I explicitly confirm placing this high-value order totaling ₹
                    {preview.summary.total} (exceeds ₹2,000 threshold).
                  </span>
                </label>
              )}

              {placeError && (
                <p className="mt-2 text-xs font-medium text-rose-700">{placeError}</p>
              )}

              <div className="mt-2.5 flex gap-2">
                <button
                  type="button"
                  disabled={placing || remainingSeconds === 0}
                  onClick={() => void handlePlaceOrder()}
                  className="flex-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                >
                  {placing ? 'Placing...' : `Confirm & Pay ₹${preview.summary.total}`}
                </button>
                <button
                  type="button"
                  onClick={clearPreview}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
