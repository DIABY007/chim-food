# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Next.js App Router (TypeScript + Tailwind CSS v4) + shadcn/ui + Motion (Framer Motion), Supabase (PostgreSQL), YengaPay API, Meta WhatsApp Cloud API, deployed via Vercel CLI.

## Users

- **Primary customer (mobile-first):** Hungry local fast-food buyer in Burkina Faso (often arriving from a WhatsApp status, TikTok link, or counter QR code on a 3G/4G Android or iOS phone) who wants to order shawarma in under 30 seconds without creating an account and pick it up on site without waiting in line.
- **Merchant / Cashier (`/caisse`):** Fast-food owner or counter cashier at Chim Food who monitors WhatsApp for confirmed paid orders and uses `/caisse` to toggle store open/closed status, mark menu sizes out of stock, and review daily revenue and automated 30-minute payouts.

## Product Purpose

Eliminate ghost orders ("commandes fantômes"), phone-order friction, and counter congestion for Chim Food by offering an ultra-fast, 100% prepaid mobile shawarma ordering experience backed by verified YengaPay Mobile Money payments, immediate server-side WhatsApp order alerts, and automated T+30 min merchant payouts.

## Positioning

Unlike generic showcase websites or cash-on-pickup forms that still suffer from no-shows and manual payment chasing, every order on Chim Food is verified online via YengaPay before reaching the restaurant's WhatsApp and automatically scheduled for payout 30 minutes later—requiring zero customer account creation.

## Operating Context

- Customers frequently open the link inside WhatsApp or TikTok in-app browsers on mobile phones and pay via local Mobile Money operators supported by YengaPay in Burkina Faso (Orange Money, Moov Money, Sank Money, Coris Money, Telecel Money).
- On-site pickup only for V1 (no home delivery tracking); the customer presents their short order number (e.g. `#104`) at the stand.
- The restaurant receives paid order tickets directly via server-triggered WhatsApp message (Meta Cloud API) and manages daily store state (`OUVERT / FERMÉ`, item availability, payout status) via `/caisse`.

## Capabilities and Constraints

- **100% prepaid online checkout** via YengaPay indirect `payment-intent` flow (no pay-on-pickup option).
- **Menu V1:** 3 core shawarma sizes — Normal (`1 000 FCFA`), Moyen (`1 500 FCFA`), Spécial (`2 000 FCFA`), with optional preparation note / protein precision and real-time availability toggles.
- **Automated payout scheduling:** Paid orders schedule an automated merchant payout 30 minutes after payment confirmation, processed via idempotent background/cron execution.
- **Merchant authentication on `/caisse`:** Phone number + WhatsApp OTP with long-lived session cookie; no multi-step kitchen workflow buttons (`En préparation` / `Prêt`).
- **Pending external credentials (V1 rollout):** YengaPay API credentials (`organization_id`, `project_id`, API key, webhook secret) and Meta WhatsApp Cloud API credentials are wired via environment variables with a controllable demo/preview mode until live credentials are supplied; Supabase schema SQL is generated ready for execution in Supabase SQL Editor because only REST API keys (`SA`/`PA`) were provided.

## Brand Commitments

- **Brand name:** Chim Food
- **Color constraint (user-pinned):** Red and yellow palette.
- **Hero media:** Creative Veo video generated via Google Flow depicting a shawarma assembling dynamically.
- **Component & motion stack (user-requested):** shadcn/ui MCP, Cult UI, Aceternity UI, Origin UI, Magic UI, Framer Motion (`motion`).

## Evidence on Hand

- YengaPay API specification and fee schedule (`Yenga Pay Doc/doc.md`, `Yenga Pay Doc/frais.md`): Payin 2.5%, Payout 1.5%, Cashout free* (subject to partner fees), HMAC-SHA256 `x-webhook-hash`, `x-yengapay-event`.
- Live Supabase project URL and REST API keys (`SA`/`PA`).
- Authenticated Google Flow (`gflow`), GitHub (`DIABY007`), and Vercel CLI sessions.
- **Absences not to fabricate:** No invented customer testimonials, order counts, street addresses, phone numbers, or business claims outside confirmed demo placeholders clearly labeled as configurable in DB/env.

## Product Principles

1. **Speed over ceremony:** First screen shows the brand, live open status, appetizing proof, prices, and ordering control immediately—zero login wall, zero scroll maze.
2. **Prepaid certainty:** Never notify the kitchen or mark an order confirmed until server-side payment verification succeeds.
3. **Resilience in imperfect mobile environments:** Preserve cart/form state across redirects and in-app browsers; keep touch targets >= 44px and assets lean for mobile networks.
4. **Zero gadgetry for the merchant:** `/caisse` exposes only store open/closed, item stock toggles, and transparent payout accounting.
