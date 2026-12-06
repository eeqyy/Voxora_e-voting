import Link from 'next/link';
import { Calendar, Lock, MonitorPlay, ShieldCheck, Vote } from 'lucide-react';
import { fetchActivePublicEvents } from '@/lib/public-event-data';
import { computeVotingCountdown, formatRupiah } from '@/lib/voting-display';

export const dynamic = 'force-dynamic';

function formatScheduleLabel(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '-';
  }
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export default async function HomePage() {
  const events = await fetchActivePublicEvents();
  const nowMs = Date.now();

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className="border-b-[3px] border-ink bg-paper-2">
        <div className="container flex flex-wrap items-center justify-between gap-4 py-4">
          <div className="min-w-0">
            <p className="text-sm font-medium text-ink-2">
              Portal Resmi E-Voting Lomba Paskibra
            </p>
            <h1 className="mt-1 text-2xl text-ink sm:text-3xl">
              Arena Suara LKBB
            </h1>
          </div>

          <nav aria-label="Navigasi utama" className="flex items-center gap-3">
            <Link
              href="/admin/scoring"
              className="btn btn--secondary min-h-[44px] px-4 py-2 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
            >
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Panel Panitia</span>
            </Link>
          </nav>
        </div>
      </header>

      <main className="container py-8 md:py-12">
        <section aria-labelledby="active-events-heading">
          <div className="border-t-[3px] border-ink pt-4 pb-6">
            <h2 id="active-events-heading" className="text-xl text-ink">
              Daftar Event Aktif
            </h2>
            <p className="mt-1 text-base text-ink-2">
              Pilih event untuk memberi suara atau membuka layar panggung.
            </p>
          </div>

          {events.length === 0 ? (
            <div className="card p-6 md:p-8">
              <div className="flex items-start gap-3">
                <Calendar className="mt-1 h-5 w-5 shrink-0 text-ink-2" aria-hidden="true" />
                <div>
                  <h3 className="text-lg text-ink">Belum Ada Event Publik Aktif</h3>
                  <p className="mt-2 text-base text-ink-2">
                    Panitia belum mengaktifkan jadwal voting publik. Silakan kembali
                    sesaat lagi atau masuk ke panel panitia untuk konfigurasi event.
                  </p>
                  <div className="mt-5">
                    <Link
                      href="/admin/login"
                      className="btn btn--primary min-h-[44px] focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                    >
                      Masuk Admin
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {events.map((event) => {
                const countdown = computeVotingCountdown(
                  nowMs,
                  event.votingStartAt,
                  event.votingEndAt
                );
                const statusLabel =
                  countdown.phase === 'OPEN'
                    ? 'Voting Dibuka'
                    : countdown.phase === 'NOT_STARTED'
                      ? 'Segera Dibuka'
                      : 'Voting Ditutup';

                return (
                  <article key={event.id} className="card flex flex-col justify-between p-6">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-3">
                        <span className="inline-flex min-h-[28px] items-center border-2 border-ink bg-paper-2 px-2.5 py-0.5 text-sm font-medium text-ink">
                          {statusLabel}
                        </span>
                        {event.isFrozen ? (
                          <span className="inline-flex min-h-[28px] items-center gap-1.5 border-2 border-ink bg-paper px-2.5 py-0.5 text-sm font-medium text-ink">
                            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Hasil Dibekukan</span>
                          </span>
                        ) : null}
                      </div>

                      <h3 className="mt-4 text-xl text-ink">{event.name}</h3>

                      <dl className="mt-4 space-y-2 border-t border-rule pt-3 text-sm text-ink-2">
                        <div className="flex items-center justify-between gap-4">
                          <dt className="font-medium">Mulai</dt>
                          <dd className="figure text-ink">
                            {formatScheduleLabel(event.votingStartAt)}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <dt className="font-medium">Selesai</dt>
                          <dd className="figure text-ink">
                            {formatScheduleLabel(event.votingEndAt)}
                          </dd>
                        </div>
                        <div className="flex items-center justify-between gap-4">
                          <dt className="font-medium">Dukungan QRIS</dt>
                          <dd className="figure text-ink">
                            {event.paidVoteEnabled
                              ? `${formatRupiah(event.votePrice)} / suara`
                              : 'Tidak aktif'}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="mt-6 flex flex-wrap gap-3 border-t border-rule pt-4">
                      <Link
                        href={`/e/${event.slug}`}
                        className="btn btn--primary flex-1 min-h-[44px] px-4 py-2.5 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                      >
                        <Vote className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Buka Voting</span>
                      </Link>
                      <Link
                        href={`/leaderboard/${event.slug}`}
                        className="btn btn--secondary flex-1 min-h-[44px] px-4 py-2.5 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
                      >
                        <MonitorPlay className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>Layar Panggung</span>
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
