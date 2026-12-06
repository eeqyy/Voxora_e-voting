import { createAdminSupabase } from '@/lib/supabase/admin';
import { createServerSupabase } from '@/lib/supabase/server';
import type { AdminUser } from '@/types/domain';

export interface AuthIdentity {
  id: string;
  email?: string | null;
}

export type AdminRecord = Pick<AdminUser, 'user_id' | 'email' | 'display_name'>;

export type LookupAdminFn = (userId: string) => Promise<AdminRecord | null>;

export interface VerifiedAdminUser {
  userId: string;
  email: string;
  displayName: string;
}

/**
 * Pure verification helper that maps an authenticated Supabase user to an admin_users record.
 */
export async function verifyAdminAccess(
  user: AuthIdentity | null | undefined,
  lookupAdminFn: LookupAdminFn
): Promise<VerifiedAdminUser | null> {
  if (!user?.id) {
    return null;
  }

  const admin = await lookupAdminFn(user.id);
  if (!admin) {
    return null;
  }

  return {
    userId: admin.user_id,
    email: admin.email,
    displayName: admin.display_name,
  };
}

/**
 * Verifies the caller's Supabase JWT on the server via getUser() and checks admin_users via service_role.
 */
export async function requireAdminUser(): Promise<VerifiedAdminUser | null> {
  const supabase = await createServerSupabase();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return null;
  }

  return verifyAdminAccess(user, async (userId) => {
    const adminSupabase = createAdminSupabase();
    const { data, error: adminError } = await adminSupabase
      .from('admin_users')
      .select('user_id, email, display_name')
      .eq('user_id', userId)
      .maybeSingle();

    if (adminError || !data) {
      return null;
    }

    return data;
  });
}
