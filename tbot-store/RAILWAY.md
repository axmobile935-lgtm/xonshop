# Railway'ga joylash

Railway repodagi `main` branchni root (`/`) papkadan, `Dockerfile` orqali o'zi yig'adi.

1. **Volume qo'shing** (shart): xizmat ustida o'ng tugma → *Attach Volume* → mount path `/data`. Buyurtmalar, mahsulotlar va rasmlar shu yerda saqlanadi. Volume bo'lmasa, har deployda hammasi o'chadi.
2. **Domen:** *Settings → Networking → Generate Domain*.
3. **Variables:**

| Nomi | Qiymati |
| --- | --- |
| `TELEGRAM_BOT_TOKEN` | BotFather bergan token |
| `TELEGRAM_ADMIN_IDS` | do'kon egasining Telegram ID raqami |
| `TELEGRAM_SET_WEBHOOK` | `true` — botni Railway'ga ulaydi |

`TELEGRAM_SET_WEBHOOK=true` botni hozir ishlab turgan joyidan (Cloudflare) Railway'ga o'tkazadi. Sinab ko'rayotganda qo'ymang. Cloudflare'dagi ma'lumotlar Railway'ga o'zi ko'chmaydi.

Ixtiyoriy: `TELEGRAM_ADMIN_USERNAMES`, `TELEGRAM_BOT_USERNAME`, `WEBAPP_URL` (o'z domeningiz bo'lsa), `SESSION_SECRET`, `ORDER_PASSPORT_SECRET`, `TELEGRAM_WEBHOOK_SECRET` (berilmasa o'zi yaratib, volume'da saqlaydi). `FIREBASE_*` berilsa, ma'lumotlar volume o'rniga Firestore'da saqlanadi.
