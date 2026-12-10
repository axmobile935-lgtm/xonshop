import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CreditCard } from 'lucide-react';
import type { PublicStoreSettings } from '@tbot/shared';
import { api, type NewCard } from '../lib/api';

const DIGITS = /(?:\d[ -]?){15}\d/;

function networkOf(digits: string): NewCard['network'] {
  if (digits.startsWith('9860')) return 'HUMO';
  if (digits.startsWith('4')) return 'VISA';
  if (/^5[1-5]/.test(digits) && !digits.startsWith('5614')) return 'MASTERCARD';
  return 'UZCARD';
}

/** Reads cards pasted as "name / number / holder" lines, several at a time. */
export function parseCards(text: string): NewCard[] {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  const cards: NewCard[] = [];
  lines.forEach((line, index) => {
    const match = DIGITS.exec(line)?.[0];
    if (!match) return;
    const number = match.replace(/\D/g, '');
    const next = lines[index + 1];
    const before = lines[index - 1];
    // The line above is this card's label, unless it is the previous card's holder.
    const previousHolder = index >= 2 && DIGITS.test(lines[index - 2]!);
    cards.push({
      number,
      network: networkOf(number),
      holderName: next && !DIGITS.test(next) ? next : '',
      provider: before && !DIGITS.test(before) && !previousHolder ? before : networkOf(number),
    });
  });
  return cards;
}

/** Cards buyers transfer money to. Owners and admins can add and remove them. */
export function AdminCards({ settings }: { settings: PublicStoreSettings }) {
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const parsed = parseCards(text);
  // The settings response is browser-cached for a while, so update our copy directly.
  const onSuccess = ({ cards: saved }: { cards: PublicStoreSettings['paymentCards'] }) =>
    qc.setQueryData<PublicStoreSettings>(['public-settings'], (old) => old && { ...old, paymentCards: saved, paymentCardsEnabled: saved.some((card) => card.enabled) });
  const add = useMutation({ mutationFn: api.adminAddCards, onSuccess });
  const remove = useMutation({ mutationFn: api.adminRemoveCard, onSuccess });
  const cards = settings.paymentCards.filter((card) => card.holderName !== 'DEMO MERCHANT');
  const incomplete = parsed.some((card) => !card.holderName);
  const error = add.error ?? remove.error;

  return (
    <section className="surface grid gap-3 rounded-2xl p-4">
      <h2 className="flex items-center gap-2 font-bold"><CreditCard className="size-4 text-accent-bright" /> To‘lov kartalari</h2>
      {cards.map((card) => (
        <div key={card.id} className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-input p-3">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-muted">{card.provider}</p>
            <p className="font-bold tabular-nums">{card.cardNumberMaskedOrConfigured.replace(/\s/g, '').replace(/(\d{4})(?=\d)/g, '$1 ')}</p>
            <p className="truncate text-sm">{card.holderName}</p>
          </div>
          <button type="button" disabled={remove.isPending} className="min-h-11 shrink-0 rounded-xl bg-red-500/10 px-3 text-[13px] font-semibold text-[var(--danger)]"
            onClick={() => { if (window.confirm('Karta o‘chirilsinmi?')) remove.mutate(card.id); }}>O‘chirish</button>
        </div>
      ))}
      {!cards.length && <p className="text-sm text-muted">Karta yo‘q — karta orqali to‘lov o‘chiq.</p>}

      <label className="grid gap-1 text-sm font-semibold">Karta qo‘shish
        <textarea className="field min-h-28 font-normal" value={text} autoComplete="off" onChange={(event) => setText(event.target.value)}
          placeholder={'HUMO\n9860 0000 0000 0000\nISM FAMILIYA'} />
      </label>
      <p className="-mt-1 text-xs text-muted">Nomi, raqami va egasini alohida qatorlarda yozing. Bir nechta kartani birdaniga qo‘ysa bo‘ladi.</p>
      {parsed.map((card, index) => (
        <p key={index} className="text-sm">
          ✓ {card.provider} · <span className="tabular-nums">•••• {card.number.slice(-4)}</span> · {card.holderName || <span className="text-[var(--danger)]">egasi yozilmagan</span>}
        </p>
      ))}
      <button type="button" disabled={!parsed.length || incomplete || add.isPending} className="primary-button min-h-12 rounded-xl text-sm font-bold disabled:opacity-50"
        onClick={() => add.mutate(parsed, { onSuccess: () => setText('') })}>
        {add.isPending ? 'Saqlanmoqda…' : parsed.length > 1 ? `${parsed.length} ta kartani qo‘shish` : 'Kartani qo‘shish'}
      </button>
      {error && <p role="alert" className="text-sm text-[var(--danger)]">{error.message}</p>}
    </section>
  );
}
