"use client";

import * as React from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  MapPin,
  Phone,
  Flame,
  Clock,
  Lock,
  Pause,
  Play,
  ArrowDown,
  ShoppingBag,
  CheckCircle2,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { MenuItem, Restaurant } from "@/lib/types";
import { ChimMark, formatFcfa } from "@/components/chim-mark";
import { Badge } from "@/components/ui/badge";
import { HaloBadge } from "@/components/ui/halo-badge";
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
  const shouldReduceMotion = useReducedMotion() ?? false;
  const videoContainerRef = React.useRef<HTMLDivElement | null>(null);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const userPausedRef = React.useRef(false);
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

  // Continuous rock-solid muted autoplay loop without stopping or disappearing
  React.useEffect(() => {
    const video = videoRef.current;
    const container = videoContainerRef.current;
    if (!video || !container) return;

    const ensurePlay = () => {
      if (userPausedRef.current) return;
      video.muted = true;
      video.loop = true;
      void video.play().catch(() => undefined);
    };

    ensurePlay();

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        ensurePlay();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    if (typeof IntersectionObserver === "undefined") {
      return () => document.removeEventListener("visibilitychange", onVisibilityChange);
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (userPausedRef.current) return;
        if (entry.isIntersecting) {
          ensurePlay();
          setIsPlaying(true);
        } else {
          video.pause();
          setIsPlaying(false);
        }
      },
      { threshold: 0.01 }
    );

    observer.observe(container);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      observer.disconnect();
    };
  }, []);

  const toggleVideoPlayback = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      userPausedRef.current = false;
      el.play().catch(() => undefined);
      setIsPlaying(true);
    } else {
      userPausedRef.current = true;
      el.pause();
      setIsPlaying(false);
    }
  };

  const scrollToMenu = () => {
    const el = document.getElementById("menu");
    el?.scrollIntoView({
      behavior: shouldReduceMotion ? "auto" : "smooth",
      block: "start",
    });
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
      scrollToMenu();
      const firstAvailable = menuItems.find((m) => m.is_available);
      if (firstAvailable) {
        setQuantities((prev) => ({ ...prev, [firstAvailable.id]: 1 }));
        toast.info(`1× ${firstAvailable.name} sélectionné pour démarrer.`);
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
      {/* Compact Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur-xl pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-2.5 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <ChimMark />
            <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
              <span className="font-display text-xl font-extrabold uppercase tracking-tight text-foreground sm:text-2xl truncate">
                {restaurant.name}
              </span>
              {restaurant.is_open ? (
                <HaloBadge
                  variant="success"
                  live
                  translucent
                  pressScale={false}
                  className="[&>span>span]:h-7 [&>span>span]:gap-2 [&>span>span]:px-3 [&>span>span]:text-xs"
                >
                  <span className="font-bold text-emerald-100">Ouvert</span>
                  <span className="hidden sm:inline font-medium text-emerald-300/90">
                    • En service
                  </span>
                </HaloBadge>
              ) : (
                <HaloBadge
                  variant="destructive"
                  translucent
                  pressScale={false}
                  className="[&>span>span]:h-7 [&>span>span]:px-3 [&>span>span]:text-xs"
                >
                  <span>Fermé</span>
                </HaloBadge>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              nativeButton={false}
              className="size-10 rounded-full border-border bg-card/85 text-foreground hover:bg-secondary"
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
              <MapPin className="text-saffron" />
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

      {/* Section 1: Hero Stage — Full Right-Side Looping Video on Desktop, Top Cinema on Mobile */}
      <section className="relative w-full overflow-x-clip border-b border-border/60 lg:min-h-[calc(100dvh-61px)] flex flex-col justify-center">
        {/* Lightweight CSS ambient crimson spotlight behind left editorial copy */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 z-0 h-[520px] w-[520px] rounded-full bg-[radial-gradient(circle,rgba(217,30,24,0.22)_0%,transparent_70%)]"
        />

        {/* Video Backdrop Column: Full Top Banner on Mobile, Full Right Side (58vw) Edge-to-Edge on Desktop */}
        <div
          ref={videoContainerRef}
          className="relative w-full h-[46dvh] min-h-[290px] max-h-[440px] lg:max-h-none lg:h-full lg:absolute lg:inset-y-0 lg:right-0 lg:w-[58%] overflow-hidden bg-black"
        >
          <video
            ref={videoRef}
            poster="/images/shawarma-hero-poster.jpg"
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            onCanPlay={(e) => {
              if (!userPausedRef.current && e.currentTarget.paused) {
                void e.currentTarget.play().catch(() => undefined);
              }
            }}
            onEnded={(e) => {
              if (!userPausedRef.current) {
                e.currentTarget.currentTime = 0;
                void e.currentTarget.play().catch(() => undefined);
              }
            }}
            className="h-full w-full object-cover object-center"
          >
            <source src="/videos/shawarma-hero.mp4" type="video/mp4" />
          </video>

          {/* Seamless dark embers atmospheric edge blends (desktop left bleed + bottom mobile vignette) */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#140807] via-[#140807]/20 to-transparent lg:hidden" />
          <div className="pointer-events-none hidden lg:block absolute inset-y-0 left-0 w-44 bg-gradient-to-r from-[#140807] via-[#140807]/55 to-transparent" />
          <div className="pointer-events-none hidden lg:block absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#140807]/85 via-transparent to-transparent" />

          {/* Minimal unobtrusive play/pause control tucked in corner */}
          <button
            type="button"
            onClick={toggleVideoPlayback}
            aria-label={isPlaying ? "Mettre la vidéo en pause" : "Lire la vidéo"}
            className="pressable absolute right-4 bottom-4 z-10 grid size-10 place-items-center rounded-full border border-white/25 bg-[#140807]/75 text-foreground backdrop-blur-md hover:bg-[#140807]"
          >
            {isPlaying ? <Pause className="size-4" /> : <Play className="size-4" />}
          </button>
        </div>

        {/* Left Editorial Column (44% desktop) / Immediate Hook below Video (Mobile) */}
        <div className="relative z-10 mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-14">
          <div className="flex max-w-xl flex-col items-start gap-4 lg:w-[44%]">
            <div className="inline-flex items-center gap-2 rounded-full border border-saffron/40 bg-[#1F0C0A]/90 px-3 py-1 text-xs font-semibold text-saffron">
              <Flame className="size-3.5 text-crimson" />
              <span>Prêt en ~15 min au comptoir</span>
            </div>

            <h1 className="font-display text-5xl font-extrabold uppercase leading-[0.94] tracking-tight text-foreground sm:text-6xl lg:text-7xl">
              Chaud de la broche.
            </h1>

            <p className="text-sm leading-relaxed text-[#FCE5B8] sm:text-base lg:text-lg">
              Commandez votre shawarma en ligne sans créer de compte. Le grill démarre dès la validation Mobile Money.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button
                type="button"
                onClick={scrollToMenu}
                className="pressable h-12 rounded-xl bg-saffron px-6 font-display text-lg font-extrabold uppercase text-[#140807] hover:bg-[#FFD433]"
              >
                Choisir mon shawarma
                <ArrowDown data-icon="inline-end" className="size-4" />
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <Lock className="size-3.5 text-saffron" />
                Orange Money • Moov • Sank • Coris • Telecel
              </span>
              <span className="inline-flex items-center gap-1.5 text-foreground">
                <CheckCircle2 className="size-3.5 text-emerald-400" />
                Zéro file au comptoir
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Curved thermal-cut glow horizon between cinema hero and menu section */}
      <div className="relative z-10 w-full overflow-hidden -mt-1.5" aria-hidden="true">
        <svg
          viewBox="0 0 1200 16"
          preserveAspectRatio="none"
          className="h-3.5 w-full"
          fill="none"
        >
          <path
            d="M0 14 Q600 0 1200 14"
            stroke="url(#chimThermalHorizon)"
            strokeWidth="1.5"
          />
          <defs>
            <linearGradient id="chimThermalHorizon" x1="0" y1="0" x2="1200" y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="rgba(217, 30, 24, 0)" />
              <stop offset="25%" stopColor="#D91E18" />
              <stop offset="50%" stopColor="#FFC700" />
              <stop offset="75%" stopColor="#D91E18" />
              <stop offset="100%" stopColor="rgba(217, 30, 24, 0)" />
            </linearGradient>
          </defs>
        </svg>
      </div>

      {/* Section 2: Naturally Scrollable 3-Format Menu Showcase */}
      <main
        id="menu"
        className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 scroll-mt-18 flex-col gap-6 px-4 py-8 sm:scroll-mt-20 sm:px-6 sm:py-12 lg:py-16"
      >
        {!restaurant.is_open && (
          <Alert variant="destructive" className="border-destructive/50 bg-destructive/15">
            <Flame />
            <AlertTitle>Le grill est fermé pour le moment</AlertTitle>
            <AlertDescription>
              Les commandes en ligne reprendront dès la réouverture du comptoir.
            </AlertDescription>
          </Alert>
        )}

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-3xl font-extrabold uppercase text-foreground sm:text-4xl">
              Choisissez votre format
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-muted-foreground">
              3 tailles grillées à la minute — sélectionnez vos quantités ci-dessous.
            </p>
          </div>
          <Badge variant="outline" className="border-saffron/40 bg-saffron/10 px-3 py-1 text-xs font-semibold text-saffron tabular-nums">
            3 tailles • Prix nets
          </Badge>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-6">
          {menuItems.map((item) => {
            const qty = quantities[item.id] ?? 0;
            const isSelected = qty > 0;
            const disabled = !restaurant.is_open || !item.is_available;

            return (
              <div
                key={item.id}
                className={cn(
                  "relative flex items-center gap-3.5 rounded-2xl border p-3 transition-colors duration-200 lg:flex-col lg:items-stretch lg:gap-4 lg:p-4",
                  isSelected
                    ? "border-saffron bg-gradient-to-b from-[#2D100D] to-[#1F0C0A]"
                    : "border-border bg-card",
                  disabled && "opacity-55"
                )}
              >
                <div className="relative size-22 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-black lg:aspect-[16/10] lg:size-auto lg:w-full">
                  <img
                    src={item.image_url}
                    alt={item.name}
                    width={480}
                    height={300}
                    className="h-full w-full object-cover"
                  />
                </div>

                <div className="flex min-w-0 flex-1 flex-col justify-between gap-2 lg:gap-3">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-display text-xl font-extrabold uppercase text-foreground leading-none">
                        {item.name}
                      </span>
                      {item.badge && item.is_available && (
                        <Badge className="bg-crimson text-crimson-foreground px-2 py-0.5 text-[10px] font-bold">
                          {item.badge}
                        </Badge>
                      )}
                      {!item.is_available && (
                        <Badge variant="destructive" className="px-2 py-0.5 text-[10px]">
                          Rupture
                        </Badge>
                      )}
                    </div>

                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                      {item.description}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1 lg:border-t lg:border-border/60 lg:pt-3">
                    <span className="font-display text-2xl font-extrabold text-saffron tabular-nums">
                      {formatFcfa(item.price_fcfa)}
                    </span>

                    <div className="w-[116px] shrink-0">
                      <NumberField
                        value={qty}
                        min={0}
                        max={20}
                        disabled={disabled}
                        onValueChange={(val) => setItemQty(item, val ?? 0)}
                        aria-label={`Quantité pour ${item.name}`}
                      >
                        <NumberFieldGroup className="h-9 sm:h-10 rounded-xl border-crimson/55 bg-[#140807] overflow-hidden">
                          <NumberFieldDecrement className="w-9 bg-crimson/25 text-foreground hover:bg-crimson hover:text-white" />
                          <NumberFieldInput className="h-9 sm:h-10 px-1 font-display text-base font-extrabold text-foreground" />
                          <NumberFieldIncrement className="w-9 bg-crimson text-white hover:bg-crimson/85" />
                        </NumberFieldGroup>
                      </NumberField>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Checkout Action Bar */}
        <div className="hidden lg:flex items-center justify-between gap-6 rounded-2xl border border-saffron/30 bg-card px-6 py-5">
          <div className="flex flex-col gap-0.5">
            <span className="font-display text-xl font-extrabold uppercase text-foreground">
              {totalCount > 0
                ? `${totalCount} shawarma${totalCount > 1 ? "s" : ""} prêt${totalCount > 1 ? "s" : ""} à lancer`
                : "Sélectionnez votre commande"}
            </span>
            <span className="text-xs text-muted-foreground">
              {demoMode
                ? "Mode aperçu actif — paiement testable en un clic en attendant vos clés YengaPay."
                : "Paiement instantané par Orange Money, Moov Money, Sank, Coris ou Telecel."}
            </span>
          </div>

          <Button
            type="button"
            onClick={handleOpenCheckout}
            disabled={!restaurant.is_open}
            className="pressable h-13 min-w-[300px] rounded-xl bg-saffron px-6 text-[#140807] hover:bg-[#FFD433] disabled:opacity-45"
          >
            <span className="flex w-full items-center justify-between gap-4 font-display text-xl font-extrabold uppercase tracking-tight">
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
      </main>

      {/* Quiet Customer Footer (zero internal caisse/admin link) */}
      <footer
        className={cn(
          "relative z-10 border-t border-border/60 bg-background/80 px-4 py-6 text-center text-xs text-muted-foreground lg:pb-6",
          totalCount > 0 ? "pb-24" : "pb-8"
        )}
      >
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
          <span>{restaurant.name} — Commande directe sans compte</span>
          <span>Paiement sécurisé Mobile Money • Retrait comptoir ~15 min</span>
        </div>
      </footer>

      {/* Mobile Sticky Bottom Bar — appears smoothly in thumb zone once an item is selected */}
      {totalCount > 0 && (
        <motion.div
          initial={shouldReduceMotion ? false : { y: 24, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
          className="fixed inset-x-0 bottom-0 z-30 border-t border-saffron/30 bg-[#140807]/95 px-4 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] backdrop-blur-xl lg:hidden"
        >
          <div className="mx-auto max-w-md">
            <Button
              type="button"
              onClick={handleOpenCheckout}
              disabled={!restaurant.is_open}
              className="pressable h-13 w-full rounded-2xl bg-saffron px-5 text-[#140807] hover:bg-[#FFD433] disabled:opacity-45"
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
        </motion.div>
      )}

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
