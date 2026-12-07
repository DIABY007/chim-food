"use client";

import * as React from "react";
import Link from "next/link";
import {
  Store,
  LogOut,
  RefreshCw,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Wallet,
  MessageSquare,
  ArrowLeft,
  Send,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import type {
  IntegrationFlags,
  MenuItem,
  Order,
  PayoutMethod,
  PayoutRecord,
  Restaurant,
} from "@/lib/types";
import { ChimMark, formatFcfa } from "@/components/chim-mark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { OTPField, OTPFieldInput } from "@/components/ui/otp-field";

interface DashboardState {
  restaurant: Restaurant;
  menuItems: MenuItem[];
  orders: Order[];
  payouts: PayoutRecord[];
  usingFallbackDb: boolean;
  flags: IntegrationFlags;
}

interface Props {
  slug: string;
  initialAuthenticated: boolean;
  initialDashboard: DashboardState | null;
  defaultWhatsAppHint: string;
}

const PAYOUT_METHODS: { value: PayoutMethod; label: string }[] = [
  { value: "ORANGE_MONEY", label: "Orange Money" },
  { value: "MOOV_MONEY", label: "Moov Money" },
  { value: "SANK_MONEY", label: "Sank Money" },
  { value: "TELECEL_MONEY", label: "Telecel Money" },
];

export function CaisseClient({
  slug,
  initialAuthenticated,
  initialDashboard,
  defaultWhatsAppHint,
}: Props) {
  const [authenticated, setAuthenticated] = React.useState(initialAuthenticated);
  const [dashboard, setDashboard] = React.useState<DashboardState | null>(
    initialDashboard
  );

  const [phone, setPhone] = React.useState(defaultWhatsAppHint);
  const [otpStep, setOtpStep] = React.useState<"phone" | "code">("phone");
  const [otpCode, setOtpCode] = React.useState("");
  const [demoOtpPreview, setDemoOtpPreview] = React.useState<string | null>(null);
  const [authLoading, setAuthLoading] = React.useState(false);
  const [authError, setAuthError] = React.useState<string | null>(null);

  const [refreshing, setRefreshing] = React.useState(false);
  const [savingControl, setSavingControl] = React.useState(false);
  const [payoutPhoneInput, setPayoutPhoneInput] = React.useState(
    initialDashboard?.restaurant.payout_phone ?? defaultWhatsAppHint
  );
  const [payoutMethodInput, setPayoutMethodInput] = React.useState<PayoutMethod>(
    initialDashboard?.restaurant.payout_method ?? "ORANGE_MONEY"
  );

  const loadDashboard = React.useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch(
        `/api/caisse/state?slug=${encodeURIComponent(slug)}`,
        { cache: "no-store" }
      );
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as DashboardState;
      setDashboard(data);
      setPayoutPhoneInput(data.restaurant.payout_phone);
      setPayoutMethodInput(data.restaurant.payout_method);
    } finally {
      setRefreshing(false);
    }
  }, [slug]);

  React.useEffect(() => {
    if (!authenticated) return;
    const timer = setInterval(() => {
      loadDashboard();
    }, 15000);
    return () => clearInterval(timer);
  }, [authenticated, loadDashboard]);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await fetch("/api/caisse/auth/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, phone }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error ?? "Impossible d'envoyer le code.");
        return;
      }
      setDemoOtpPreview(data.demoOtp ?? null);
      setOtpStep("code");
      toast.success(
        data.mode === "live"
          ? "Code OTP envoyé sur votre WhatsApp."
          : "Code OTP généré (mode aperçu sans clés Meta)."
      );
    } catch {
      setAuthError("Erreur réseau lors de l'envoi du code.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (otpCode.length !== 6) {
      setAuthError("Entrez les 6 chiffres du code OTP.");
      return;
    }
    setAuthError(null);
    setAuthLoading(true);
    try {
      const res = await fetch("/api/caisse/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, phone, code: otpCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error ?? "Code invalide.");
        return;
      }
      setAuthenticated(true);
      await loadDashboard();
      toast.success("Session caisse ouverte (valable 45 jours).");
    } catch {
      setAuthError("Erreur réseau lors de la vérification.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handlePatchState = async (
    payload: Record<string, unknown>,
    successMsg: string
  ) => {
    setSavingControl(true);
    try {
      const res = await fetch("/api/caisse/state", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, ...payload }),
      });
      if (res.status === 401) {
        setAuthenticated(false);
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Erreur de mise à jour.");
        return;
      }
      setDashboard(data);
      toast.success(successMsg);
    } catch {
      toast.error("Erreur réseau.");
    } finally {
      setSavingControl(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/caisse/auth/logout", { method: "POST" });
    setAuthenticated(false);
    setOtpStep("phone");
    setOtpCode("");
    setDemoOtpPreview(null);
  };

  if (!authenticated || !dashboard) {
    return (
      <div className="min-h-dvh bg-background text-foreground flex flex-col">
        <header className="sticky top-0 z-20 border-b border-border bg-card/75 px-4 py-3 backdrop-blur-md">
          <div className="mx-auto flex max-w-md items-center justify-between">
            <Link
              href={`/${slug}`}
              className="inline-flex items-center gap-2 text-sm font-semibold text-saffron hover:underline"
            >
              <ArrowLeft className="size-4" />
              Page client
            </Link>
            <div className="flex items-center gap-2">
              <ChimMark className="size-6" />
              <span className="font-display text-base font-extrabold uppercase">
                Caisse Chim Food
              </span>
            </div>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-8">
          <Card className="border-saffron/25 bg-card">
            <CardHeader>
              <CardTitle className="font-display text-3xl font-extrabold uppercase">
                Connexion Gérant
              </CardTitle>
              <CardDescription className="text-muted-foreground">
                Accédez à la caisse via votre numéro WhatsApp professionnel (session mémorisée 45 jours).
              </CardDescription>
            </CardHeader>

            {otpStep === "phone" ? (
              <form onSubmit={handleRequestOtp}>
                <CardContent className="flex flex-col gap-4">
                  <FieldGroup>
                    <Field>
                      <FieldLabel htmlFor="caisse-phone">
                        Numéro WhatsApp du stand
                      </FieldLabel>
                      <InputGroup className="h-11 bg-[#140807]">
                        <InputGroupAddon className="font-display text-sm font-bold text-saffron">
                          +226
                        </InputGroupAddon>
                        <InputGroupInput
                          id="caisse-phone"
                          type="tel"
                          inputMode="tel"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="70 00 00 00"
                          required
                          className="text-base"
                        />
                      </InputGroup>
                      <FieldDescription>
                        Numéro de démo par défaut :{" "}
                        <span className="font-display text-sm font-bold text-saffron tabular-nums">
                          {defaultWhatsAppHint}
                        </span>
                      </FieldDescription>
                    </Field>
                  </FieldGroup>

                  {authError && (
                    <FieldError className="rounded-xl border border-destructive/40 bg-destructive/15 px-3 py-2 text-sm text-red-200">
                      {authError}
                    </FieldError>
                  )}
                </CardContent>
                <CardFooter className="pt-4">
                  <Button
                    type="submit"
                    disabled={authLoading}
                    className="h-12 w-full bg-saffron font-display text-base font-extrabold uppercase text-[#140807] hover:bg-[#FFD433]"
                  >
                    {authLoading ? (
                      <>
                        <Spinner data-icon="inline-start" />
                        Envoi en cours…
                      </>
                    ) : (
                      <>
                        <Send data-icon="inline-start" />
                        Recevoir mon code OTP WhatsApp
                      </>
                    )}
                  </Button>
                </CardFooter>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp}>
                <CardContent className="flex flex-col gap-4">
                  {demoOtpPreview && (
                    <Alert className="border-saffron/40 bg-saffron/10">
                      <ShieldCheck className="text-saffron" />
                      <AlertTitle className="font-display text-base font-bold uppercase text-saffron">
                        Mode aperçu sans passerelle WhatsApp
                      </AlertTitle>
                      <AlertDescription className="text-xs text-foreground">
                        Votre code OTP de test est :{" "}
                        <strong className="font-display text-lg font-extrabold text-saffron tabular-nums">
                          {demoOtpPreview}
                        </strong>
                      </AlertDescription>
                    </Alert>
                  )}

                  <FieldGroup>
                    <Field>
                      <FieldLabel>Code OTP reçu sur WhatsApp (6 chiffres)</FieldLabel>
                      <OTPField
                        length={6}
                        value={otpCode}
                        onValueChange={setOtpCode}
                        size="lg"
                        className="justify-between"
                      >
                        {Array.from({ length: 6 }).map((_, slotIdx) => (
                          <OTPFieldInput
                            key={slotIdx}
                            className="bg-[#140807] font-display text-xl font-extrabold text-saffron tabular-nums"
                          />
                        ))}
                      </OTPField>
                    </Field>
                  </FieldGroup>

                  {authError && (
                    <FieldError className="rounded-xl border border-destructive/40 bg-destructive/15 px-3 py-2 text-sm text-red-200">
                      {authError}
                    </FieldError>
                  )}
                </CardContent>
                <CardFooter className="flex flex-col gap-2 pt-4">
                  <Button
                    type="submit"
                    disabled={authLoading}
                    className="h-12 w-full bg-saffron font-display text-base font-extrabold uppercase text-[#140807] hover:bg-[#FFD433]"
                  >
                    {authLoading ? (
                      <>
                        <Spinner data-icon="inline-start" />
                        Vérification…
                      </>
                    ) : (
                      "Ouvrir la Caisse"
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setOtpStep("phone");
                      setOtpCode("");
                      setAuthError(null);
                    }}
                  >
                    Changer de numéro
                  </Button>
                </CardFooter>
              </form>
            )}
          </Card>
        </main>
      </div>
    );
  }

  const { restaurant, menuItems, orders, payouts, usingFallbackDb, flags } =
    dashboard;

  const totalGrossToday = orders.reduce((acc, o) => acc + o.total_fcfa, 0);
  const totalNetToday = orders.reduce((acc, o) => acc + o.merchant_net_fcfa, 0);
  const totalPaidOutToday = orders
    .filter((o) => o.payout_status === "PAID_OUT")
    .reduce((acc, o) => acc + o.merchant_net_fcfa, 0);

  return (
    <div className="min-h-dvh bg-background text-foreground flex flex-col">
      <header className="sticky top-0 z-20 border-b border-border bg-background/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-3 sm:px-6 sm:py-3">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <ChimMark />
            <div className="min-w-0">
              <h1 className="font-display text-lg font-extrabold uppercase leading-tight truncate sm:text-xl">
                Caisse • {restaurant.name}
              </h1>
              <p className="text-[11px] text-muted-foreground truncate sm:text-xs">
                Contrôle stand &amp; paiements
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Button
              variant="outline"
              size="icon"
              className="size-8 sm:size-9"
              onClick={loadDashboard}
              disabled={refreshing}
              aria-label="Actualiser la caisse"
            >
              <RefreshCw className={refreshing ? "animate-spin" : ""} />
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="h-8 px-2.5 sm:h-9 sm:px-3"
              nativeButton={false}
              render={<Link href={`/${slug}`} />}
            >
              <span className="sm:hidden">Menu</span>
              <span className="hidden sm:inline">Page client</span>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="size-8 sm:size-9"
              onClick={handleLogout}
              aria-label="Se déconnecter"
            >
              <LogOut />
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-5 px-4 py-5 sm:px-6">
        {(usingFallbackDb || !flags.yengapayLive || !flags.whatsappLive) && (
          <Alert className="border-saffron/35 bg-saffron/10">
            <AlertTriangle className="text-saffron" />
            <AlertTitle className="font-display text-base font-bold uppercase text-saffron">
              Configuration V1 en attente
            </AlertTitle>
            <AlertDescription className="text-xs text-foreground flex flex-col gap-1">
              {usingFallbackDb && (
                <span>
                  • <strong>Supabase :</strong> Tables non créées — collez{" "}
                  <code className="font-mono text-saffron">supabase/schema.sql</code>{" "}
                  dans le SQL Editor de votre projet pour persister les commandes.
                </span>
              )}
              {!flags.yengapayLive && (
                <span>
                  • <strong>YengaPay :</strong> Mode aperçu actif jusqu&apos;à l&apos;ajout de vos clés API dans Vercel / <code className="font-mono">.env.local</code>.
                </span>
              )}
              {!flags.whatsappLive && (
                <span>
                  • <strong>WhatsApp (Evolution / Meta) :</strong> Notifications simulées tant que l&apos;instance WhatsApp n&apos;est pas configurée.
                </span>
              )}
            </AlertDescription>
          </Alert>
        )}

        {/* Store Controls — Flat rule-divided cards, zero nested boxes, emerald checked switches */}
        <section className="grid gap-4 md:grid-cols-12">
          <Card className="md:col-span-5 border-border bg-card">
            <CardHeader>
              <CardTitle className="font-display text-lg font-extrabold uppercase flex items-center gap-2">
                <Store className="size-4 text-saffron" />
                Ouverture du kiosque
              </CardTitle>
              <CardDescription>
                Coupe ou réouvre immédiatement les commandes en ligne.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <Separator className="bg-border" />
              <div className="flex items-center justify-between gap-3 pt-1">
                <div className="flex flex-col">
                  <span className="font-display text-xl font-extrabold uppercase">
                    {restaurant.is_open ? "Stand OUVERT" : "Stand FERMÉ"}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {restaurant.is_open
                      ? "Les clients peuvent payer et commander"
                      : "Bouton Commander bloqué côté client"}
                  </span>
                </div>
                <Switch
                  checked={restaurant.is_open}
                  disabled={savingControl}
                  className="data-checked:bg-emerald-500"
                  onCheckedChange={(checked) =>
                    handlePatchState(
                      { isOpen: checked },
                      checked ? "Kiosque marqué OUVERT." : "Kiosque marqué FERMÉ."
                    )
                  }
                  aria-label="Basculer l'ouverture du restaurant"
                />
              </div>
            </CardContent>
          </Card>

          <Card className="md:col-span-7 border-border bg-card">
            <CardHeader>
              <CardTitle className="font-display text-lg font-extrabold uppercase">
                Disponibilité des formats (Ruptures)
              </CardTitle>
              <CardDescription>
                Désactivez un format en 1 clic quand il n&apos;y a plus de stock.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col">
              {menuItems.map((item, idx) => (
                <React.Fragment key={item.id}>
                  {idx > 0 && <Separator className="bg-border" />}
                  <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="flex items-baseline gap-2.5 min-w-0">
                      <span className="font-display text-base font-bold uppercase truncate">
                        {item.name.replace("Shawarma ", "")}
                      </span>
                      <span className="font-display text-sm font-bold text-saffron tabular-nums">
                        {formatFcfa(item.price_fcfa)}
                      </span>
                    </div>
                    <Switch
                      checked={item.is_available}
                      disabled={savingControl}
                      className="data-checked:bg-emerald-500"
                      onCheckedChange={(checked) =>
                        handlePatchState(
                          { menuItemId: item.id, menuItemAvailable: checked },
                          `${item.name} ${checked ? "disponible" : "marqué en rupture"}.`
                        )
                      }
                      aria-label={`Disponibilité ${item.name}`}
                    />
                  </div>
                </React.Fragment>
              ))}
            </CardContent>
          </Card>
        </section>

        {/* Single Rule-Divided Ledger Strip */}
        <Card className="border-border bg-card">
          <CardContent className="grid divide-y divide-border p-0 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="flex flex-col gap-1 px-5 py-4">
              <span className="text-xs text-muted-foreground">
                Commandes payées (aujourd&apos;hui)
              </span>
              <span className="font-display text-4xl font-extrabold text-foreground tabular-nums">
                {orders.length}
              </span>
            </div>
            <div className="flex flex-col gap-1 px-5 py-4">
              <span className="text-xs text-muted-foreground">Total encaissé brut</span>
              <span className="font-display text-4xl font-extrabold text-saffron tabular-nums">
                {formatFcfa(totalGrossToday)}
              </span>
            </div>
            <div className="flex flex-col gap-1 px-5 py-4">
              <span className="text-xs text-muted-foreground">
                Net vendeur (reversé / programmé)
              </span>
              <span className="font-display text-4xl font-extrabold text-emerald-400 tabular-nums">
                {formatFcfa(totalNetToday)}
              </span>
              <span className="text-xs text-muted-foreground">
                Déjà viré : {formatFcfa(totalPaidOutToday)}
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Orders Recap & Payout Settings */}
        <Tabs defaultValue="orders" className="w-full">
          <TabsList className="bg-card border border-border">
            <TabsTrigger value="orders">
              Commandes du jour ({orders.length})
            </TabsTrigger>
            <TabsTrigger value="payouts">
              Reversements &amp; Portefeuille ({payouts.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="orders" className="mt-3">
            {orders.length === 0 ? (
              <Empty className="border border-border bg-card">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <CheckCircle2 />
                  </EmptyMedia>
                  <EmptyTitle>Aucune commande payée aujourd&apos;hui</EmptyTitle>
                  <EmptyDescription>
                    Dès qu&apos;un client paie sur la page Chim Food, la commande sonne sur votre WhatsApp et apparaît ici.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <div className="flex flex-col gap-3">
                {orders.map((order) => (
                  <Card key={order.id} className="border-border bg-card">
                    <CardContent className="flex flex-col gap-3 pt-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex flex-col gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-xl font-extrabold text-saffron tabular-nums">
                            {order.order_number}
                          </span>
                          <span className="font-semibold text-foreground">
                            {order.customer_name}
                          </span>
                          <span className="font-display text-sm font-semibold text-muted-foreground tabular-nums">
                            {order.customer_phone}
                          </span>
                          <Badge className="bg-emerald-950 text-emerald-200 border border-emerald-500/40">
                            <CheckCircle2 data-icon="inline-start" />
                            PAYÉ
                          </Badge>
                          <Badge variant="outline" className="text-xs">
                            <Clock data-icon="inline-start" />
                            {order.pickup_eta}
                          </Badge>
                        </div>

                        <p className="text-sm text-foreground">
                          {order.items_json
                            .map((i) => `${i.qty}× ${i.name}`)
                            .join(" • ")}
                        </p>
                        {order.notes && (
                          <p className="text-xs text-saffron">
                            Note cuisine : {order.notes}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-col items-start gap-1.5 sm:items-end">
                        <span className="font-display text-xl font-extrabold text-foreground tabular-nums">
                          {formatFcfa(order.total_fcfa)}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <Badge variant="secondary" className="text-[11px]">
                            <MessageSquare data-icon="inline-start" />
                            {order.whatsapp_sent_at ? "WhatsApp OK" : "WhatsApp (Démo)"}
                          </Badge>
                          <Badge
                            className={
                              order.payout_status === "PAID_OUT"
                                ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/30 text-[11px]"
                                : order.payout_status === "FAILED"
                                  ? "bg-destructive/20 text-red-200 border border-destructive/40 text-[11px]"
                                  : "bg-saffron/15 text-saffron border border-saffron/30 text-[11px]"
                            }
                          >
                            {order.payout_status === "PAID_OUT"
                              ? `Reversé ${formatFcfa(order.merchant_net_fcfa)}`
                              : order.payout_status === "FAILED"
                                ? "Reversement échoué"
                                : "Reversement T+30m"}
                          </Badge>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="payouts" className="mt-3 flex flex-col gap-4">
            <Card className="border-border bg-card">
              <CardHeader>
                <CardTitle className="font-display text-lg font-extrabold uppercase flex items-center gap-2">
                  <Wallet className="size-4 text-saffron" />
                  Portefeuille de réception automatique (T+30 min)
                </CardTitle>
                <CardDescription>
                  Toutes les recettes nettes sont reversées automatiquement vers ce numéro 30 minutes après paiement.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <FieldGroup className="gap-4 sm:grid sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="payout-phone">Numéro Mobile Money</FieldLabel>
                    <Input
                      id="payout-phone"
                      value={payoutPhoneInput}
                      onChange={(e) => setPayoutPhoneInput(e.target.value)}
                      className="h-11 bg-[#140807] font-display text-base font-bold tabular-nums"
                    />
                  </Field>
                  <Field>
                    <FieldLabel>Opérateur de réception</FieldLabel>
                    <ToggleGroup
                      value={[payoutMethodInput]}
                      onValueChange={(vals) => {
                        const next = vals[vals.length - 1] as PayoutMethod | undefined;
                        if (next) setPayoutMethodInput(next);
                      }}
                      spacing={2}
                      className="flex flex-wrap"
                    >
                      {PAYOUT_METHODS.map((m) => (
                        <ToggleGroupItem
                          key={m.value}
                          value={m.value}
                          variant="outline"
                          className="h-10 rounded-lg border-border bg-[#140807] px-2.5 text-xs aria-pressed:border-saffron aria-pressed:bg-saffron aria-pressed:text-[#140807]"
                        >
                          {m.label}
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  </Field>
                </FieldGroup>
              </CardContent>
              <CardFooter className="flex flex-wrap gap-2 justify-between">
                <Button
                  type="button"
                  disabled={savingControl}
                  onClick={() =>
                    handlePatchState(
                      {
                        payoutPhone: payoutPhoneInput,
                        payoutMethod: payoutMethodInput,
                      },
                      "Portefeuille de reversement enregistré."
                    )
                  }
                  className="bg-saffron font-display text-base font-extrabold uppercase text-[#140807] hover:bg-[#FFD433]"
                >
                  Enregistrer le portefeuille
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={savingControl}
                  onClick={() =>
                    handlePatchState(
                      { flushDuePayouts: true },
                      "Vérification des reversements échus exécutée."
                    )
                  }
                >
                  <RefreshCw data-icon="inline-start" />
                  Exécuter les reversements échus
                </Button>
              </CardFooter>
            </Card>

            <Separator className="bg-border" />

            {payouts.length === 0 ? (
              <Empty className="border border-border bg-card">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Wallet />
                  </EmptyMedia>
                  <EmptyTitle>Aucun reversement encore effectué</EmptyTitle>
                  <EmptyDescription>
                    Les virements apparaîtront ici 30 minutes après les premières commandes payées.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <div className="flex flex-col gap-2.5">
                {payouts.map((p) => (
                  <Card key={p.id} className="border-border bg-card">
                    <CardContent className="flex flex-wrap items-center justify-between gap-2 pt-4">
                      <div>
                        <div className="font-display text-base font-bold text-foreground tabular-nums">
                          {formatFcfa(p.amount_fcfa)} → {p.dest_number} ({p.payment_method})
                        </div>
                        <div className="font-mono text-xs text-muted-foreground">
                          ID : {p.yengapay_payout_id ?? p.id} • {p.order_ids.length} commande(s)
                        </div>
                      </div>
                      <Badge
                        className={
                          p.status === "SUCCESS"
                            ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/30"
                            : p.status === "FAILED"
                              ? "bg-destructive/20 text-red-200 border border-destructive/40"
                              : "bg-saffron/15 text-saffron border border-saffron/30"
                        }
                      >
                        {p.status}
                      </Badge>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
