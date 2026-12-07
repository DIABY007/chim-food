export type PayoutMethod =
  | "ORANGE_MONEY"
  | "MOOV_MONEY"
  | "SANK_MONEY"
  | "TELECEL_MONEY";

export type PaymentStatus = "PENDING" | "PAID" | "FAILED";

export type PayoutStatus =
  | "NONE"
  | "SCHEDULED"
  | "PROCESSING"
  | "PAID_OUT"
  | "FAILED";

export interface Restaurant {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  phone: string;
  whatsapp_number: string;
  maps_url: string;
  is_open: boolean;
  client_fee_fcfa: number;
  payout_method: PayoutMethod;
  payout_phone: string;
  created_at?: string;
  updated_at?: string;
}

export interface MenuItem {
  id: string;
  restaurant_id: string;
  slug: string;
  name: string;
  description: string;
  price_fcfa: number;
  image_url: string;
  badge: string | null;
  is_available: boolean;
  sort_order: number;
}

export interface OrderItemLine {
  id: string;
  slug: string;
  name: string;
  qty: number;
  unit_price_fcfa: number;
  line_total_fcfa: number;
}

export interface Order {
  id: string;
  reference: string;
  order_number: string;
  restaurant_id: string;
  customer_name: string;
  customer_phone: string;
  pickup_eta: string;
  items_json: OrderItemLine[];
  notes: string | null;
  subtotal_fcfa: number;
  fee_fcfa: number;
  total_fcfa: number;
  merchant_net_fcfa: number;
  payment_status: PaymentStatus;
  yengapay_intent_id: string | null;
  yengapay_trans_id: string | null;
  yengapay_operator: string | null;
  paid_at: string | null;
  payout_due_at: string | null;
  payout_status: PayoutStatus;
  payout_id: string | null;
  whatsapp_sent_at: string | null;
  whatsapp_error: string | null;
  is_demo: boolean;
  created_at: string;
}

export interface PayoutRecord {
  id: string;
  restaurant_id: string;
  order_ids: string[];
  amount_fcfa: number;
  fees_fcfa: number;
  dest_number: string;
  payment_method: string;
  yengapay_payout_id: string | null;
  status: "PENDING" | "SUCCESS" | "FAILED";
  error_message: string | null;
  is_demo: boolean;
  created_at: string;
  processed_at: string | null;
}

export interface IntegrationFlags {
  supabaseSchemaReady: boolean;
  yengapayLive: boolean;
  whatsappLive: boolean;
  demoMode: boolean;
}
