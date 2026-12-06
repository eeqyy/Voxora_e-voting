import { NextResponse } from 'next/server';
import { sanitizeRedirectPath } from '@/lib/auth/redirect';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { createServerSupabase } from '@/lib/supabase/server';

function getErrorRedirectPath(nextPath: string, reason: string): string {
  if (nextPath.startsWith('/admin')) {
    return `/admin/login?error=${encodeURIComponent(reason)}`;
  }
  return `/?auth_error=${encodeURIComponent(reason)}`;
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get('code');
  const nextPath = sanitizeRedirectPath(requestUrl.searchParams.get('next'), '/');

  if (!code) {
    return NextResponse.redirect(
      new URL(getErrorRedirectPath(nextPath, 'missing_code'), requestUrl.origin)
    );
  }

  const supabase = await createServerSupabase();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.user) {
    return NextResponse.redirect(
      new URL(getErrorRedirectPath(nextPath, 'oauth_failed'), requestUrl.origin)
    );
  }

  const email = data.user.email ?? `${data.user.id}@users.local`;
  const metadata = data.user.user_metadata as Record<string, unknown> | undefined;
  const fullName =
    (typeof metadata?.full_name === 'string' && metadata.full_name.trim()) ||
    (typeof metadata?.name === 'string' && metadata.name.trim()) ||
    email.split('@')[0] ||
    'Pemilih';

  const adminSupabase = createAdminSupabase();
  const { error: upsertError } = await adminSupabase.from('users').upsert(
    {
      id: data.user.id,
      email,
      full_name: fullName,
    },
    { onConflict: 'id' }
  );

  if (upsertError) {
    console.error('Failed to sync voter profile during OAuth callback:', upsertError);
    return NextResponse.redirect(
      new URL(getErrorRedirectPath(nextPath, 'profile_sync_failed'), requestUrl.origin)
    );
  }

  return NextResponse.redirect(new URL(nextPath, requestUrl.origin));
}
