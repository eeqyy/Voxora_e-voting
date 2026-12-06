import crypto from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MidtransQrisAdapter } from '@/lib/payments/midtrans-qris';
import { checkRateLimit, resetRateLimitStore } from '@/lib/rate-limit';

function signMidtrans(
  orderId: string,
  statusCode: string,
  grossAmount: string,
  serverKey: string
): string {
  return crypto
    .createHash('sha512')
    .update(`${orderId}${statusCode}${grossAmount}${serverKey}`)
    .digest('hex');
}

describe('MidtransQrisAdapter', () => {
  const serverKey = 'SB-Mid-server-test-secret-key';

  describe('verifyWebhookSignature', () => {
    it('accepts a valid SHA-512 Midtrans webhook signature', () => {
      const adapter = new MidtransQrisAdapter({ serverKey, isProduction: false });
      const signature = signMidtrans('QRIS-ORDER-001', '200', '10000.00', serverKey);

      expect(
        adapter.verifyWebhookSignature({
          order_id: 'QRIS-ORDER-001',
          status_code: '200',
          gross_amount: '10000.00',
          signature_key: signature,
          transaction_status: 'settlement',
        })
      ).toBe(true);
    });

    it('rejects a modified payload or tampered signature', () => {
      const adapter = new MidtransQrisAdapter({ serverKey, isProduction: false });
      const validSig = signMidtrans('QRIS-ORDER-001', '200', '10000.00', serverKey);

      expect(
        adapter.verifyWebhookSignature({
          order_id: 'QRIS-ORDER-001',
          status_code: '200',
          gross_amount: '2000.00',
          signature_key: validSig,
        })
      ).toBe(false);

      expect(
        adapter.verifyWebhookSignature({
          order_id: 'QRIS-ORDER-001',
          status_code: '200',
          gross_amount: '10000.00',
          signature_key: 'not-valid-hex',
        })
      ).toBe(false);

      expect(
        adapter.verifyWebhookSignature({
          order_id: 'QRIS-ORDER-001',
          status_code: '200',
          gross_amount: '10000.00',
          signature_key: validSig.slice(0, 64),
        })
      ).toBe(false);
    });
  });

  describe('createQrisCharge', () => {
    it('posts to Midtrans sandbox /v2/charge with Basic auth and extracts QR string and URL', async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            status_code: '201',
            transaction_id: 'midtrans-tx-1',
            order_id: 'QRIS-ORDER-123',
            qr_string: '00020101021226680016ID.CO.QRIS',
            actions: [
              {
                name: 'generate-qr-code',
                method: 'GET',
                url: 'https://api.sandbox.midtrans.com/v2/qris/midtrans-tx-1/qr-code',
              },
            ],
          }),
          { status: 201, headers: { 'content-type': 'application/json' } }
        )
      );

      const adapter = new MidtransQrisAdapter({
        serverKey,
        isProduction: false,
        fetchFn: mockFetch,
      });

      const expiresAt = new Date(Date.now() + 10 * 60_000);
      const result = await adapter.createQrisCharge({
        orderId: 'QRIS-ORDER-123',
        amount: 10000,
        expiresAt,
        customerName: 'Alumni SMAN 1',
      });

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://api.sandbox.midtrans.com/v2/charge');
      expect(init.method).toBe('POST');
      expect((init.headers as Record<string, string>).Authorization).toBe(
        `Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`
      );

      const body = JSON.parse(String(init.body));
      expect(body.payment_type).toBe('qris');
      expect(body.transaction_details).toEqual({
        order_id: 'QRIS-ORDER-123',
        gross_amount: 10000,
      });

      expect(result).toMatchObject({
        orderId: 'QRIS-ORDER-123',
        qrisPayload: '00020101021226680016ID.CO.QRIS',
        qrisUrl: 'https://api.sandbox.midtrans.com/v2/qris/midtrans-tx-1/qr-code',
      });
    });

    it('uses Midtrans production endpoint when isProduction is true', async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            status_code: '201',
            order_id: 'QRIS-PROD-1',
            qr_string: '000201PROD',
            actions: [],
          }),
          { status: 201, headers: { 'content-type': 'application/json' } }
        )
      );

      const adapter = new MidtransQrisAdapter({
        serverKey,
        isProduction: true,
        fetchFn: mockFetch,
      });

      await adapter.createQrisCharge({
        orderId: 'QRIS-PROD-1',
        amount: 4000,
        expiresAt: new Date(Date.now() + 5 * 60_000),
      });

      expect(mockFetch.mock.calls[0][0]).toBe('https://api.midtrans.com/v2/charge');
    });

    it('throws when Midtrans returns an error status', async () => {
      const mockFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ status_code: '400', status_message: 'Bad request' }),
          { status: 400, headers: { 'content-type': 'application/json' } }
        )
      );

      const adapter = new MidtransQrisAdapter({
        serverKey,
        isProduction: false,
        fetchFn: mockFetch,
      });

      await expect(
        adapter.createQrisCharge({
          orderId: 'QRIS-ERR-1',
          amount: 2000,
          expiresAt: new Date(Date.now() + 5 * 60_000),
        })
      ).rejects.toThrow();
    });
  });
});

describe('checkRateLimit', () => {
  beforeEach(() => {
    resetRateLimitStore();
  });

  it('allows requests up to the limit and blocks subsequent ones within windowMs', () => {
    const first = checkRateLimit('ip:1.2.3.4', 2, 60_000);
    const second = checkRateLimit('ip:1.2.3.4', 2, 60_000);
    const third = checkRateLimit('ip:1.2.3.4', 2, 60_000);

    expect(first.allowed).toBe(true);
    expect(first.remaining).toBe(1);
    expect(second.allowed).toBe(true);
    expect(second.remaining).toBe(0);
    expect(third.allowed).toBe(false);
    expect(third.remaining).toBe(0);
    expect(third.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });
});
