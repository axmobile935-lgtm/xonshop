import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import { api } from '../lib/api';

/** Channels every new user must join before the app opens. */
export function AdminChannels() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['admin-channels'], queryFn: api.adminChannels });
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin-channels'] });
  const add = useMutation({ mutationFn: api.adminAddChannel, onSuccess: refresh });
  const remove = useMutation({ mutationFn: api.adminRemoveChannel, onSuccess: refresh });
  const error = add.error ?? remove.error ?? list.error;

  return (
    <section className="surface grid gap-3 rounded-2xl p-4">
      <h2 className="flex items-center gap-2 font-bold"><Send className="size-4 text-accent-bright" /> Majburiy kanallar</h2>
      <p className="text-sm text-muted">Foydalanuvchi shu kanallarning hammasiga obuna bo‘lmaguncha do‘kon ochilmaydi. Adminlar tekshirilmaydi. Avval botni kanalga admin qiling, keyin kanalni qo‘shing.</p>
      <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(event) => {
        event.preventDefault();
        const form = event.currentTarget;
        add.mutate(String(new FormData(form).get('channel') ?? '').trim(), { onSuccess: () => form.reset() });
      }}>
        <input name="channel" required aria-label="Kanal" placeholder="@kanal, t.me/kanal yoki -100… ID" autoCapitalize="none" autoCorrect="off" className="field min-w-0 flex-1" />
        <button type="submit" disabled={add.isPending} className="primary-button min-h-11 rounded-xl px-4 text-sm font-bold disabled:opacity-60">{add.isPending ? 'Tekshirilmoqda…' : 'Qo‘shish'}</button>
      </form>
      {error && <p role="alert" className="text-sm text-[var(--danger)]">{error.message}</p>}
      {list.data?.channels.map((channel) => (
        <div key={channel.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-3 text-sm">
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{channel.title}</p>
            <p className="truncate text-xs text-muted">{channel.url}</p>
            {!channel.botIsAdmin && <p className="text-xs font-semibold text-[var(--warning)]">Bot bu kanalda admin emas — obuna tekshirilmayapti</p>}
          </div>
          <button type="button" disabled={remove.isPending} className="min-h-11 rounded-xl bg-red-500/10 px-3 text-[13px] font-semibold text-[var(--danger)]"
            onClick={() => { if (window.confirm(`${channel.title} ro‘yxatdan olinsinmi?`)) remove.mutate(channel.id); }}>O‘chirish</button>
        </div>
      ))}
      {list.data && !list.data.channels.length && <p className="text-sm text-muted">Hozircha kanal yo‘q — obuna so‘ralmaydi.</p>}
    </section>
  );
}
