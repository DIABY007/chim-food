"use client";

import * as React from "react";
import Link from "next/link";
import { useReducedMotion } from "motion/react";
import {
  MapPin,
  Phone,
  Flame,
  Clock,
  Lock,
  Pause,
  Play,
  ArrowRight,
  ShoppingBag,
  CheckCircle2,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { MenuItem, Restaurant } from "@/lib/types";
import { ChimMark, formatFcfa } from "@/components/chim-mark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Spotlight } from "@/components/ui/spotlight";
import { RollingNumber } from "@/components/ui/rolling-number";
import {
  NumberField,
  NumberFieldDecrement,
  NumberFieldGroup,
  NumberFieldIncrement,
  NumberFieldInput,
} from "@/components/ui/number-field";

const PICKUP_OPTIONS = [
  "Dans ~15 min",
  "Dans 30 min",
  "Dans 45 min",
] as const;

type PickupEta = (typeof PICKUP_OPTIONS)[number];

const CUSTOMER_STORAGE_KEY = "chim_food_customer_v1";
const PLACEHOLDER_PHONE = "+22670000000";

interface Props {
  restaurant: Restaurant;
  menuItems: MenuItem[];
  demoMode: boolean;
}

export function ChimOrderExperience({
  restaurant,
  menuItems,
  demoMode,
}: Props) {
  const shouldReduceMotion = useReducedMotion();
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = React.useState(true);
  const [drawerOpen, setDrawerOpen] = React.useState(false);

  const [quantities, setQuantities] = React.useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    for (const item of menuItems) {
      initial[item.id] = 0;
    }
    return initial;
  });

  const [customerName, setCustomerName] = React.useState("");
  const [customerPhone, setCustomerPhone] = React.useState("");
  const [pickupEta, setPickupEta] = React.useState<PickupEta>("Dans ~15 min");
  const [notes, setNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  React.useEffect(() => {
    queueMicrotask(() => {
      try {
        const saved = window.localStorage.getItem(CUSTOMER_STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as { name?: string; phone?: string };
          if (parsed.name) setCustomerName(parsed.name);
          if (parsed.phone) setCustomerPhone(parsed.phone);
        }
      } catch {
        // Ignore storage read failures
      }
    });
  }, []);

  React.useEffect(() => {
    if (shouldReduceMotion && videoRef.current) {
      videoRef.current.pause();
      queueMicrotask(() => setIsPlaying(false));
    }
  }, [shouldReduceMotion]);

  const toggleVideoPlayback = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => undefined);
      setIsPlaying(true);
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const setItemQty = (item: MenuItem, nextVal: number) => {
    if (!restaurant.is_open || !item.is_available) return;
    const clamped = Math.max(0, Math.min(20, Math.round(nextVal)));
    setQuantities((prev) => ({ ...prev, [item.id]: clamped }));
  };

  const selectedLines = React.useMemo(
    () =>
      menuItems
        .filter((item) => (quantities[item.id] ?? 0) > 0 && item.is_available)
        .map((item) => ({
          item,
          qty: quantities[item.id] ?? 0,
          lineTotal: item.price_fcfa * (quantities[item.id] ?? 0),
        })),
    [menuItems, quantities]
  );

  const totalCount = selectedLines.reduce((acc, l) => acc + l.qty, 0);
  const subtotalFcfa = selectedLines.reduce((acc, l) => acc + l.lineTotal, 0);
  const feeFcfa = totalCount > 0 ? restaurant.client_fee_fcfa : 0;
  const totalFcfa = subtotalFcfa + feeFcfa;
  const isPlaceholderContact = restaurant.phone === PLACEHOLDER_PHONE;

  const handleOpenCheckout = () => {
    if (!restaurant.is_open) {
      toast.error("Chim Food est actuellement fermé.");
      return;
    }
    if (totalCount === 0) {
      const firstAvailable = menuItems.find((m) => m.is_available);
      if (firstAvailable) {
        setQuantities((prev) => ({ ...prev, [firstAvailable.id]: 1 }));
        toast.info(`1× ${firstAvailable.name} ajouté à votre commande.`);
      }
      return;
    }
    setFormError(null);
    setDrawerOpen(true);
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (customerName.trim().length < 2) {
      setFormError("Entrez votre prénom ou nom pour le retrait au comptoir.");
      return;
    }
    const digits = customerPhone.replace(/\D/g, "");
    if (digits.length < 8) {
      setFormError("Entrez un numéro WhatsApp / téléphone valide (8 chiffres min.).");
      return;
    }

    try {
      window.localStorage.setItem(
        CUSTOMER_STORAGE_KEY,
        JSON.stringify({
          name: customerName.trim(),
          phone: customerPhone.trim(),
        })
      );
    } catch {
      // Ignore storage write errors
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurantSlug: restaurant.slug,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          pickupEta,
          notes: notes.trim() || undefined,
          items: selectedLines.map((l) => ({
            itemId: l.item.id,
            qty: l.qty,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error ?? "Impossible de lancer le paiement.");
        setSubmitting(false);
        return;
      }

      if (data.checkoutUrl) {
        window.location.href = data.checkoutUrl;
      }
    } catch {
      setFormError("Erreur réseau. Vérifiez votre connexion et réessayez.");
      setSubmitting(false);
    }
  };

  const ctaLabel =
    totalCount > 0 ? `COMMANDER (${totalCount})` : "CHOISIR UN FORMAT";

  return (
    <div className="relative min-h-dvh w-full overflow-x-clip bg-background text-foreground flex flex-col">
      {/* Single subtle crimson theater spotlight */}
      <Spotlight
        className="-top-32 left-0 md:-top-24 md:left-40 opacity-75"
        fill="#D91E18"
      />

      {/* Compact Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-border bg-background/88 backdrop-blur-xl pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <ChimMark />
            <div className="flex min-w-0 items-center gap-2">
              <span className="font-display text-xl font-extrabold uppercase tracking-tight text-foreground sm:text-2xl truncate">
                {restaurant.name}
              </span>
              {restaurant.is_open ? (
                <Badge className="gap-1.5 border border-emerald-400/40 bg-emerald-950/90 px-2 py-0.5 text-[11px] font-semibold text-emerald-200">
                  <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Ouvert
                </Badge>
              ) : (
                <Badge variant="destructive" className="px-2 py-0.5 text-[11px] font-semibold">
                  Fermé
                </Badge>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              className="h-10 gap-1.5 rounded-full border-border bg-card/85 px-3 text-xs font-semibold text-foreground hover:bg-secondary"
              render={
                <a
                  href={restaurant.maps_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Itinéraire Google Maps vers Chim Food"
                  onClick={(e) => {
                    if (isPlaceholderContact) {
                      e.preventDefault();
                      toast.info(
                        "Localisation de démonstration — renseignez le lien Google Maps exact du stand dans Supabase."
                      );
                    }
                  }}
                />
              }
            >
              <MapPin data-icon="inline-start" className="text-saffron" />
              <span className="hidden sm:inline">
                {isPlaceholderContact ? "Plan (Démo)" : "Itinéraire"}
              </span>
            </Button>

            {isPlaceholderContact ? (
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-10 rounded-full border-border bg-card/85 text-foreground hover:bg-secondary"
                aria-label="Numéro du stand (aperçu démo)"
                onClick={() =>
                  toast.info(
                    "Numéro de démonstration (+226 70 00 00 00) — configurez le vrai numéro du stand dans Supabase."
                  )
                }
              >
                <Phone className="text-saffron" />
              </Button>
            ) : (
              <Button
                variant="outline"
                size="icon"
                nativeButton={false}
                className="size-10 rounded-full border-border bg-card/85 text-foreground hover:bg-secondary"
                render={
                  <a
                    href={`tel:${restaurant.phone}`}
                    aria-label={`Appeler ${restaurant.name}`}
                  />
                }
              >
                <Phone className="text-saffron" />
              </Button>
            )}
          </div>
        </div>
      </header>

      {/* Main Theater + Order Deck */}
      <main className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col gap-2 px-4 pt-2 pb-4 sm:gap-3 sm:px-6 sm:pt-3 sm:pb-6 lg:my-auto lg:grid lg:grid-cols-12 lg:items-center lg:gap-10 lg:py-8">
        {/* Left: Veo Cinema Stage (the page's single focal motion) */}
        <section className="lg:col-span-7 flex flex-col gap-2 sm:gap-3">
          {!restaurant.is_open && (
            <Alert variant="destructive" className="border-destructive/50 bg-destructive/15">
              <Flame />
              <AlertTitle>Le grill est fermé pour le moment</AlertTitle>
              <AlertDescription>
                Les commandes en ligne reprendront dès la réouverture du comptoir.
              </AlertDescription>
            </Alert>
          )}

          <div className="relative overflow-hidden rounded-2xl border border-saffron/35 bg-card shadow-[0_24px_60px_-20px_rgba(217,30,24,0.45)]">
            <div className="relative aspect-[16/10] sm:aspect-video w-full overflow-hidden bg-black">
              <video
                ref={videoRef}
                src="/videos/shawarma-hero.mp4"
                poster="/images/shawarma-hero-poster.jpg"
                autoPlay={!shouldReduceMotion}
                muted
                loop
                playsInline
                preload="auto"
                className="h-full w-full object-cover"
              />

              {/* Subtle bottom cinema scrim protecting copy without hiding center shawarma */}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#140807] via-[#140807]/25 to-transparent" />

              {/* Top controls */}
              <div className="absolute inset-x-3 top-2.5 flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-saffron/45 bg-[#140807]/85 px-2.5 py-1 text-xs font-semibold text-saffron backdrop-blur-md">
                  <Flame className="size-3.5 text-crimson" />
                  <span>Prêt en ~15 min au comptoir</span>
                </div>

                <button
                  type="button"
                  onClick={toggleVideoPlayback}
                  aria-label={
                    isPlaying ? "Mettre la vidéo en pause" : "Lire la vidéo"
                  }
                  className="pressable grid size-9 place-items-center rounded-full border border-white/20 bg-[#140807]/75 text-foreground backdrop-blur-md hover:bg-[#140807]"
                >
                  {isPlaying ? (
                    <Pause className="size-4" />
                  ) : (
                    <Play className="size-4" />
                  )}
                </button>
              </div>

              {/* Bold condensed display headline anchored low */}
              <div className="absolute inset-x-3.5 bottom-2.5 sm:inset-x-6 sm:bottom-5">
                <h1 className="font-display text-[32px] font-extrabold uppercase leading-[0.95] tracking-tight text-foreground sm:text-6xl">
                  Chaud de la broche.
                </h1>
                <p className="mt-0.5 text-xs font-medium text-[#FCE5B8] sm:mt-1 sm:text-base">
                  Payez par Mobile Money, retirez sans attente au comptoir.
                </p>
              </div>
            </div>
          </div>

          {/* Crisp curved thermal-cut separator between cinema stage and order deck */}
          <div className="w-full overflow-hidden" aria-hidden="true">
            <svg
              viewBox="0 0 400 14"
              preserveAspectRatio="none"
              className="h-2.5 w-full sm:h-3"
              fill="none"
            >
              <path
                d="M0 11 Q200 1 400 11"
                stroke="url(#chimThermalArc)"
                strokeWidth="1.5"
              />
              <defs>
                <linearGradient id="chimThermalArc" x1="0" y1="0" x2="400" y2="0" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="rgba(217, 30, 24, 0)" />
                  <stop offset="30%" stopColor="#D91E18" />
                  <stop offset="50%" stopColor="#FFC700" />
                  <stop offset="70%" stopColor="#D91E18" />
                  <stop offset="100%" stopColor="rgba(217, 30, 24, 0)" />
                </linearGradient>
              </defs>
            </svg>
          </div>

          <div className="hidden lg:flex items-center justify-between gap-4 rounded-xl border border-border bg-card/80 px-4 py-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-2 whitespace-nowrap">
              <Lock className="size-3.5 shrink-0 text-saffron" />
              Orange Money • Moov • Sank • Coris • Telecel
            </span>
            <span className="inline-flex items-center gap-2 whitespace-nowrap font-medium text-foreground">
              <CheckCircle2 className="size-3.5 shrink-0 text-emerald-400" />
              Alerte cuisine immédiate après paiement
            </span>
          </div>
        </section>

        {/* Right: 3-Size Interactive Shawarma Deck */}
        <section className="lg:col-span-5 flex flex-col gap-2 sm:gap-3.5">
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-xl font-extrabold uppercase text-foreground sm:text-3xl">
              Choisissez votre format
            </h2>
            <span className="text-xs font-semibold text-saffron tabular-nums">
              3 tailles • Prix nets
            </span>
          </div>

          <div className="flex flex-col gap-2 sm:gap-3">
            {menuItems.map((item) => {
              const qty = quantities[item.id] ?? 0;
              const isSelected = qty > 0;
              const disabled = !restaurant.is_open || !item.is_available;

              return (
                <div
                  key={item.id}
                  className={cn(
                    "relative flex items-center gap-2.5 sm:gap-3 rounded-2xl border p-2 sm:p-3 transition-colors duration-200",
                    isSelected
                      ? "border-saffron bg-gradient-to-r from-[#2D100D] to-[#1F0C0A]"
                      : "border-border bg-card",
                    disabled && "opacity-55"
                  )}
                >
                  <div className="relative size-16 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-black sm:size-22">
                    <img
                      src={item.image_url}
                      alt={item.name}
                      width={160}
                      height={160}
                      className="h-full w-full object-cover"
                    />
                  </div>

                  <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:gap-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-display text-base font-extrabold uppercase text-foreground leading-none sm:text-lg">
                        {item.name}
                      </span>
                      {item.badge && item.is_available && (
                        <Badge className="bg-crimson text-crimson-foreground px-2 py-0 text-[10px] font-bold">
                          {item.badge}
                        </Badge>
                      )}
                      {!item.is_available && (
                        <Badge variant="destructive" className="px-2 py-0 text-[10px]">
                          Rupture
                        </Badge>
                      )}
                    </div>

                    <p className="line-clamp-2 text-xs leading-snug text-muted-foreground">
                      {item.description}
                    </p>

                    <div className="mt-0.5 sm:mt-1 flex items-center justify-between gap-2">
                      <span className="font-display text-lg font-extrabold text-saffron tabular-nums sm:text-xl">
                        {formatFcfa(item.price_fcfa)}
                      </span>

                      <div className="w-[108px] sm:w-[116px] shrink-0">
                        <NumberField
                          value={qty}
                          min={0}
                          max={20}
                          disabled={disabled}
                          onValueChange={(val) => setItemQty(item, val ?? 0)}
                          aria-label={`Quantité pour ${item.name}`}
                        >
                          <NumberFieldGroup className="h-8 sm:h-10 rounded-xl border-crimson/55 bg-[#140807] overflow-hidden">
                            <NumberFieldDecrement className="w-8 sm:w-9 bg-crimson/25 text-foreground hover:bg-crimson hover:text-white" />
                            <NumberFieldInput className="h-8 sm:h-10 px-1 font-display text-base font-extrabold text-foreground" />
                            <NumberFieldIncrement className="w-8 sm:w-9 bg-crimson text-white hover:bg-crimson/85" />
                          </NumberFieldGroup>
                        </NumberField>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Primary Order CTA — Crisp Flat Saffron */}
          <div className="hidden lg:flex flex-col gap-2 pt-1">
            <Button
              type="button"
              onClick={handleOpenCheckout}
              disabled={!restaurant.is_open}
              className="pressable h-14 w-full rounded-2xl bg-saffron px-5 text-[#140807] shadow-[0_12px_28px_-8px_rgba(255,199,0,0.45)] hover:bg-[#FFD433] disabled:opacity-45"
            >
              <span className="flex w-full items-center justify-between gap-3 font-display text-xl font-extrabold uppercase tracking-tight">
                <span className="inline-flex items-center gap-2">
                  <ShoppingBag className="size-5" />
                  {ctaLabel}
                </span>
                <span className="tabular-nums">
                  <RollingNumber
                    value={totalFcfa}
                    format={(n) => `${Math.round(n).toLocaleString("fr-FR")} FCFA`}
                  />
                </span>
              </span>
            </Button>

            {demoMode && (
              <p className="text-center text-xs text-muted-foreground">
                Mode aperçu actif — paiement testable en un clic en attendant vos clés YengaPay.
              </p>
            )}
          </div>
        </section>
      </main>

      {/* Quiet Footer with safe bottom clearance above mobile sticky bar */}
      <footer className="relative z-10 border-t border-border/60 bg-background/80 px-4 py-4 pb-24 text-center text-xs text-muted-foreground lg:pb-5">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
          <span>{restaurant.name} — Commande directe sans compte</span>
          <Link
            href={`/${restaurant.slug}/caisse`}
            className="inline-flex items-center gap-1.5 font-medium text-saffron hover:underline"
          >
            Accès Caisse &amp; Gérant
            <ArrowRight className="size-3.5" />
          </Link>
        </div>
      </footer>

      {/* Mobile Sticky Bottom Bar (Thumb Zone + Safe Area) */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-saffron/30 bg-[#140807]/95 px-4 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] backdrop-blur-xl lg:hidden">
        <div className="mx-auto max-w-md">
          <Button
            type="button"
            onClick={handleOpenCheckout}
            disabled={!restaurant.is_open}
            className="pressable h-13 w-full rounded-2xl bg-saffron px-5 text-[#140807] shadow-[0_12px_28px_-8px_rgba(255,199,0,0.45)] hover:bg-[#FFD433] disabled:opacity-45"
          >
            <span className="flex w-full items-center justify-between gap-3 font-display text-lg font-extrabold uppercase tracking-tight">
              <span className="inline-flex items-center gap-2">
                <ShoppingBag className="size-5" />
                {ctaLabel}
              </span>
              <span className="tabular-nums">
                <RollingNumber
                  value={totalFcfa}
                  format={(n) => `${Math.round(n).toLocaleString("fr-FR")} FCFA`}
                />
              </span>
            </span>
          </Button>
        </div>
      </div>

      {/* Checkout Bottom Drawer (Base UI Drawer with Swipe Handle) */}
      <Drawer open={drawerOpen} onOpenChange={setDrawerOpen} showSwipeHandle>
        <DrawerContent className="mx-auto max-w-lg border-t border-saffron/30 bg-[#1B0B0A] text-foreground">
          <form onSubmit={handleSubmitOrder} className="flex flex-col overflow-y-auto">
            <DrawerHeader className="text-left!">
              <DrawerTitle className="font-display text-2xl font-extrabold uppercase text-foreground">
                Finaliser la commande
              </DrawerTitle>
              <DrawerDescription className="text-muted-foreground">
                Paiement Mobile Money requis avant préparation. Zéro attente au comptoir.
              </DrawerDescription>
            </DrawerHeader>

            <div className="flex flex-col gap-4 px-4 py-3">
              <div className="flex flex-col gap-2 rounded-xl border border-border bg-[#140807] p-3">
                {selectedLines.map((line) => (
                  <div
                    key={line.item.id}
                    className="flex items-center justify-between text-sm"
                  >
                    <span className="font-medium text-foreground">
                      <span className="font-display text-base font-extrabold text-saffron tabular-nums">
                        {line.qty}×
                      </span>{" "}
                      {line.item.name}
                    </span>
                    <span className="font-display text-base font-bold text-foreground tabular-nums">
                      {formatFcfa(line.lineTotal)}
                    </span>
                  </div>
                ))}
                {feeFcfa > 0 && (
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Frais de service en ligne</span>
                    <span className="font-display font-semibold tabular-nums">
                      {formatFcfa(feeFcfa)}
                    </span>
                  </div>
                )}
                <Separator className="my-0.5 bg-border" />
                <div className="flex items-center justify-between text-sm font-bold">
                  <span>Total à régler</span>
                  <span className="font-display text-xl font-extrabold text-saffron tabular-nums">
                    {formatFcfa(totalFcfa)}
                  </span>
                </div>
              </div>

              <FieldGroup className="gap-3.5">
                <Field>
                  <FieldLabel htmlFor="chim-customer-name">
                    Votre prénom / nom
                  </FieldLabel>
                  <Input
                    id="chim-customer-name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Ex: Moussa Ouédraogo"
                    autoComplete="name"
                    required
                    className="h-11 bg-[#140807] text-base"
                  />
                </Field>

                <Field>
                  <FieldLabel htmlFor="chim-customer-phone">
                    Numéro WhatsApp / Mobile
                  </FieldLabel>
                  <InputGroup className="h-11 bg-[#140807]">
                    <InputGroupAddon className="font-display text-sm font-bold text-saffron">
                      +226
                    </InputGroupAddon>
                    <InputGroupInput
                      id="chim-customer-phone"
                      type="tel"
                      inputMode="tel"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="70 12 34 56"
                      autoComplete="tel-national"
                      required
                      className="text-base"
                    />
                  </InputGroup>
                  <FieldDescription>
                    Permet au comptoir de vous joindre si besoin.
                  </FieldDescription>
                </Field>

                <Field>
                  <FieldLabel>Heure de passage souhaitée</FieldLabel>
                  <ToggleGroup
                    value={[pickupEta]}
                    onValueChange={(vals) => {
                      const next = vals[vals.length - 1] as PickupEta | undefined;
                      if (next) setPickupEta(next);
                    }}
                    spacing={2}
                    className="grid w-full grid-cols-3"
                  >
                    {PICKUP_OPTIONS.map((opt) => (
                      <ToggleGroupItem
                        key={opt}
                        value={opt}
                        variant="outline"
                        className="h-11 w-full rounded-xl border-border bg-[#140807] px-2 text-xs font-semibold aria-pressed:border-saffron aria-pressed:bg-saffron aria-pressed:text-[#140807]"
                      >
                        <Clock data-icon="inline-start" className="hidden sm:inline" />
                        {opt}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </Field>

                <Field>
                  <FieldLabel htmlFor="chim-notes">
                    Précision cuisine (optionnel)
                  </FieldLabel>
                  <Textarea
                    id="chim-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ex: Poulet, sans piment, sauce ail à part..."
                    rows={2}
                    className="min-h-16 bg-[#140807] text-base"
                  />
                </Field>
              </FieldGroup>

              {formError && (
                <FieldError className="rounded-xl border border-destructive/40 bg-destructive/15 px-3 py-2 text-sm text-red-200">
                  {formError}
                </FieldError>
              )}
            </div>

            <DrawerFooter className="pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
              <Button
                type="submit"
                disabled={submitting}
                className="pressable h-13 w-full rounded-xl bg-saffron font-display text-lg font-extrabold uppercase text-[#140807] hover:bg-[#FFD433]"
              >
                {submitting ? (
                  <>
                    <Spinner data-icon="inline-start" />
                    Redirection vers YengaPay...
                  </>
                ) : (
                  <>
                    <Lock data-icon="inline-start" />
                    PAYER MAINTENANT • {formatFcfa(totalFcfa)}
                  </>
                )}
              </Button>
              <p className="text-center text-[11px] text-muted-foreground">
                Orange Money • Moov Money • Sank Money • Coris Money • Telecel Money
              </p>
            </DrawerFooter>
          </form>
        </DrawerContent>
      </Drawer>
    </div>
  );
}
