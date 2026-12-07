---
name: "Chim Food — Sizzle & Spit Cinema Stage"
seed: "seed:84f9c051822151ff"
stack: "Next.js 16 App Router + Tailwind CSS v4 + shadcn/ui (Base UI) + Motion"
updated: "2026-12-07"
---

# DESIGN.md — Chim Food

## 1. Visual Thesis & Identity
- **Direction:** **Sizzle & Spit Cinema Stage** (`seed:84f9c051822151ff`).
- **Character:** Street-grill heat and immediate counter trust for Burkina Faso mobile-first diners (WhatsApp status, TikTok, QR counter ordering). Instead of a bright catalog template or scrolling marketing site, `/` opens inside a dark charred-embers stage anchored by a live assembling-shawarma Veo video and an immediate 3-format prepaid deck (`Normal`, `Moyen`, `Spécial`).
- **Operational Extension:** `/commande/[ref]` extends the exact same palette into a scannable counter ticket (`#101`) with strict payment proof, and `/caisse` switches into high-clarity **Operate** mode for vendor rupture switches and paid order ledgers.

## 2. Color Tokens & Surface Hierarchy
All surface and semantic values live in [`src/app/globals.css`](src/app/globals.css):

| Token | Value | Role |
|---|---|---|
| `--background` | `#140807` | Charred slate embers canvas across all routes |
| `--card` | `#1f0c0a` | Primary tile, ticket, and console container surface |
| `--popover` | `#240e0c` | Elevated drawer/overlay surface |
| `--foreground` | `#fff7eb` | Warm garlic-cream ink (`>= 13:1` on canvas) |
| `--muted-foreground` | `#e5c6b0` | Warm sand secondary descriptions (`AA+`) |
| `--primary` / `--crimson` | `#d91e18` | Harissa crimson — brand mark, selected steppers, badges |
| `--crimson-foreground` | `#fff8ee` | High-contrast white-cream on harissa crimson |
| `--accent` / `--saffron` | `#ffc700` | Incandescent saffron — primary checkout/pay CTAs, FCFA prices, `#101` focal token |
| `--saffron-foreground` | `#140807` | Crisp dark ink on saffron CTA fills |
| `--success` | `#16a34a` | Reserved strictly for live `Ouvert`, `PAYÉ EN LIGNE`, active kiosk switches, and net vendor payout figures |
| `--destructive` | `#ef4444` | Rupture status & validation warnings |
| `--border` | `rgba(255, 224, 178, 0.14)` | Subtle warm amber 1px structural rules |
| `--input` | `rgba(255, 224, 178, 0.18)` | Crisp input borders inside dark forms |
| `--ring` | `#ffc700` | Focus indicator ring |

**Palette Discipline Rules:**
- Saffron `#ffc700` buttons remain flat and sharp (no bevel blur, whitewash shimmer, or heavy drop halos).
- Emerald/green accents never flood confirmation containers; confirmation tickets stay on `#140807`/`#1f0c0a` with compact emerald status badges.
- Positive stepper actions (`+`) use harissa crimson `#d91e18`; selected tile rings use `border-saffron`.

## 3. Typography Scale & Numerals
Configured in [`src/app/layout.tsx`](src/app/layout.tsx) and [`src/app/globals.css`](src/app/globals.css):
- **Display Font (`--font-display`):** `Barlow Condensed` (`700`, `800`), uppercase, `.font-display` with `letter-spacing: -0.015em`. Used for hero headline (`CHAUD DE LA BROCHE.`), section headers, button labels, FCFA pricing (`tabular-nums`), and counter ticket number (`#101`).
- **UI Sans Font (`--font-geist-sans`):** `Geist`, crisp legibility for dish descriptions, checkout inputs, WhatsApp/pickup schedules, and console copy.
- **Technical Monospace (`--font-geist-mono`):** `Geist Mono`, restricted strictly to system/order references (`CHIM-...`) and technical OTP tokens — never used as decorative typography.

