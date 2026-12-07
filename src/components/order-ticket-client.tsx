"use client";

import * as React from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  MapPin,
  MessageSquare,
  ArrowLeft,
  ShieldCheck,
  Wallet,
  Lock,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import type { IntegrationFlags, Order } from "@/lib/types";
import { ChimMark, formatFcfa } from "@/components/chim-mark";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

interface Props {
  initialOrder: Order;
  restaurant: {
    slug: string;
    name: string;
    phone: string;
    maps_url: string;
  };
  flags: IntegrationFlags;
}

const DEMO_OPERATORS = [
  "Orange Money",
  "Moov Money",
  "Sank Money",
  "Coris Money",
  "Telecel Money",
] as const;

const PLACEHOLDER_PHONE = "+22670000000";

export function OrderTicketClient({
  initialOrder,
  restaurant,
  flags,
}: Props) {
  const [order, setOrder] = React.useState<Order>(initialOrder);
  const [selectedOperator, setSelectedOperator] =
    React.useState<string>("Orange Money");
  const [confirmingDemo, setConfirmingDemo] = React.useState(false);
  const [testingPayout, setTestingPayout] = React.useState(false);
  const [countdownLabel, setCountdownLabel] = React.useState<string>("");

  const isPlaceholderContact = restaurant.phone === PLACEHOLDER_PHONE;

  React.useEffect(() => {
    if (order.payment_status !== "PENDING" || order.is_demo) return;
    const interval = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/orders/${encodeURIComponent(order.reference)}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (data.order) {
          setOrder(data.order);
        }
      } catch {
        // Silent retry
      }
    }, 2500);
    return () => clearInterval(interval);
  }, [order.payment_status, order.is_demo, order.reference]);

  React.useEffect(() => {
    if (!order.payout_due_at || order.payout_status !== "SCHEDULED") {
      return;
    }

    const updateTimer = () => {
      const diffMs = new Date(order.payout_due_at!).getTime() - Date.now();
      if (diffMs <= 0) {
        setCountdownLabel("Imminent (traitement en cours)");
        return;
      }
      const mins = Math.floor(diffMs / 60000);
      const secs = Math.floor((diffMs % 60000) / 1000);
      setCountdownLabel(
        `Dans ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`
      );
    };

    const initTimer = setTimeout(updateTimer, 0);
    const timer = setInterval(updateTimer, 1000);
    return () => {
      clearTimeout(initTimer);
      clearInterval(timer);
    };
  }, [order.payout_due_at, order.payout_status]);

  const handleConfirmDemoPayment = async () => {
    setConfirmingDemo(true);
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(order.reference)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "confirm_demo_payment",
            operator: selectedOperator,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Échec de la simulation.");
      } else if (data.order) {
        setOrder(data.order);
        toast.success("Paiement confirmé ! Ticket généré pour le comptoir.");
      }
    } catch {
      toast.error("Erreur réseau.");
    } finally {
      setConfirmingDemo(false);
    }
  };

  const handleFastForwardPayout = async () => {
    setTestingPayout(true);
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(order.reference)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "fast_forward_payout" }),
        }
      );
      const data = await res.json();
      if (res.ok && data.order) {
        setOrder(data.order);
        toast.success("Reversement T+30 min simulé avec succès !");
      } else {
        toast.error(data.error ?? "Impossible de simuler le reversement.");
      }
    } catch {
      toast.error("Erreur réseau.");
    } finally {
      setTestingPayout(false);
    }
  };

  return (
    <div className="min-h-dvh bg-background text-foreground flex flex-col">
      <header className="sticky top-0 z-20 border-b border-border bg-card/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-xl items-center justify-between px-4 py-3">
          <Link
            href={`/${restaurant.slug}`}
            className="inline-flex items-center gap-2 text-sm font-semibold text-saffron hover:underline"
          >
            <ArrowLeft className="size-4" />
            Retour au menu
          </Link>
          <div className="flex items-center gap-2">
            <ChimMark className="size-6" />
            <span className="font-display text-base font-extrabold uppercase">
              {restaurant.name}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-5 px-4 py-6">
        {order.payment_status === "PENDING" ? (
          <Card className="border-saffron/30 bg-card">
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <Badge className="bg-saffron text-[#140807] font-bold">
                  {order.is_demo ? "Simulateur YengaPay (Démo)" : "Vérification"}
                </Badge>
                <span className="font-mono text-xs text-muted-foreground">
                  {order.reference}
                </span>
              </div>
              <CardTitle className="font-display text-3xl font-extrabold uppercase pt-2">
                {order.is_demo
                  ? "Validez le paiement Mobile Money"
                  : "Confirmation du paiement en cours…"}
              </CardTitle>
              <CardDescription className="text-muted-foreground">
                {order.is_demo
                  ? "Mode aperçu sans clés YengaPay : ce simulateur exécute le flux serveur complet (validation, alerte WhatsApp et programmation du reversement T+30 min)."
                  : "Nous attendons la confirmation finale de YengaPay. Ne fermez pas cette page."}
              </CardDescription>
            </CardHeader>

            <CardContent className="flex flex-col gap-4">
              <div className="flex items-center justify-between rounded-xl border border-border bg-[#140807] p-4">
                <span className="text-sm text-muted-foreground">Montant à régler</span>
                <span className="font-display text-3xl font-extrabold text-saffron tabular-nums">
                  {formatFcfa(order.total_fcfa)}
                </span>
              </div>

              {order.is_demo ? (
                <div className="flex flex-col gap-3">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Choisir un opérateur simulé :
                  </span>
                  <ToggleGroup
                    value={[selectedOperator]}
                    onValueChange={(vals) => {
                      const next = vals[vals.length - 1];
                      if (next) setSelectedOperator(next);
                    }}
                    spacing={2}
                    className="flex flex-wrap"
                  >
                    {DEMO_OPERATORS.map((op) => (
                      <ToggleGroupItem
                        key={op}
                        value={op}
                        variant="outline"
                        className="h-10 rounded-xl border-border bg-[#140807] px-3 text-xs font-semibold aria-pressed:border-saffron aria-pressed:bg-saffron aria-pressed:text-[#140807]"
                      >
                        {op}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </div>
              ) : (
                <div className="flex items-center justify-center gap-3 py-6 text-sm text-saffron">
                  <Spinner className="size-5" />
                  <span>Interrogation sécurisée de YengaPay…</span>
                </div>
              )}
            </CardContent>

            <CardFooter className="flex flex-col gap-2">
              {order.is_demo ? (
                <Button
                  type="button"
                  disabled={confirmingDemo}
                  onClick={handleConfirmDemoPayment}
                  className="pressable h-13 w-full rounded-xl bg-saffron px-4 font-display text-lg font-extrabold uppercase text-[#140807] hover:bg-[#FFD433]"
                >
                  {confirmingDemo ? (
                    <>
                      <Spinner data-icon="inline-start" />
                      Validation en cours…
                    </>
                  ) : (
                    <>
                      <Lock data-icon="inline-start" />
                      Simuler paiement • {selectedOperator}
                    </>
                  )}
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => window.location.reload()}
                  className="h-11 w-full"
                >
                  <RefreshCw data-icon="inline-start" />
                  Actualiser le statut
                </Button>
              )}
            </CardFooter>
          </Card>
        ) : (
          <div className="flex flex-col gap-5">
            {/* Ticket Hero Card staying inside Charred Slate / Crimson / Saffron world */}
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-saffron/45 bg-gradient-to-b from-[#2B0C0B] to-card p-6 text-center shadow-[0_20px_50px_-20px_rgba(217,30,24,0.45)]">
              <div className="grid size-12 place-items-center rounded-full bg-emerald-500/20 text-emerald-300">
                <CheckCircle2 className="size-7" />
              </div>
              <h1 className="font-display text-3xl font-extrabold uppercase text-foreground sm:text-4xl">
                Commande payée &amp; confirmée
              </h1>
              <p className="text-sm text-muted-foreground">
                Présentez ce numéro au comptoir de {restaurant.name}.
              </p>

              <div className="my-2 flex h-20 w-44 items-center justify-center rounded-2xl border-2 border-saffron bg-[#140807] font-display text-5xl font-extrabold tracking-tight text-saffron tabular-nums">
                {order.order_number}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
                <Badge className="bg-emerald-950 text-emerald-200 border border-emerald-500/40">
                  <ShieldCheck data-icon="inline-start" />
                  PAYÉ EN LIGNE • {formatFcfa(order.total_fcfa)}
                </Badge>
                <Badge className="bg-saffron/15 text-saffron border border-saffron/35">
                  <Clock data-icon="inline-start" />
                  Retrait : {order.pickup_eta}
                </Badge>
              </div>
            </div>

            {/* Receipt Details — flat hierarchy without nested boxes */}
            <Card className="border-border bg-card">
              <CardHeader>
                <CardTitle className="font-display text-xl font-extrabold uppercase">
                  Récapitulatif de votre commande
                </CardTitle>
                <CardDescription className="font-mono text-xs text-muted-foreground">
                  Réf : {order.reference}
                  {order.yengapay_operator ? ` • ${order.yengapay_operator}` : ""}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <div className="flex flex-col gap-2">
                  {order.items_json.map((line) => (
                    <div
                      key={line.id}
                      className="flex items-center justify-between text-sm"
                    >
                      <span>
                        <strong className="font-display text-base font-extrabold text-saffron tabular-nums">
                          {line.qty}×
                        </strong>{" "}
                        {line.name}
                      </span>
                      <span className="font-display text-base font-bold tabular-nums">
                        {formatFcfa(line.line_total_fcfa)}
                      </span>
                    </div>
                  ))}
                </div>
                {order.notes && (
                  <>
                    <Separator className="bg-border" />
                    <div className="flex items-start justify-between gap-3 text-xs">
                      <span className="font-semibold text-muted-foreground">
                        Précision cuisine
                      </span>
                      <span className="text-right text-saffron">{order.notes}</span>
                    </div>
                  </>
                )}
                <Separator className="bg-border" />
                <div className="flex items-center justify-between text-sm font-bold">
                  <span>Total réglé</span>
                  <span className="font-display text-xl font-extrabold text-saffron tabular-nums">
                    {formatFcfa(order.total_fcfa)}
                  </span>
                </div>
              </CardContent>
              <CardFooter className="flex flex-col gap-2.5 sm:flex-row">
                <Button
                  nativeButton={false}
                  className="h-11 w-full bg-saffron font-display text-base font-extrabold uppercase text-[#140807] hover:bg-[#FFD433]"
                  render={
                    <a
                      href={restaurant.maps_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => {
                        if (isPlaceholderContact) {
                          e.preventDefault();
                          toast.info(
                            "Localisation de démonstration — configurez l'adresse Google Maps du stand dans Supabase."
                          );
                        }
                      }}
                    />
                  }
                >
                  <MapPin data-icon="inline-start" />
                  {isPlaceholderContact
                    ? "Itinéraire Chim Food (Démo)"
                    : "Itinéraire vers Chim Food"}
                </Button>
                {order.is_demo && (
                  <Button
                    variant="outline"
                    nativeButton={false}
                    className="h-11 w-full"
                    render={<Link href={`/${restaurant.slug}/caisse`} />}
                  >
                    Voir côté Caisse (Démo)
                  </Button>
                )}
              </CardFooter>
            </Card>

            {/* Merchant Pipeline Preview Alert — gated strictly to demo testing */}
            {order.is_demo && (
              <Alert className="border-border bg-card/85">
                <MessageSquare className="text-saffron" />
                <AlertTitle className="font-display text-base font-bold uppercase">
                  Aperçu pipeline vendeur (Démo)
                </AlertTitle>
                <AlertDescription className="mt-2 flex flex-col gap-2 text-xs text-muted-foreground">
                  <div className="flex items-center justify-between gap-2">
                    <span>Notification WhatsApp :</span>
                    <span className="font-semibold text-foreground">
                      {order.whatsapp_sent_at
                        ? "Envoyée au vendeur"
                        : flags.whatsappLive
                          ? `Échec (${order.whatsapp_error ?? "Erreur"})`
                          : "Prête (en attente de configuration WhatsApp)"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>Reversement vendeur (T+30 min) :</span>
                    <span className="font-display text-sm font-bold text-saffron tabular-nums">
                      {order.payout_status === "PAID_OUT"
                        ? `Reversé (${formatFcfa(order.merchant_net_fcfa)})`
                        : order.payout_status === "FAILED"
                          ? "Échec opérateur"
                          : countdownLabel || "Programmé (~30 min)"}
                    </span>
                  </div>

                  {order.payout_status === "SCHEDULED" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={testingPayout}
                      onClick={handleFastForwardPayout}
                      className="mt-1 h-9 w-full border-saffron/40 text-saffron hover:bg-saffron/10"
                    >
                      <Wallet data-icon="inline-start" />
                      {testingPayout
                        ? "Simulation du reversement…"
                        : "Tester le reversement T+30 min maintenant"}
                    </Button>
                  )}
                </AlertDescription>
              </Alert>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
