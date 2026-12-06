import { describe, it, expect } from 'vitest';
import { parseServerEnv } from '@/lib/env';

describe('parseServerEnv', () => {
  it('throws descriptive error when required Supabase or Midtrans keys are missing', () => {
    expect(() => parseServerEnv({})).toThrow(/SUPABASE_SERVICE_ROLE_KEY|NEXT_PUBLIC_SUPABASE_URL/);
  });

  it('parses valid environment config with boolean midtrans flag', () => {
    const env = parseServerEnv({
      NEXT_PUBLIC_SUPABASE_URL: 'https://demo.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
      SUPABASE_SERVICE_ROLE_KEY: 'service-key',
      MIDTRANS_SERVER_KEY: 'SB-Mid-server-123',
      MIDTRANS_CLIENT_KEY: 'SB-Mid-client-123',
      MIDTRANS_IS_PRODUCTION: 'false',
      NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
    });
    expect(env.midtransIsProduction).toBe(false);
  });
});
