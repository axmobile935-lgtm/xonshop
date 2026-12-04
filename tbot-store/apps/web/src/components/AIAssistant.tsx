import React, { useState, useRef, useEffect } from 'react';
import { Send, Bot, X } from 'lucide-react';
import { formatUsd } from '@tbot/shared';
import type { ProductWithVariants } from '@tbot/shared';
import { Modal } from './Modal';
import { ProductCard } from './ProductCard';
import { useStore } from '../context/StoreContext';
import { api } from '../lib/api';

interface Message {
  id: string;
  role: 'assistant' | 'user';
  text: string;
  items?: ProductWithVariants[];
}

export function AIAssistant() {
  const { lang, t, assistantOpen, setAssistantOpen, department, selectedModelId } = useStore();
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<Message[]>([
    { id: 'welcome', role: 'assistant', text: t.assistant.welcome },
  ]);
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (assistantOpen) {
      setTimeout(() => inputRef.current?.focus(), 150);
    }
  }, [assistantOpen]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const send = async () => {
    const q = input.trim();
    if (!q || loading) return;
    setInput('');
    const userMsg: Message = { id: `u-${Date.now()}`, role: 'user', text: q };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);
    try {
      const res = await api.assistantSearch({ query: q, department: department, modelId: selectedModelId, lang });
      const assistMsg: Message = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: res.explanation,
        items: res.items,
      };
      setMessages((prev) => [...prev, assistMsg]);
    } catch {
      setMessages((prev) => [...prev, {
        id: `err-${Date.now()}`,
        role: 'assistant',
        text: lang === 'ru' ? 'Произошла ошибка. Попробуйте снова.' : `Xatolik yuz berdi. Qaytadan urinib ko'ring.`,
      }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={assistantOpen}
      onClose={() => setAssistantOpen(false)}
      maxWidthClass="max-w-[520px]"
      title={t.assistant.title}
      headerRight={
        <span className="text-[11px] bg-accent/20 text-accent-bright px-2 py-0.5 rounded-full border border-accent/30 font-medium">
          {t.assistant.badge}
        </span>
      }
    >
      {/* Messages */}
      <div className="flex flex-col gap-4 pb-2">
        {messages.map((msg) => (
          <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[88%] ${msg.role === 'user' ? '' : 'w-full'}`}>
              {msg.role === 'assistant' && (
                <div className="flex items-start gap-2 mb-1.5">
                  <div className="w-7 h-7 rounded-full bg-accent/20 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <Bot className="w-4 h-4 text-accent-bright" />
                  </div>
                  <p className="text-[13.5px] text-text leading-relaxed bg-input rounded-2xl rounded-tl-none px-3.5 py-2.5">{msg.text}</p>
                </div>
              )}
              {msg.role === 'user' && (
                <p className="text-[13.5px] bg-accent text-white rounded-2xl rounded-tr-none px-3.5 py-2.5">{msg.text}</p>
              )}
              {msg.items && msg.items.length > 0 && (
                <div className="flex flex-col gap-2 mt-2 ml-9">
                  {msg.items.map((p) => (
                    <ProductCard key={p.id} product={p} />
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-full bg-accent/20 flex items-center justify-center">
              <Bot className="w-4 h-4 text-accent-bright" />
            </div>
            <div className="flex gap-1 px-3.5 py-3 bg-input rounded-2xl rounded-tl-none">
              {[0, 1, 2].map((i) => (
                <span key={i} className="w-2 h-2 rounded-full bg-accent-bright/60 animate-bounce" style={{ animationDelay: `${i * 0.15}s` }} />
              ))}
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="sticky bottom-0 pt-3 border-t border-border/60 bg-card -mx-5 px-5 pb-1">
        <div className="flex gap-2 items-end">
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
            placeholder={t.assistant.placeholder}
            disabled={loading}
            className="flex-1 bg-input border border-border rounded-2xl px-4 py-3 text-[14px] text-text placeholder:text-muted focus:outline-none focus:border-accent/60 disabled:opacity-50 min-h-[48px]"
          />
          <button
            type="button"
            onClick={send}
            disabled={loading || !input.trim()}
            aria-label={t.assistant.send}
            className="w-12 h-12 rounded-2xl bg-accent text-white flex items-center justify-center hover:opacity-90 disabled:opacity-40 transition-opacity flex-shrink-0"
          >
            <Send className="w-5 h-5" />
          </button>
        </div>
      </div>
    </Modal>
  );
}
