import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Phone, Send } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { api } from '../lib/api';
import { getTelegramWebApp, openExternalUrl, requestPhoneContact } from '../lib/telegram';

/** Holds new users at the door until they share a phone number and join the required channels. */
export function AccessGate({ children }: { children: React.ReactNode }) {
  const { lang, user, settings, authError, loginWithTelegramOrMock } = useStore();
  const qc = useQueryClient();
  const inTelegram = Boolean(getTelegramWebApp()?.initData);
  const [waitingPhone, setWaitingPhone] = useState(false);
  const [note, setNote] = useState('');
  const ru = lang === 'ru';

  const access = useQuery({
    queryKey: ['access', user?.telegramId],
    queryFn: api.getAccess,
    enabled: inTelegram && Boolean(user),
    staleTime: Infinity,
    // A shared contact also reaches us through the bot chat, a moment later.
    refetchInterval: (query) => (waitingPhone && query.state.data?.phoneRequired ? 2000 : false),
  });
  const { data, refetch } = access;
  const blocked = Boolean(data && !data.ok);

  // Re-check as soon as the user comes back from a channel.
  useEffect(() => {
    if (!blocked) return;
    const recheck = () => { if (document.visibilityState === 'visible') void refetch(); };
    document.addEventListener('visibilitychange', recheck);
    window.addEventListener('focus', recheck);
    return () => {
      document.removeEventListener('visibilitychange', recheck);
      window.removeEventListener('focus', recheck);
    };
  }, [blocked, refetch]);

  if (!inTelegram || data?.ok) return <>{children}</>;

  const sharePhone = async () => {
    setNote('');
    const result = await requestPhoneContact();
    if (result.status === 'unsupported') {
      setNote(ru ? 'Обновите Telegram или отправьте боту /start и поделитесь номером там.' : 'Telegramni yangilang yoki botga /start yuborib, raqamni o‘sha yerda ulashing.');
      return;
    }
    if (result.status === 'declined') {
      setNote(ru ? 'Без номера телефона магазин не откроется.' : 'Telefon raqamsiz do‘kon ochilmaydi.');
      return;
    }
    setWaitingPhone(true);
    if (result.contact) await api.sharePhone(result.contact).catch(() => null);
    await qc.invalidateQueries({ queryKey: ['access'] });
  };

  const checkChannels = async () => {
    setNote('');
    const { data: fresh } = await refetch();
    if (fresh && !fresh.ok) setNote(ru ? 'Вы подписались ещё не на все каналы.' : 'Hali hamma kanalga obuna bo‘lmadingiz.');
  };

  const shell = (content: React.ReactNode) => (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg)] px-5 py-10 text-text">
      <div className="surface w-full max-w-sm rounded-3xl p-6 text-center">
        <p className="mb-5 text-[18px] font-extrabold tracking-tight text-accent-bright">{settings?.logoText || 'XonShop'}</p>
        {content}
        {note && <p role="alert" className="mt-3 text-[13px] text-[var(--danger)]">{note}</p>}
      </div>
    </div>
  );

  if (authError || access.isError) {
    return shell(<>
      <p className="text-[15px] font-semibold">{ru ? 'Не удалось подключиться' : 'Ulanib bo‘lmadi'}</p>
      <button type="button" className="primary-button mt-4 min-h-12 w-full rounded-2xl text-[15px] font-bold"
        onClick={() => { if (!user) loginWithTelegramOrMock().catch(() => null); else void refetch(); }}>
        {ru ? 'Повторить' : 'Qayta urinish'}
      </button>
    </>);
  }

  if (!data) return shell(<div aria-label="Yuklanmoqda" className="mx-auto size-8 animate-spin rounded-full border-[3px] border-border border-t-[var(--accent)]" />);

  if (data.phoneRequired) {
    return shell(<>
      <span className="mx-auto grid size-16 place-items-center rounded-full bg-accent-soft text-accent-bright"><Phone className="size-7" /></span>
      <h1 className="mt-4 text-[20px] font-extrabold">{ru ? 'Укажите номер телефона' : 'Telefon raqamingizni ulashing'}</h1>
      <p className="mt-2 text-[14px] text-muted">{ru ? 'Номер нужен, чтобы связаться с вами по заказу.' : 'Raqam buyurtmangiz bo‘yicha bog‘lanish uchun kerak.'}</p>
      <button type="button" onClick={() => void sharePhone()} className="primary-button mt-5 min-h-12 w-full rounded-2xl text-[15px] font-bold">
        {waitingPhone ? (ru ? 'Проверяем… отправить ещё раз' : 'Tekshirilmoqda… qayta yuborish') : (ru ? 'Отправить номер' : 'Raqamni ulashish')}
      </button>
    </>);
  }

  return shell(<>
    <span className="mx-auto grid size-16 place-items-center rounded-full bg-accent-soft text-accent-bright"><Send className="size-7" /></span>
    <h1 className="mt-4 text-[20px] font-extrabold">{ru ? 'Подпишитесь на каналы' : 'Kanallarga obuna bo‘ling'}</h1>
    <p className="mt-2 text-[14px] text-muted">{ru ? 'Магазин откроется после подписки.' : 'Obuna bo‘lganingizdan keyin do‘kon ochiladi.'}</p>
    <div className="mt-5 grid gap-2">
      {data.channels.map((channel) => (
        <button key={channel.id} type="button" onClick={() => openExternalUrl(channel.url)}
          className="flex min-h-12 items-center justify-between gap-3 rounded-2xl border border-border bg-input px-4 text-left text-[14px] font-semibold">
          <span className="min-w-0 truncate">{channel.title}</span>
          {channel.subscribed
            ? <Check className="size-5 shrink-0 text-emerald-500" aria-label={ru ? 'Подписаны' : 'Obuna bo‘lingan'} />
            : <span className="shrink-0 text-[13px] text-accent-bright">{ru ? 'Подписаться' : 'Obuna bo‘lish'}</span>}
        </button>
      ))}
    </div>
    <button type="button" disabled={access.isFetching} onClick={() => void checkChannels()} className="primary-button mt-4 min-h-12 w-full rounded-2xl text-[15px] font-bold disabled:opacity-60">
      {access.isFetching ? (ru ? 'Проверяем…' : 'Tekshirilmoqda…') : (ru ? 'Проверить подписку' : 'Obunani tekshirish')}
    </button>
  </>);
}
