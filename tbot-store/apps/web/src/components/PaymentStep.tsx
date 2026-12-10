import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { formatUsd, formatUzs, type Order, type PublicStoreSettings } from '@tbot/shared';
import { useStore } from '../context/StoreContext';
import { api } from '../lib/api';

/** Cards buyers can really transfer to: switched on, with a full number. */
export function activePaymentCards(settings?: PublicStoreSettings) {
  if (!settings?.paymentCardsEnabled) return [];
  return settings.paymentCards.filter((card) => {
    const digits = card.cardNumberMaskedOrConfigured.replace(/\s/g, '');
    return card.enabled && /^\d{16}$/.test(digits) && !/^0+$/.test(digits);
  });
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Some Telegram webviews block the clipboard API.
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

/** Phone photos are often HEIC/WebP or too large; the server takes JPG, PNG or PDF up to 5 MB. */
async function prepareReceipt(file: File): Promise<File> {
  const ready = ['image/jpeg', 'image/png', 'application/pdf'].includes(file.type);
  if (ready && file.size <= 3 * 1024 * 1024) return file;
  if (file.type === 'application/pdf') return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
  return blob ? new File([blob], 'chek.jpg', { type: 'image/jpeg' }) : file;
}

function CopyRow({ value, copyValue, className }: { value: string; copyValue: string; className: string }) {
  const { t } = useStore();
  const [copied, setCopied] = useState(false);
  return (
    <button type="button" className="flex min-h-11 w-full items-center justify-between gap-3 text-left"
      onClick={async () => {
        if (!(await copyText(copyValue))) return;
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      }}>
      <span className={className}>{value}</span>
      <span className="flex shrink-0 items-center gap-1 rounded-xl bg-accent-soft px-2.5 py-2 text-[12px] font-bold text-accent-bright" aria-live="polite">
        {copied ? <Check className="size-4" /> : <Copy className="size-4" />}{copied ? t.payment.copied : t.payment.copy}
      </span>
    </button>
  );
}

export function PaymentStep({ order, lang, onSubmitted }: { order: Order; lang: 'uz' | 'ru'; onSubmitted?: () => void }) {
  const { t, settings } = useStore();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const cards = activePaymentCards(settings);
  const ru = lang === 'ru';

  const handleUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      await api.uploadReceipt(order.id, await prepareReceipt(file));
      onSubmitted?.();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : ru ? 'Ошибка загрузки чека' : 'Chekni yuklashda xatolik');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="surface rounded-2xl p-4">
        <p className="mb-1 text-[12px] font-semibold text-muted">{ru ? '1. Сумма к оплате' : '1. To‘lanadigan summa'}</p>
        <CopyRow value={formatUzs(order.totalUzs)} copyValue={String(order.totalUzs)} className="text-[26px] font-extrabold text-accent-bright" />
        <p className="mt-1 text-[12px] text-muted">#{order.publicOrderCode} · {formatUsd(order.totalMinor)} · {t.payment.rateLabel} {order.exchangeRateUzs.toLocaleString('ru-RU')}</p>
      </div>

      <p className="-mb-2 text-[12px] font-semibold text-muted">{ru ? '2. Переведите на карту' : '2. Kartaga o‘tkazing'}</p>
      {cards.map((card) => (
        <div key={card.id} className="hero-gradient rounded-3xl p-5 text-white shadow-card">
          <div className="mb-4 flex justify-between text-[12px] font-semibold opacity-90"><span>{card.provider}</span><span>{card.network}</span></div>
          <CopyRow value={card.cardNumberMaskedOrConfigured.replace(/\s/g, '').replace(/(\d{4})(?=\d)/g, '$1 ')}
            copyValue={card.cardNumberMaskedOrConfigured.replace(/\s/g, '')} className="text-[18px] font-bold tabular-nums" />
          <p className="mt-2 text-[14px] font-semibold uppercase">{card.holderName}</p>
        </div>
      ))}
      {!cards.length && <p className="surface rounded-2xl p-4 text-[13px] text-muted">
        {ru ? 'Карта пока не указана. Свяжитесь с магазином: ' : 'Karta hali kiritilmagan. Do‘kon bilan bog‘laning: '}{settings?.contactPhone}
      </p>}

      <div className="surface flex flex-col items-center gap-2 rounded-2xl p-5 text-center">
        <p className="text-[12px] font-semibold text-muted">{ru ? '3. Отправьте чек' : '3. Chekni yuboring'}</p>
        <p className="text-[14px] font-semibold">{t.payment.uploadTitle}</p>
        <p className="text-[12px] text-muted">{t.payment.uploadSub}</p>
        <label className={`primary-button mt-2 flex min-h-12 w-full cursor-pointer items-center justify-center rounded-2xl text-[15px] font-bold ${uploading ? 'opacity-60' : ''}`}>
          <input type="file" accept="image/*,application/pdf" onChange={handleUpload} className="sr-only" disabled={uploading} />
          {uploading ? t.payment.uploading : t.payment.uploadBtn}
        </label>
        {error && <p role="alert" className="text-[13px] text-[var(--danger)]">{error}</p>}
      </div>
    </div>
  );
}
