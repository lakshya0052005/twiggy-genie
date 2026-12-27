import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  CheckCircle2,
  ChefHat,
  Clock,
  MapPin,
  Package,
  Radio,
  Truck,
  XCircle
} from 'lucide-react';
import { API_BASE_URL, api, extractApiError, getStoredToken } from '../services/api';
import type { OrderRecord, OrderStatus } from '../types';

const STAGES: Array<{ key: OrderStatus; label: string; icon: React.ReactNode }> = [
  { key: 'PLACED', label: 'Placed', icon: <Package className="h-4 w-4" /> },
  { key: 'ACCEPTED', label: 'Accepted', icon: <CheckCircle2 className="h-4 w-4" /> },
  { key: 'PREPARING', label: 'Preparing', icon: <ChefHat className="h-4 w-4" /> },
  { key: 'OUT_FOR_DELIVERY', label: 'Out for Delivery', icon: <Truck className="h-4 w-4" /> },
  { key: 'DELIVERED', label: 'Delivered', icon: <CheckCircle2 className="h-4 w-4" /> }
];

export const OrdersPage: React.FC = () => {
  const { orderId: routeOrderId } = useParams<{ orderId?: string }>();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [sseConnected, setSseConnected] = useState(false);

  const loadOrders = async () => {
    setLoading(true);
    try {
      const res = await api.get<{ orders: OrderRecord[] }>('/api/orders');
      setOrders(res.data.orders);
      if (routeOrderId) {
        const match = res.data.orders.find((o) => o.orderId === routeOrderId);
        if (match) setSelectedOrder(match);
      } else if (res.data.orders.length > 0 && !selectedOrder) {
        setSelectedOrder(res.data.orders[0]);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOrders();
  }, [routeOrderId]);

  // Live SSE subscription for active selected order
  useEffect(() => {
    if (!selectedOrder) return;
    if (selectedOrder.status === 'DELIVERED' || selectedOrder.status === 'CANCELLED') {
      setSseConnected(false);
      return;
    }

    const token = getStoredToken();
    const url = `${API_BASE_URL}/api/orders/${selectedOrder.orderId}/track?stream=true&token=${encodeURIComponent(token ?? '')}`;
    const es = new EventSource(url);

    es.onopen = () => setSseConnected(true);
    es.addEventListener('status', (ev) => {
      const payload = JSON.parse((ev as MessageEvent).data) as Partial<OrderRecord>;
      setSelectedOrder((prev) => (prev ? { ...prev, ...payload } : prev));
      setOrders((prev) =>
        prev.map((o) => (o.orderId === selectedOrder.orderId ? { ...o, ...payload } : o))
      );
    });
    es.addEventListener('complete', () => {
      setSseConnected(false);
      es.close();
    });
    es.onerror = () => {
      setSseConnected(false);
    };

    return () => {
      setSseConnected(false);
      es.close();
    };
  }, [selectedOrder?.orderId, selectedOrder?.status]);

  const handleCancel = async (orderId: string) => {
    setCancelError(null);
    try {
      await api.post(`/api/orders/${orderId}/cancel`, {
        reason: 'Cancelled by user from order tracker'
      });
      await loadOrders();
    } catch (err) {
      setCancelError(extractApiError(err).message);
    }
  };

  const currentStageIndex = selectedOrder
    ? STAGES.findIndex((s) => s.key === selectedOrder.status)
    : -1;

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Orders List */}
      <div className="space-y-3 lg:col-span-4">
        <h1 className="text-xl font-extrabold text-brand-charcoal">Your Orders</h1>
        {loading ? (
          <div className="space-y-2">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-24 animate-pulse rounded-2xl bg-slate-200" />
            ))}
          </div>
        ) : orders.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-brand-muted">
            No orders placed yet. Start in Genie Chat or Dashboard!
          </div>
        ) : (
          orders.map((o) => (
            <button
              key={o.orderId}
              type="button"
              onClick={() => setSelectedOrder(o)}
              className={`w-full rounded-2xl border p-4 text-left transition ${
                selectedOrder?.orderId === o.orderId
                  ? 'border-brand-orange bg-orange-50/40 shadow-sm'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-brand-charcoal">
                  {o.orderId}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    o.status === 'DELIVERED'
                      ? 'bg-emerald-100 text-emerald-700'
                      : o.status === 'CANCELLED'
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-brand-orangeLight text-brand-orangeDark'
                  }`}
                >
                  {o.status}
                </span>
              </div>
              <p className="mt-1 text-sm font-bold text-brand-charcoal">{o.restaurantName}</p>
              <div className="mt-1 flex items-center justify-between text-xs text-brand-muted">
                <span>{o.items.length} item(s)</span>
                <span className="font-bold text-brand-charcoal">₹{o.total}</span>
              </div>
            </button>
          ))
        )}
      </div>

      {/* Live Tracking Details */}
      <div className="lg:col-span-8">
        {selectedOrder ? (
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-bold text-brand-orangeDark">
                    {selectedOrder.orderId}
                  </span>
                  {sseConnected && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                      <Radio className="h-3 w-3 animate-pulse" />
                      Live SSE
                    </span>
                  )}
                </div>
                <h2 className="mt-1 text-2xl font-extrabold text-brand-charcoal">
                  {selectedOrder.restaurantName}
                </h2>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-brand-muted">
                  <MapPin className="h-3.5 w-3.5 text-brand-orange" />
                  {selectedOrder.deliveryAddress}, {selectedOrder.deliveryCity}
                </p>
              </div>

              <div className="text-right">
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
                  <Clock className="h-3.5 w-3.5 text-brand-orange" />
                  ETA ~{selectedOrder.estimatedDeliveryMinutes} mins
                </span>
                <p className="mt-1 text-xl font-extrabold text-brand-charcoal">
                  ₹{selectedOrder.total}
                </p>
              </div>
            </div>

            {cancelError && (
              <div className="mt-4 rounded-xl bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700">
                {cancelError}
              </div>
            )}

            {/* Status Progress Bar */}
            {selectedOrder.status === 'CANCELLED' ? (
              <div className="mt-6 flex items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-800">
                <XCircle className="h-6 w-6 shrink-0" />
                <div>
                  <p className="text-sm font-bold">Order Cancelled</p>
                  <p className="text-xs">{selectedOrder.cancellationReason}</p>
                </div>
              </div>
            ) : (
              <div className="mt-6 grid grid-cols-5 gap-2">
                {STAGES.map((stage, idx) => {
                  const completed = idx <= currentStageIndex;
                  return (
                    <div key={stage.key} className="text-center">
                      <div
                        className={`mx-auto flex h-10 w-10 items-center justify-center rounded-2xl border transition ${
                          completed
                            ? 'border-brand-orange bg-brand-orange text-white shadow-sm'
                            : 'border-slate-200 bg-slate-50 text-slate-400'
                        }`}
                      >
                        {stage.icon}
                      </div>
                      <p
                        className={`mt-1.5 text-[11px] font-bold ${
                          completed ? 'text-brand-charcoal' : 'text-slate-400'
                        }`}
                      >
                        {stage.label}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Timeline */}
            <div className="mt-6 rounded-2xl bg-slate-50 p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Status Timeline
              </h3>
              <div className="mt-3 space-y-2.5">
                {selectedOrder.statusHistory.map((h, i) => (
                  <div key={i} className="flex items-start justify-between gap-4 text-xs">
                    <div>
                      <span className="font-bold text-brand-charcoal">{h.status}</span>
                      <span className="ml-2 text-slate-600">{h.note}</span>
                    </div>
                    <span className="shrink-0 text-[11px] text-slate-400">
                      {new Date(h.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Ordered Items */}
            <div className="mt-6">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Ordered Items
              </h3>
              <div className="mt-2 divide-y divide-slate-100 rounded-2xl border border-slate-100">
                {selectedOrder.items.map((item) => (
                  <div
                    key={item.dishId}
                    className="flex items-center justify-between px-4 py-2.5 text-sm"
                  >
                    <span>
                      {item.name} × {item.quantity}
                    </span>
                    <span className="font-bold">₹{item.lineTotal}</span>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  Subtotal ₹{selectedOrder.subtotal} • Delivery ₹{selectedOrder.deliveryFee} •
                  Taxes ₹{selectedOrder.taxes}
                </span>
                <span>Confirmation: {selectedOrder.confirmationId}</span>
              </div>
            </div>

            {(selectedOrder.status === 'PLACED' || selectedOrder.status === 'ACCEPTED') && (
              <div className="mt-6 flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleCancel(selectedOrder.orderId)}
                  className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100"
                >
                  Cancel Order
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="flex h-64 items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-white text-sm text-brand-muted">
            Select an order to view live tracking details.
          </div>
        )}
      </div>
    </div>
  );
};
