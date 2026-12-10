import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useParams, useNavigate } from 'react-router-dom';
import { formatUsd, formatUzs } from '@tbot/shared';
import { useStore } from '../context/StoreContext';
import { api } from '../lib/api';
import { PaymentStep } from '../components/PaymentStep';
import { ArrowLeft } from 'lucide-react';

export function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { lang, t } = useStore();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['order', id],
    queryFn: () => api.getOrder(id!),
    enabled: Boolean(id),
    staleTime: 15_000,
  });

  if (isLoading) return <div className="text-center py-20 text-muted">Yuklanmoqda...</div>;
  if (!data) return <div className="text-center py-20"><p className="text-text">Buyurtma topilmadi</p></div>;

  const { order, events } = data;

  const statusColors: Record<string, string> = {
    awaiting_quote: 'text-yellow-400 bg-yellow-500/10',
    awaiting_payment: 'text-orange-400 bg-orange-500/10',
    receipt_submitted: 'text-blue-400 bg-blue-500/10',
    confirmed: 'text-emerald-400 bg-emerald-500/10',
    preparing: 'text-teal-400 bg-teal-500/10',
    shipped: 'text-indigo-400 bg-indigo-500/10',
    ready_pickup: 'text-purple-400 bg-purple-500/10',
    delivered: 'text-emerald-400 bg-emerald-500/10',
    cancelled: 'text-red-400 bg-red-500/10',
    expired: 'text-muted bg-input',
  };

  const statusLabel = (t.orders as Record<string, string>)[order.fulfillmentStatus] || order.fulfillmentStatus;

  return (
    <div className="flex flex-col gap-5 pb-10 max-w-lg mx-auto">
      <button type="button" onClick={() => navigate(-1)}
        className="flex items-center gap-2 text-muted hover:text-text text-[14px] font-medium min-h-[44px] -ml-1">
        <ArrowLeft className="w-5 h-5" />
        Buyurtmalarim
      </button>

      {/* Order header */}
      <div className="bg-card border border-border/60 rounded-2xl p-4">
        <div className="flex items-center justify-between mb-3">
          <h1 className="text-[20px] font-bold text-text">#{order.publicOrderCode}</h1>
          <span className={`text-[12px] font-bold px-2.5 py-1 rounded-full border border-current ${statusColors[order.fulfillmentStatus] || 'text-muted'}`}>
            {statusLabel}
          </span>
        </div>
        <div className="flex flex-col gap-1 text-[13px] text-muted">
          <span>👤 {order.recipientName} · {order.phone}</span>
          <span>📦 {order.deliveryType} · 💳 {order.paymentMethod}</span>
          {order.deliveryAddress && <span>📍 {order.deliveryAddress}</span>}
          {order.trackingCode && <span>🚚 Tracking: {order.trackingCode}</span>}
          <span>🕐 {new Date(order.createdAt).toLocaleString('uz-UZ')}</span>
        </div>
      </div>

      {order.fulfillmentStatus === 'awaiting_payment' && order.rejectionReason && (
        <p role="alert" className="rounded-2xl bg-red-500/10 p-3.5 text-[13px] font-semibold text-[var(--danger)]">
          {lang === 'ru' ? 'Чек отклонён, отправьте снова' : 'Chek rad etildi, qayta yuboring'}: {order.rejectionReason}
        </p>
      )}
      {order.fulfillmentStatus === 'receipt_submitted' && (
        <div role="status" className="surface rounded-2xl p-4 text-center">
          <p className="text-[16px] font-bold">✅ {t.payment.submittedTitle}</p>
          <p className="mt-1 text-[13px] text-muted">{t.payment.submittedDesc}</p>
        </div>
      )}
      {order.fulfillmentStatus === 'awaiting_payment' && order.paymentMethod === 'card' && (
        <PaymentStep order={order} lang={lang} onSubmitted={() => qc.invalidateQueries({ queryKey: ['order', id] })} />
      )}

      {/* Items */}
      <div className="bg-card border border-border/60 rounded-2xl divide-y divide-border/50">
        {order.items.map((item, i) => (
          <div key={i} className="flex items-center justify-between gap-3 px-4 py-3.5">
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-text">{lang === 'ru' ? item.title.ru : item.title.uz}</p>
              <p className="text-[12px] text-muted">{lang === 'ru' ? item.variantLabel.ru : item.variantLabel.uz} · ×{item.quantity}</p>
            </div>
            <span className="text-[14px] font-bold text-text flex-shrink-0">{formatUsd(item.lineTotalMinor)}</span>
          </div>
        ))}
        <div className="flex items-center justify-between px-4 py-3.5">
          <span className="text-[14px] text-muted">{t.cart.total}</span>
          <div className="text-right">
            <p className="text-[20px] font-bold text-text">{formatUsd(order.totalMinor)}</p>
            <p className="text-[12px] text-muted">≈ {formatUzs(order.totalUzs)}</p>
            {order.deliveryFeePending && <p className="text-[11px] text-orange-400">{t.checkout.feeManualNote}</p>}
          </div>
        </div>
      </div>

      {/* Events timeline */}
      {events.length > 0 && (
        <div>
          <p className="text-[12px] font-bold text-muted uppercase tracking-widest mb-2.5">Buyurtma tarixi</p>
          <div className="flex flex-col gap-2">
            {events.map((e) => (
              <div key={e.id} className="flex items-start gap-3 text-[12px]">
                <span className="text-muted mt-0.5">{new Date(e.createdAt).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' })}</span>
                <span className="text-text font-medium">{e.eventType.replace(/_/g, ' ')}{e.note ? ` — ${e.note}` : ''}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Cancel button */}
      {['awaiting_quote', 'awaiting_payment'].includes(order.fulfillmentStatus) && (
        <button type="button"
          onClick={async () => {
            if (confirm(lang === 'ru' ? 'Отменить заказ?' : 'Buyurtmani bekor qilish?')) {
              await api.cancelOrder(order.id);
              navigate('/profile');
            }
          }}
          className="py-3 rounded-2xl border border-red-500/40 text-red-400 font-semibold text-[14px] hover:bg-red-500/10 min-h-[48px]">
          Buyurtmani bekor qilish
        </button>
      )}
    </div>
  );
}
