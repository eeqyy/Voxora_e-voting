import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireAdminUser } from '@/lib/auth/admin-guard';
import { sanitizeRedirectPath } from '@/lib/auth/redirect';
import { AdminLoginForm } from './AdminLoginForm';

export const dynamic = 'force-dynamic';

interface AdminLoginPageProps {
  searchParams: Promise<{
    next?: string;
    error?: string;
  }>;
}

const ERROR_MESSAGES: Record<string, string> = {
  unauthorized:
    'Akun yang sedang masuk tidak terdaftar sebagai panitia di admin_users.',
  oauth_failed: 'Proses autentikasi gagal. Silakan masuk dengan akun admin terdaftar.',
  missing_code: 'Sesi login tidak lengkap. Silakan ulangi proses masuk.',
};

export default async function AdminLoginPage({ searchParams }: AdminLoginPageProps) {
  const params = await searchParams;
  const nextPath = sanitizeRedirectPath(params.next, '/admin');

  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const existingAdmin = await requireAdminUser();
    if (existingAdmin) {
      redirect(nextPath);
    }
  }

  const initialError = params.error
    ? ERROR_MESSAGES[params.error] ?? 'Sesi tidak valid. Silakan masuk kembali.'
    : null;

  return (
    <main className="min-h-dvh bg-paper px-4 py-8 text-ink flex items-center justify-center">
      <div className="w-full max-w-md">
        <section className="card p-6 md:p-8" aria-labelledby="admin-login-heading">
          <div className="border-b-2 border-ink pb-4">
            <p className="text-sm font-medium text-ink-2">
              Panel Panitia dan Pendamping Juri
            </p>
            <h1 id="admin-login-heading" className="mt-1 text-2xl text-ink">
              Masuk Dashboard Admin
            </h1>
            <p className="mt-2 text-sm text-ink-2">
              Gunakan akun admin yang terdaftar di panitia untuk mengelola penilaian juri
              dan kontrol event.
            </p>
          </div>

          <AdminLoginForm nextPath={nextPath} initialError={initialError} />

          <div className="mt-6 border-t border-rule pt-4">
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center text-sm font-medium text-ink-2 underline underline-offset-4 hover:text-ink focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
            >
              Kembali ke halaman voting publik
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