## 4. Layout, Geometry & Signatures
- **Radius System:** `--radius: 0.875rem`; menu tiles, ticket cards, and stage frame use `rounded-2xl` (`1.4rem` scale) with crisp 1px `--border` separation.
- **Cinema Stage (`/`):**
  - Hero Section: Full-viewport split hero where the right side (`lg:w-[58%]`) showcases the edge-to-edge Veo assembling-shawarma video (playing automatically via `IntersectionObserver`, gliding/scaling away upward on scroll via `useScroll`/`useTransform`), paired on mobile with a full-bleed top cinema stage (`h-[46dvh]`).
  - Header Controls: Animated emerald `@cult/halo-badge` (`Ouvert • En service`) alongside identical circular icon-only `MapPin` and `Phone` buttons.
  - Scrollable Menu Section (`#menu`): Separated by the `chimThermalArc` horizon glow; renders a 3-column desktop (`lg:grid-cols-3`) / clean stacked mobile deck (`Normal`, `Moyen`, `Spécial`) with unrestricted native vertical scroll (`scroll-mt-18`), slide-up mobile CTA (`totalCount > 0`), and quiet customer footer (no internal `/caisse` link exposed).
- **Thermal Arc Divider:** SVG quadratic path (`M0 11 Q200 1 400 11`) fading from transparent red through `#D91E18` and `#FFC700` center heat.
- **Flat Rule-Divided Console (`/caisse`):** Kiosk toggle, 3 rupture toggles, KPI ledger (`Commandes payées`, `Total encaissé brut`, `Net vendeur`), and kitchen notes use `Separator` divider strips inside clean top-level cards instead of nested card boxes.

## 5. Motion & Interaction Architecture
- **Motion Budget:** Zero infinite competing glow/shimmer/border loops around static cards. The Veo assembling-shawarma video holds the sole kinetic focal point on `/` (with accessible Pause/Play toggle and `prefers-reduced-motion` bypass).
- **Timing Curves:** `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)`, `--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)`.
- **Micro-Feedback:** `.pressable` (`scale(0.97)` active state), smooth `RollingNumber` quantity counters, Sonner toast notifications offset cleanly below fixed headers (`offset={68}`, `mobileOffset={64}`).

## 6. Mobile-Native & Accessibility Guards
- Native momentum vertical scrolling preserved across desktop and mobile (no `overscroll-behavior: none` lock).
- `100dvh` (`min-h-dvh`) full-viewport scaffolding, `scroll-mt-18` anchor clearance under sticky header.
- `font-size: 16px` forced on `<input>`, `<textarea>`, and `<select>` to prevent iOS Safari focus zoom.
- `touch-action: manipulation` and `-webkit-tap-highlight-color: transparent` on buttons and interactive triggers.
- Demo states and unconfigured stand contacts/maps (`Plan (Démo)`, `Itinéraire Chim Food (Démo)`) remain transparently gated with explanatory Sonner toasts rather than dead links.

## 7. Surface Inventory
- **Customer Storefront:** [`src/app/page.tsx`](src/app/page.tsx), [`src/app/[slug]/page.tsx`](src/app/%5Bslug%5D/page.tsx), [`src/components/chim-order-experience.tsx`](src/components/chim-order-experience.tsx)
- **Order Payment Simulator & Counter Ticket:** [`src/app/commande/[ref]/page.tsx`](src/app/commande/%5Bref%5D/page.tsx), [`src/components/order-ticket-client.tsx`](src/components/order-ticket-client.tsx)
- **Merchant WhatsApp OTP Caisse Console:** [`src/app/caisse/page.tsx`](src/app/caisse/page.tsx), [`src/app/[slug]/caisse/page.tsx`](src/app/%5Bslug%5D/caisse/page.tsx), [`src/components/caisse-client.tsx`](src/components/caisse-client.tsx)

## 8. Media & Verification Provenance
- Hero video: `public/videos/shawarma-hero.mp4` (`1280×720`, H.264, Veo 3.1 Lite via `google-flow` MCP) + `public/images/shawarma-hero-poster.jpg`
- Product photography: `public/images/shawarma-normal.jpg`, `public/images/shawarma-moyen.jpg`, `public/images/shawarma-special.jpg` (`nano2`, verified `4 rasters, 0 missing` via `impeccable embed-prompt --scan public/images`)
- Audited with ESLint, TypeScript `next build`, `impeccable detect --json` (0 findings), Playwright E2E console check (0 errors, 0 warnings), and Impeccable Finish Reviewer verdict (`disposition: ship`).
