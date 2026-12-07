# Chim Food — Commande Shawarma Mobile-First & Paiement YengaPay

Application web de commande en ligne **100 % prépayée** pour **Chim Food**, avec tunnel rapide sans création de compte, paiement Mobile Money via **YengaPay**, notifications serveur **Meta WhatsApp Cloud API**, reversements automatisés à **T + 30 minutes**, et console gérant `/caisse` sécurisée par **OTP WhatsApp**.

## Stack technique

- **Frontend / Backend :** Next.js 16 App Router, TypeScript, Tailwind CSS v4
- **Design System & UI :** shadcn/ui (Base UI), Motion (`motion/react`), Magic UI (`shimmer-button`, `border-beam`, `number-ticker`), Cult UI (`rolling-number`, `text-animate`), Aceternity UI (`spotlight`, `moving-border`), Origin UI / Coss UI (`number-field`, `otp-field`)
- **Base de données :** Supabase (PostgreSQL)
- **Paiement :** YengaPay (`payment-intent`, Webhook HMAC-SHA256, `payout`)
- **Notifications & Auth Caisse :** Meta WhatsApp Cloud API
- **Média Hero :** Vidéo Veo 3.1 Lite & visuels générés via Google Flow

---

## 1. Initialiser la base Supabase

Collez et exécutez le fichier [`supabase/schema.sql`](./supabase/schema.sql) une seule fois dans le **SQL Editor** de votre projet Supabase.

Ce script crée :
- `restaurants`, `menu_items`, `orders`, `payouts`, `otp_sessions`
- Les fonctions SQL atomiques `next_chim_order_number()` et `claim_due_orders()` (verrou anti-double paiement)
- Les données initiales de **Chim Food** (`Normal 1 000 F`, `Moyen 1 500 F`, `Spécial 2 000 F`)

---

## 2. Configurer les variables d'environnement

Copiez `.env.example` vers `.env.local` (ou configurez dans **Vercel → Settings → Environment Variables**) :

| Variable | Rôle |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | URL de votre projet Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Clé publishable (`sb_publishable_...`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Clé secrète serveur (`sb_secret_...`) |
| `YENGAPAY_ORGANIZATION_ID` | ID organisation YengaPay |
| `YENGAPAY_PROJECT_ID` | ID projet Marchand (Payin) |
| `YENGAPAY_PAYOUT_PROJECT_ID` | ID projet Payout (reversements) |
| `YENGAPAY_API_KEY` | Clé API Payin |
| `YENGAPAY_PAYOUT_API_KEY` | Clé API Payout (si distincte) |
| `YENGAPAY_WEBHOOK_SECRET` | Secret HMAC-SHA256 (`x-webhook-hash`) |
| `EVOLUTION_API_URL` | URL de votre serveur Evolution API (`http://<vps>:8080`) |
| `EVOLUTION_API_KEY` | Clé API Evolution API |
| `EVOLUTION_SYSTEM_INSTANCE` | Nom d'instance Evolution connectée (`System`) |
| `WHATSAPP_ACCESS_TOKEN` | Token Meta WhatsApp Cloud API *(optionnel si Evolution actif)* |
| `WHATSAPP_PHONE_NUMBER_ID` | Phone Number ID WhatsApp Business |
| `WHATSAPP_ORDER_TEMPLATE_NAME` | Template utilitaire (`chim_nouvelle_commande`) |
| `WHATSAPP_OTP_TEMPLATE_NAME` | Template auth (`chim_code_otp`) |
| `CAISSE_SESSION_SECRET` | Secret de signature cookie `/caisse` |
| `CRON_SECRET` | Secret d'autorisation pour `/api/cron/payouts` |
| `CHIM_DEMO_MODE` | `true` pour tester sans clés YengaPay/Meta, `false` en production réelle |

---

## 3. Webhooks & Reversement T + 30 min

- **URL Webhook YengaPay :** `https://<votre-domaine>/api/webhooks/yengapay` (écoute `payment.success`, `payout.success`, `payout.failed` avec vérification HMAC-SHA256).
- **URL de redirection après paiement :** `https://<votre-domaine>/commande/{reference}` (ou configurée dans le projet YengaPay).
- **Cron T + 30 min :** Appelez `GET` ou `POST https://<votre-domaine>/api/cron/payouts` toutes les 1 à 2 minutes (ex. via cron-job.org ou Vercel Pro Cron) avec le header `Authorization: Bearer <CRON_SECRET>`.
