// Admin order messages in Telegram: the text, the inline buttons under it, and the
// mapping from a pressed button (callback_data) back to an order action.
import type { Order, UserProfile } from '@tbot/shared';

export type OrderBuyer = Pick<UserProfile, 'telegramId' | 'firstName' | 'lastName' | 'username'>;

type InlineButton = { text: string; callback_data?: string; web_app?: { url: string }; url?: string };
export type InlineKeyboard = InlineButton[][];

/** Short codes keep callback_data well under Telegram's 64-byte limit. */
const ACTION_CODES = {
  approve_payment: 'ap',
  reject_payment: 'rp',
  confirm_order: 'co',
  mark_preparing: 'pr',
  mark_shipped: 'sh',
  mark_ready_pickup: 'rd',
  mark_delivered: 'dl',
  cancel_order: 'cx',
} as const;
export type BotOrderAction = keyof typeof ACTION_CODES;
const CODE_TO_ACTION = Object.fromEntries(Object.entries(ACTION_CODES).map(([a, c]) => [c, a])) as Record<string, BotOrderAction>;

export const STATUS_LABELS: Record<string, string> = {
  awaiting_quote: '⏳ Yetkazish narxi kutilmoqda',
  awaiting_payment: '💳 To‘lov kutilmoqda',
  receipt_submitted: '🧾 Chek yuborildi — tekshiring',
  confirmed: '✅ Tasdiqlandi',
  preparing: '📦 Tayyorlanmoqda',
  shipped: '🚚 Yo‘lda',
  ready_pickup: '🏬 Olib ketishga tayyor',
  delivered: '🎉 Yetkazildi',
  cancelled: '❌ Bekor qilindi',
  expired: '⌛ Muddati o‘tdi',
};

const DELIVERY_LABELS: Record<string, string> = { pickup: 'Olib ketish', yandex: 'Yandex kuryer', emu: 'EMU pochta', bts: 'BTS' };
const PAYMENT_LABELS: Record<string, string> = { cash: 'Naqd (qabulda)', card: 'Karta (chek bilan)' };

export function callbackData(action: BotOrderAction, orderId: string) {
  return `o:${ACTION_CODES[action]}:${orderId}`;
}

export function parseCallbackData(data: string | undefined): { action: BotOrderAction; orderId: string } | null {
  const m = /^o:([a-z]{2}):(.{1,58})$/.exec(data ?? '');
  if (!m?.[1] || !m[2]) return null;
  const action = CODE_TO_ACTION[m[1]];
  return action ? { action, orderId: m[2] } : null;
}

const usd = (minor: number) => `$${(minor / 100).toLocaleString('en-US', { minimumFractionDigits: minor % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
const uzs = (value: number) => `${new Intl.NumberFormat('ru-RU').format(value).replace(/ /g, ' ')} so‘m`;

export const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The buyer's name as a link that opens their Telegram profile. */
function buyerLink(order: Order, buyer?: OrderBuyer | null) {
  const username = buyer?.username;
  const name = [buyer?.firstName, buyer?.lastName].filter(Boolean).join(' ') || order.recipientName;
  const href = username ? `https://t.me/${encodeURIComponent(username)}` : `tg://user?id=${encodeURIComponent(order.userId)}`;
  return `<a href="${href}">${escapeHtml(name)}</a>${username ? ` (@${escapeHtml(username)})` : ''}`;
}

