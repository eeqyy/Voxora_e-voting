import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowLeft, CheckCircle2, ShieldCheck } from 'lucide-react';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { requireAdminUser } from '@/lib/auth/admin-guard';
import { sanitizeRedirectPath } from '@/lib/auth/redirect';
import { AdminLoginForm } from '@/components/admin/AdminLoginForm';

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
    <div className="flex min-h-dvh flex-col bg-paper text-ink">
      <header className="scorebug-hud">
        <div className="container flex items-center justify-between gap-3 py-3">
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center gap-2.5 text-sm font-bold text-ink hover:text-accent"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Kembali ke Portal Voting</span>
          </Link>
          <nav aria-label="Preferensi tampilan">
            <ThemeToggle />
          </nav>
        </div>
      </header>

      <main className="container flex flex-1 items-center justify-center py-8 md:py-12">
        <div className="grid w-full max-w-4xl grid-cols-1 overflow-hidden rounded-[18px] border border-rule bg-plate shadow-xl lg:grid-cols-12">
          {/* Left Broadcast Briefing Panel */}
          <div className="arena-hero flex flex-col justify-between p-6 sm:p-8 lg:col-span-5">
            <div className="space-y-4">
              <span className="inline-flex items-center gap-2 rounded-[6px] border border-white/20 bg-white/10 px-2.5 py-1 text-xs font-semibold text-[#FDE68A]">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Otorisasi Panitia &amp; Juri</span>
              </span>

              <h2 className="text-2xl font-extrabold leading-tight text-white sm:text-3xl">
                Ruang Kendali Garuda Arena LKBB
              </h2>

              <p className="text-sm leading-relaxed text-blue-100">
                Akses khusus untuk koordinator lomba, pendamping juri lapangan, dan meja
                rekapitulasi berita acara.
              </p>
            </div>

            <ul className="mt-8 space-y-2.5 border-t border-white/15 pt-5 text-xs text-blue-100">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#34D399]" aria-hidden="true" />
                <span>Input skor Juri 1 sampai Juri 4 beserta penyimpanan draft lokal</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#34D399]" aria-hidden="true" />
                <span>Kontrol Mode Freeze layar panggung &amp; kunci finalisasi nilai</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#34D399]" aria-hidden="true" />
                <span>Ekspor Berita Acara resmi PDF &amp; Excel per jenjang SMP/SMA</span>
              </li>
            </ul>
          </div>

          {/* Right Form Panel */}
          <section
            className="p-6 sm:p-8 lg:col-span-7"
            aria-labelledby="admin-login-heading"
          >
            <div className="border-b border-rule pb-4">
              <p className="text-xs font-bold tracking-wide text-accent">
                Panel Panitia dan Pendamping Juri
              </p>
              <h1
                id="admin-login-heading"
                className="mt-1 text-2xl font-extrabold text-ink sm:text-3xl"
              >
                Masuk Dashboard Admin
              </h1>
              <p className="mt-1.5 text-sm text-ink-2">
                Gunakan akun admin yang terdaftar di panitia untuk mengelola penilaian juri
                dan kontrol event.
              </p>
            </div>

            <AdminLoginForm nextPath={nextPath} initialError={initialError} />
          </section>
        </div>
      </main>

      <footer className="border-t border-rule bg-plate py-4">
        <div className="container flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <span>Garuda Arena LKBB · Akses Terproteksi RLS &amp; Audit Log</span>
          <Link href="/" className="font-semibold text-ink-2 hover:text-accent">
            Halaman Voting Publik
          </Link>
        </div>
      </footer>
    </div>
  );
}
