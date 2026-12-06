import crypto from 'node:crypto';
import { getServerEnv } from '@/lib/env';
import type {
  CreateQrisChargeInput,
  CreateQrisChargeResult,
  QrisPaymentAdapter,
  QrisWebhookPayload,
} from '@/lib/payments/qris-adapter';

export interface MidtransQrisAdapterOptions {
  serverKey: string;
  isProduction: boolean;
  fetchFn?: typeof fetch;
}

interface MidtransChargeAction {
  name?: string;
  method?: string;
  url?: string;
}

interface MidtransChargeResponse {
  status_code?: string;
  status_message?: string;
  transaction_id?: string;
  order_id?: string;
  qr_string?: string;
  actions?: MidtransChargeAction[];
}

const SHA512_HEX_PATTERN = /^[0-9a-fA-F]{128}$/;

/**
 * Midtrans Core API QRIS adapter implementing charge creation and SHA-512 webhook verification.
 */
export class MidtransQrisAdapter implements QrisPaymentAdapter {
  private readonly serverKey: string;
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;

  constructor(options: MidtransQrisAdapterOptions) {
    if (!options.serverKey) {
      throw new Error('Midtrans serverKey is required');
    }
    this.serverKey = options.serverKey;
    this.baseUrl = options.isProduction
      ? 'https://api.midtrans.com'
      : 'https://api.sandbox.midtrans.com';
    this.fetchFn = options.fetchFn ?? fetch;
  }

  /**
   * Verifies Midtrans SHA-512 signature: SHA512(order_id + status_code + gross_amount + serverKey).
   */
  verifyWebhookSignature(payload: QrisWebhookPayload): boolean {
    if (
      !payload ||
      typeof payload.order_id !== 'string' ||
      payload.order_id.length === 0 ||
      typeof payload.status_code !== 'string' ||
      payload.status_code.length === 0 ||
      typeof payload.signature_key !== 'string' ||
      !SHA512_HEX_PATTERN.test(payload.signature_key) ||
      (typeof payload.gross_amount !== 'string' &&
        typeof payload.gross_amount !== 'number')
    ) {
      return false;
    }

    const grossAmountStr = String(payload.gross_amount);
    if (grossAmountStr.length === 0) {
      return false;
    }

    const rawSignatureInput = `${payload.order_id}${payload.status_code}${grossAmountStr}${this.serverKey}`;
    const expectedHex = crypto
      .createHash('sha512')
      .update(rawSignatureInput)
      .digest('hex');

    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const actualBuf = Buffer.from(payload.signature_key.toLowerCase(), 'hex');

    if (expectedBuf.length !== actualBuf.length) {
      return false;
    }

    return crypto.timingSafeEqual(expectedBuf, actualBuf);
  }

  /**
   * Creates a QRIS charge on Midtrans Core API `/v2/charge` and returns QR string and image URL.
   */
  async createQrisCharge(
    input: CreateQrisChargeInput
  ): Promise<CreateQrisChargeResult> {
    const remainingMinutes = Math.max(
      1,
      Math.min(15, Math.floor((input.expiresAt.getTime() - Date.now()) / 60_000))
    );

    const requestBody: Record<string, unknown> = {
      payment_type: 'qris',
      transaction_details: {
        order_id: input.orderId,
        gross_amount: input.amount,
      },
      custom_expiry: {
        expiry_duration: remainingMinutes,
        unit: 'minute',
      },
    };

    if (input.customerName) {
      requestBody.customer_details = {
        first_name: input.customerName,
      };
    }

    if (input.itemName) {
      requestBody.item_details = [
        {
          id: input.orderId,
          price: input.amount,
          quantity: 1,
          name: input.itemName.slice(0, 50),
        },
      ];
    }

    const authToken = Buffer.from(`${this.serverKey}:`).toString('base64');
    const response = await this.fetchFn(`${this.baseUrl}/v2/charge`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Basic ${authToken}`,
      },
      body: JSON.stringify(requestBody),
    });

    const data = (await response.json()) as MidtransChargeResponse;
    const statusCode = data.status_code ?? String(response.status);

    if (!response.ok || (statusCode !== '200' && statusCode !== '201')) {
      throw new Error(
        `Midtrans QRIS charge failed (${statusCode}): ${data.status_message ?? response.statusText}`
      );
    }

    const qrActionUrl =
      data.actions?.find((action) => action.name === 'generate-qr-code')?.url ??
      null;

    return {
      orderId: data.order_id ?? input.orderId,
      transactionId: data.transaction_id ?? null,
      qrisPayload: data.qr_string ?? null,
      qrisUrl: qrActionUrl,
      raw: data,
    };
  }
}

/**
 * Instantiates `MidtransQrisAdapter` from validated server environment variables.
 */
export function createMidtransQrisAdapter(): MidtransQrisAdapter {
  const env = getServerEnv();
  return new MidtransQrisAdapter({
    serverKey: env.midtransServerKey,
    isProduction: env.midtransIsProduction,
  });
}
