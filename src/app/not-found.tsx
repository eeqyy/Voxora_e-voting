import Link from 'next/link';
import { ArrowLeft, Compass } from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

export default function NotFoundPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-paper text-ink">
      <header className="scorebug-hud">
        <div className="container flex items-center justify-between gap-3 py-3">
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center gap-2.5 text-sm font-bold text-ink hover:text-accent"
          >
            <span className="flex h-9 w-10 items-center justify-center rounded-[9px] border border-rule bg-white text-[#014AAD]">
              <BrandLogo className="h-5 w-auto" />
            </span>
            <span className="font-chunky font-extrabold">Garuda Arena</span>
          </Link>
          <nav aria-label="Preferensi tampilan">
            <ThemeToggle compact />
          </nav>
        </div>
      </header>

      <main className="container flex flex-1 items-center justify-center py-12">
        <div className="card max-w-lg space-y-4 p-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-[12px] bg-accent-soft text-accent">
            <Compass className="h-7 w-7" aria-hidden="true" />
          </div>
          <p className="figure text-xs font-extrabold tracking-wide text-accent">
            KODE 404 · HALAMAN TIDAK DITEMUKAN
          </p>
          <h1 className="text-2xl font-extrabold text-ink sm:text-3xl">
            Event atau Halaman Tidak Tersedia
          </h1>
          <p className="text-sm leading-relaxed text-ink-2">
            Tautan event mungkin belum diaktifkan oleh panitia atau alamat URL yang Anda
            tuju sudah berubah.
          </p>
          <div className="pt-2">
            <Link href="/" className="btn btn--primary">
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Kembali ke Portal Utama</span>
            </Link>
          </div>
        </div>
      </main>

      <footer className="border-t border-rule bg-plate py-4">
        <div className="container text-center text-xs text-muted">
          Garuda Arena LKBB · Portal E-Voting &amp; Penilaian Juri Paskibra
        </div>
      </footer>
    </div>
  );
}
