export interface CreateQrisChargeInput {
  orderId: string;
  amount: number;
  expiresAt: Date;
  itemName?: string;
  customerName?: string | null;
}

export interface CreateQrisChargeResult {
  orderId: string;
  transactionId?: string | null;
  qrisPayload: string | null;
  qrisUrl: string | null;
  raw?: unknown;
}

export interface QrisWebhookPayload {
  order_id: string;
  status_code: string;
  gross_amount: string | number;
  signature_key: string;
  transaction_status?: string;
  fraud_status?: string;
  [key: string]: unknown;
}

export interface QrisPaymentAdapter {
  createQrisCharge(input: CreateQrisChargeInput): Promise<CreateQrisChargeResult>;
  verifyWebhookSignature(payload: QrisWebhookPayload): boolean;
}