/** Telegram HTML; send it with parse_mode: 'HTML'. */
export function formatAdminOrderMessage(order: Order, footer?: string, buyer?: OrderBuyer | null, maxItems = 10) {
  const address = [order.deliveryRegion, order.deliveryDistrict, order.deliveryBranch, order.deliveryAddress].filter(Boolean).join(', ');
  const isGlobal = order.items.some((item) => item.market === 'global');
  const lines = [
    `${isGlobal ? '🌍 Xorijdan yangi buyurtma' : '🛍 Yangi buyurtma'} #${order.publicOrderCode}`,
    `Holat: ${order.fulfillmentStatus === 'confirmed' && order.paymentMethod === 'cash' && order.reservationStatus === 'active'
      ? '🆕 Yangi — tasdiqlang'
      : STATUS_LABELS[order.fulfillmentStatus] ?? order.fulfillmentStatus}`,
    '',
    ...order.items.slice(0, maxItems).map((item) => `• ${item.quantity} × ${escapeHtml(item.title.uz)} — ${escapeHtml(item.variantLabel.uz)} (${usd(item.lineTotalMinor)})`),
    ...(order.items.length > maxItems ? [`… yana ${order.items.length - maxItems} ta mahsulot`] : []),
    '',
    `💰 Jami: ${usd(order.totalMinor)} ≈ ${uzs(order.totalUzs)}${order.deliveryFeePending ? ' + yetkazish' : ''}`,
    `👤 Buyurtmachi: ${buyerLink(order, buyer)}`,
    `📝 Qabul qiluvchi: ${escapeHtml(order.recipientName)}`,
    `📞 ${escapeHtml(order.phone)}`,
    `🚚 ${DELIVERY_LABELS[order.deliveryType] ?? order.deliveryType}${address ? `: ${escapeHtml(address)}` : ''}`,
    `💳 ${PAYMENT_LABELS[order.paymentMethod] ?? order.paymentMethod}`,
  ];
  if (order.trackingCode) lines.push(`🔎 Trek: ${escapeHtml(order.trackingCode)}`);
  if (footer) lines.push('', escapeHtml(footer));
  return lines.join('\n');
}

/** Buttons for the actions that are valid in the order's current state (mirrors the admin panel). */
export function adminOrderKeyboard(order: Order, adminUrl?: string): InlineKeyboard {
  const s = order.fulfillmentStatus;
  const btn = (text: string, action: BotOrderAction): InlineButton => ({ text, callback_data: callbackData(action, order.id) });
  const rows: InlineKeyboard = [];

  if (s === 'receipt_submitted') {
    rows.push([btn('✅ To‘lovni tasdiqlash', 'approve_payment'), btn('↩️ Chekni rad etish', 'reject_payment')]);
  } else if (s === 'awaiting_payment') {
    rows.push([btn('✅ To‘lov qabul qilindi', 'approve_payment')]);
  } else if (s === 'confirmed') {
    if (order.paymentMethod === 'cash' && order.reservationStatus === 'active') {
      rows.push([btn('✅ Buyurtmani tasdiqlash', 'confirm_order')]);
    }
    rows.push([
      btn('📦 Tayyorlanmoqda', 'mark_preparing'),
      order.deliveryType === 'pickup' ? btn('🏬 Tayyor', 'mark_ready_pickup') : btn('🚚 Yo‘lga chiqdi', 'mark_shipped'),
    ]);
    if (order.paymentMethod === 'cash') rows.push([btn('🎉 Yetkazildi', 'mark_delivered')]);
  } else if (s === 'preparing') {
    rows.push([order.deliveryType === 'pickup' ? btn('🏬 Tayyor', 'mark_ready_pickup') : btn('🚚 Yo‘lga chiqdi', 'mark_shipped')]);
  } else if (s === 'shipped' || s === 'ready_pickup') {
    rows.push([btn('🎉 Yetkazildi', 'mark_delivered')]);
  }
  if (!['delivered', 'cancelled', 'expired'].includes(s)) rows.push([btn('❌ Bekor qilish', 'cancel_order')]);
  if (adminUrl) rows.push([{ text: s === 'awaiting_quote' ? '💲 Narx belgilash (panel)' : '🛠 Admin panelda ochish', web_app: { url: adminUrl } }]);
  return rows;
}

export const ACTION_DONE_TEXT: Record<BotOrderAction, string> = {
  approve_payment: 'To‘lov tasdiqlandi',
  reject_payment: 'Chek rad etildi',
  confirm_order: 'Buyurtma tasdiqlandi',
  mark_preparing: 'Tayyorlanmoqda',
  mark_shipped: 'Yo‘lga chiqdi',
  mark_ready_pickup: 'Olib ketishga tayyor',
  mark_delivered: 'Yetkazildi',
  cancel_order: 'Bekor qilindi',
};

export const ACTION_ERROR_TEXT: Record<string, string> = {
  INVALID_STATE_TRANSITION: 'Bu amal buyurtmaning hozirgi holatida mumkin emas',
  CARD_ORDER_REQUIRES_PAYMENT_APPROVAL: 'Avval to‘lovni tasdiqlang',
  RESERVATION_NOT_ACTIVE: 'Zaxira muddati tugagan',
  ORDER_NOT_FOUND: 'Buyurtma topilmadi',
};
