export const formatPrice = (n) =>
  new Intl.NumberFormat('ru-RU').format(Math.round(n)) + " so'm"

export const variantLabel = (v) =>
  [v.color, v.model, v.size].filter(Boolean).join(' · ') || 'Standart'

export const tg = () => window.Telegram?.WebApp
