'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  QrCode,
  ReceiptText,
  Sparkles,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type {
  PublicContingent,
  PublicEventSummary,
  PublicVoteCategory,
  VoterUserInfo,
} from '@/lib/public-event-data';
import { evaluateQrisCreationWindow } from '@/lib/voting';
import {
  formatCountdownDuration,
  formatDisplayNumber,
  formatRupiah,
} from '@/lib/voting-display';
import type { LocalPaidReceiptItem } from './DigitalReceiptModal';

type VoteMode = 'free' | 'qris';

interface QrisOrderState {
  orderId: string;
  eventId: string;
  voteCategoryId: string;
  contingentId: string;
  voteQuantity: number;
  amount: number;
  status: 'PENDING' | 'PAID' | 'EXPIRED' | 'FAILED' | 'LATE_PAID';
  qrisPayload: string | null;
  qrisUrl: string | null;
  paidAt: string | null;
  expiresAt: string;
}

export interface VoteBottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  event: PublicEventSummary;
  category: PublicVoteCategory | null;
  contingent: PublicContingent | null;
  user: VoterUserInfo | null;
  hasUsedFreeVoteInCategory: boolean;
  isVotingOpen: boolean;
  votingStatusMessage: string | null;
  onLoginWithGoogle: () => void;
  onVoteSuccess: (result: {
    mode: 'free' | 'qris';
    categoryId: string;
    paidReceipt?: LocalPaidReceiptItem;
  }) => void;
  onOpenReceipt: () => void;
}

const QUICK_QUANTITIES = [1, 5, 10, 25] as const;

function parseStrictVoteQuantity(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
    return null;
  }
  return parsed;
}

export function VoteBottomSheet({
  isOpen,
  onClose,
  event,
  category,
  contingent,
  user,
  hasUsedFreeVoteInCategory,
  isVotingOpen,
  votingStatusMessage,
  onLoginWithGoogle,
  onVoteSuccess,
  onOpenReceipt,
}: VoteBottomSheetProps) {
  const [mode, setMode] = useState<VoteMode>('free');
  const [freeSubmitting, setFreeSubmitting] = useState(false);
  const [freeSuccess, setFreeSuccess] = useState(false);
  const [freeError, setFreeError] = useState<string | null>(null);

  const [quantityInput, setQuantityInput] = useState<string>('1');
  const [voterName, setVoterName] = useState<string>('');
  const [supportMessage, setSupportMessage] = useState<string>('');
  const [qrisSubmitting, setQrisSubmitting] = useState(false);
  const [qrisError, setQrisError] = useState<string | null>(null);
  const [qrisOrder, setQrisOrder] = useState<QrisOrderState | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [notifiedPaidOrderId, setNotifiedPaidOrderId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    setNowMs(Date.now());
    setFreeSubmitting(false);
    setFreeSuccess(false);
    setFreeError(null);
    setQrisError(null);
    setQrisSubmitting(false);
    setQrisOrder(null);
    setNotifiedPaidOrderId(null);
    setQuantityInput('1');
    setMode(event.freeVoteEnabled ? 'free' : 'qris');
  }, [isOpen, contingent?.id, category?.id, event.freeVoteEnabled]);

  const qrisOrderId = qrisOrder?.orderId ?? null;
  const qrisOrderStatus = qrisOrder?.status ?? null;

  useEffect(() => {
    if (!isOpen || !qrisOrderId || qrisOrderStatus !== 'PENDING') {
      return;
    }

    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isOpen, qrisOrderId, qrisOrderStatus]);

  useEffect(() => {
    if (!isOpen || !qrisOrderId || qrisOrderStatus !== 'PENDING') {
      return;
    }

    let cancelled = false;

    async function pollOrderStatus() {
      if (!qrisOrderId) return;
      try {
        const res = await fetch(
          `/api/votes/qris/${encodeURIComponent(qrisOrderId)}`,
          { cache: 'no-store' }
        );
        if (!res.ok) {
          return;
        }
        const latest = (await res.json()) as QrisOrderState;
        if (cancelled) return;
        setQrisOrder((prev) => (prev ? { ...prev, ...latest } : latest));
      } catch {
        // Ignore transient polling failures and try again next tick
      }
    }

    const interval = window.setInterval(pollOrderStatus, 2500);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [isOpen, qrisOrderId, qrisOrderStatus]);

  useEffect(() => {
    if (
      !qrisOrder ||
      qrisOrder.status !== 'PAID' ||
      notifiedPaidOrderId === qrisOrder.orderId
    ) {
      return;
    }

    setNotifiedPaidOrderId(qrisOrder.orderId);
    onVoteSuccess({
      mode: 'qris',
      categoryId: qrisOrder.voteCategoryId,
      paidReceipt: {
        orderId: qrisOrder.orderId,
        voteCategoryId: qrisOrder.voteCategoryId,
        contingentId: qrisOrder.contingentId,
        voteQuantity: qrisOrder.voteQuantity,
        amount: qrisOrder.amount,
        paidAt: qrisOrder.paidAt,
      },
    });
  }, [notifiedPaidOrderId, onVoteSuccess, qrisOrder]);

  if (!isOpen || !category || !contingent) {
    return null;
  }

  const qrisWindow = evaluateQrisCreationWindow(new Date(nowMs), {
    votingStartAt: event.votingStartAt,
    votingEndAt: event.votingEndAt,
    paidVoteEnabled: event.paidVoteEnabled,
  });

  const previewQty = parseStrictVoteQuantity(quantityInput);
  const totalPreviewRupiah =
    previewQty !== null ? previewQty * event.votePrice : null;

  function selectQuickQuantity(qty: number) {
    setQuantityInput(String(qty));
    setQrisError(null);
  }

  function handleCustomQuantityChange(rawValue: string) {
    setQuantityInput(rawValue);
    setQrisError(null);
  }

  async function handleFreeVoteSubmit() {
    if (!category || !contingent || freeSubmitting) return;
    setFreeSubmitting(true);
    setFreeError(null);

    try {
      const res = await fetch('/api/votes/free', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId: event.id,
          voteCategoryId: category.id,
          contingentId: contingent.id,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
      };

      if (!res.ok) {
        if (payload.code === 'ALREADY_VOTED') {
          onVoteSuccess({ mode: 'free', categoryId: category.id });
          throw new Error('Suara gratis Anda pada kategori ini sudah terpakai.');
        }
        throw new Error(payload.error || 'Gagal mengirim suara gratis.');
      }

      setFreeSuccess(true);
      onVoteSuccess({ mode: 'free', categoryId: category.id });
    } catch (err) {
      setFreeError((err as Error).message || 'Gagal mengirim suara gratis.');
    } finally {
      setFreeSubmitting(false);
    }
  }

  async function handleCreateQrisSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!category || !contingent || qrisSubmitting) return;

    const safeQty = parseStrictVoteQuantity(quantityInput);
    if (safeQty === null) {
      setQrisError('Jumlah suara harus berupa angka bulat antara 1 hingga 100.');
      return;
    }

    setQrisSubmitting(true);
    setQrisError(null);

    try {
      const res = await fetch('/api/votes/qris/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId: event.id,
          voteCategoryId: category.id,
          contingentId: contingent.id,
          voteQuantity: safeQty,
          voterName: voterName.trim() || null,
          supportMessage: supportMessage.trim() || null,
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as Partial<QrisOrderState> & {
        error?: string;
        code?: string;
      };

      if (!res.ok || !payload.orderId) {
        if (payload.code === 'CUTOFF_WINDOW') {
          throw new Error(
            'Pembuatan kode QRIS ditutup 2 menit sebelum waktu voting berakhir.'
          );
        }
        throw new Error(payload.error || 'Gagal membuat transaksi QRIS.');
      }

      setNowMs(Date.now());
      setQrisOrder(payload as QrisOrderState);
    } catch (err) {
      setQrisError((err as Error).message || 'Gagal membuat transaksi QRIS.');
    } finally {
      setQrisSubmitting(false);
    }
  }

  const orderExpiresMs = qrisOrder ? Date.parse(qrisOrder.expiresAt) : 0;
  const orderRemainingMs = qrisOrder ? Math.max(0, orderExpiresMs - nowMs) : 0;

  return (
    <div
      className="fixed inset-0 z-[400] flex items-end justify-center bg-ink/70 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vote-sheet-heading"
    >
      <div className="card flex max-h-[92dvh] w-full max-w-lg flex-col bg-plate text-ink">
        <div className="flex items-start justify-between gap-3 border-b-[3px] border-ink bg-paper-2 px-5 py-4">
          <div className="min-w-0">
            <p className="text-sm font-medium text-ink-2">
              {category.name} • {category.division}
            </p>
            <h2 id="vote-sheet-heading" className="mt-1 text-xl text-ink">
              {formatDisplayNumber(contingent.displayNumber)} {contingent.schoolName}
            </h2>
            {contingent.teamName ? (
              <p className="text-sm text-ink-2">{contingent.teamName}</p>
            ) : null}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel vote"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center border-2 border-ink bg-paper text-ink transition-colors duration-150 motion-reduce:transition-none hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-2 border-b-2 border-ink bg-paper-2">
          <button
            type="button"
            onClick={() => setMode('free')}
            className={`min-h-[44px] px-4 py-2.5 text-sm font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px ${
              mode === 'free'
                ? 'bg-accent text-accent-ink border-r-2 border-ink'
                : 'bg-paper-2 text-ink-2 border-r-2 border-ink hover:bg-paper-3'
            }`}
          >
            Suara Gratis
          </button>
          <button
            type="button"
            onClick={() => setMode('qris')}
            className={`min-h-[44px] px-4 py-2.5 text-sm font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px ${
              mode === 'qris'
                ? 'bg-accent text-accent-ink'
                : 'bg-paper-2 text-ink-2 hover:bg-paper-3'
            }`}
          >
            Dukungan QRIS
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5">
          {mode === 'free' ? (
            <div className="space-y-4">
              {!event.freeVoteEnabled ? (
                <div className="border-2 border-ink bg-paper-2 p-4 text-sm text-ink-2">
                  Voting gratis tidak diaktifkan pada event ini. Gunakan dukungan QRIS.
                </div>
              ) : !isVotingOpen ? (
                <div className="border-2 border-ink bg-paper-2 p-4 text-sm text-ink-2">
                  {votingStatusMessage || 'Voting saat ini sedang ditutup.'}
                </div>
              ) : !user ? (
                <div className="space-y-3 border-2 border-ink bg-paper-2 p-4">
                  <p className="text-sm text-ink-2">
                    Setiap akun Google berhak memberikan 1 suara gratis per kategori
                    lomba. Masuk terlebih dahulu untuk melanjutkan.
                  </p>
                  <button
                    type="button"
                    onClick={onLoginWithGoogle}
                    className="btn btn--primary min-h-[44px] w-full focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                  >
                    Masuk dengan Google
                  </button>
                </div>
              ) : freeSuccess ? (
                <div className="space-y-4 border-2 border-ink bg-paper-2 p-4">
                  <div className="flex items-start gap-2.5">
                    <CheckCircle2
                      className="mt-0.5 h-5 w-5 shrink-0 text-success"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-medium text-ink">
                        1 Suara Gratis Berhasil Tercatat
                      </p>
                      <p className="mt-1 text-sm text-ink-2">
                        Pilihan Anda untuk {contingent.schoolName} pada kategori{' '}
                        {category.name} sudah tersimpan.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={onOpenReceipt}
                      className="btn btn--secondary flex-1 min-h-[44px] focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
                    >
                      <ReceiptText className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Lihat Bukti Pilih</span>
                    </button>
                    {event.paidVoteEnabled ? (
                      <button
                        type="button"
                        onClick={() => setMode('qris')}
                        className="btn btn--primary flex-1 min-h-[44px] focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                      >
                        Tambah via QRIS
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : hasUsedFreeVoteInCategory ? (
                <div className="space-y-3 border-2 border-ink bg-paper-2 p-4">
                  <p className="font-medium text-ink">
                    Suara Gratis Sudah Terpakai. Tambah Suara via QRIS
                  </p>
                  <p className="text-sm text-ink-2">
                    Akun Anda ({user.email || user.fullName || 'Google'}) sudah
                    menggunakan jatah 1 suara gratis untuk kategori {category.name}.
                  </p>
                  {event.paidVoteEnabled ? (
                    <button
                      type="button"
                      onClick={() => setMode('qris')}
                      className="btn btn--primary min-h-[44px] w-full focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                    >
                      <QrCode className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Lanjut ke Dukungan QRIS</span>
                    </button>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="border-2 border-ink bg-paper-2 p-4 text-sm text-ink-2">
                    <p className="font-medium text-ink">
                      Masuk sebagai {user.fullName || user.email}
                    </p>
                    <p className="mt-1">
                      Anda akan mengirimkan 1 suara gratis untuk{' '}
                      <strong className="text-ink">{contingent.schoolName}</strong> pada
                      kategori <strong className="text-ink">{category.name}</strong>.
                    </p>
                  </div>

                  {freeError ? (
                    <div
                      role="alert"
                      className="border-2 border-ink bg-paper-2 p-3 text-sm text-error"
                    >
                      {freeError}
                    </div>
                  ) : null}

                  <button
                    type="button"
                    onClick={handleFreeVoteSubmit}
                    disabled={freeSubmitting}
                    className="btn btn--primary min-h-[44px] w-full disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                  >
                    <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {freeSubmitting ? 'Mengirim Suara...' : 'Kirim 1 Suara Gratis'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {qrisOrder ? (
                <div className="space-y-4">
                  {qrisOrder.status === 'PAID' ? (
                    <div className="space-y-4 border-2 border-ink bg-paper-2 p-4">
                      <div className="flex items-start gap-2.5">
                        <CheckCircle2
                          className="mt-0.5 h-5 w-5 shrink-0 text-success"
                          aria-hidden="true"
                        />
                        <div>
                          <p className="font-medium text-ink">
                            Pembayaran QRIS Diterima
                          </p>
                          <p className="mt-1 text-sm text-ink-2">
                            +{qrisOrder.voteQuantity} suara ({formatRupiah(qrisOrder.amount)})
                            untuk {contingent.schoolName} telah masuk klasemen.
                          </p>
                          <p className="figure mt-1 text-xs text-muted">
                            Order ID: {qrisOrder.orderId}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-3">
                        <button
                          type="button"
                          onClick={onOpenReceipt}
                          className="btn btn--primary flex-1 min-h-[44px] focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                        >
                          <ReceiptText className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>Lihat Bukti Pilih</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setQrisOrder(null)}
                          className="btn btn--secondary flex-1 min-h-[44px] focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
                        >
                          Dukung Lagi
                        </button>
                      </div>
                    </div>
                  ) : qrisOrder.status === 'LATE_PAID' ? (
                    <div className="space-y-3 border-2 border-ink bg-paper-2 p-4">
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle
                          className="mt-0.5 h-5 w-5 shrink-0 text-error"
                          aria-hidden="true"
                        />
                        <div>
                          <p className="font-medium text-ink">
                            Pembayaran Terlambat (LATE_PAID)
                          </p>
                          <p className="mt-1 text-sm text-ink-2">
                            Pembayaran diterima setelah voting berakhir. Transaksi{' '}
                            <span className="figure">{qrisOrder.orderId}</span> tidak
                            dihitung ke perolehan suara akhir.
                          </p>
                        </div>
                      </div>
                    </div>
                  ) : qrisOrder.status === 'EXPIRED' || qrisOrder.status === 'FAILED' ? (
                    <div className="space-y-3 border-2 border-ink bg-paper-2 p-4">
                      <p className="font-medium text-ink">
                        Transaksi {qrisOrder.status === 'EXPIRED' ? 'Kedaluwarsa' : 'Gagal'}
                      </p>
                      <p className="text-sm text-ink-2">
                        Kode QRIS <span className="figure">{qrisOrder.orderId}</span> tidak
                        dapat digunakan lagi.
                      </p>
                      <button
                        type="button"
                        onClick={() => setQrisOrder(null)}
                        className="btn btn--primary min-h-[44px] w-full focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                      >
                        Buat QRIS Baru
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-4 border-2 border-ink bg-paper-2 p-4">
                      <div className="flex items-center justify-between gap-2 border-b border-rule pb-2">
                        <span className="text-sm font-medium text-ink">
                          Scan Kode QRIS
                        </span>
                        <span className="figure text-sm font-medium text-ink">
                          Sisa {formatCountdownDuration(orderRemainingMs)}
                        </span>
                      </div>

                      <div className="flex flex-col items-center gap-3">
                        <div className="border-2 border-ink bg-[var(--color-plate-ink)] p-3 text-[var(--color-accent-ink)]">
                          <QRCodeSVG
                            value={
                              qrisOrder.qrisPayload ||
                              qrisOrder.qrisUrl ||
                              qrisOrder.orderId
                            }
                            size={196}
                            bgColor="transparent"
                            fgColor="currentColor"
                            level="M"
                          />
                        </div>

                        <div className="text-center">
                          <p className="figure text-lg font-medium text-ink">
                            {formatRupiah(qrisOrder.amount)} ({qrisOrder.voteQuantity}{' '}
                            suara)
                          </p>
                          <p className="figure mt-0.5 text-xs text-muted">
                            {qrisOrder.orderId}
                          </p>
                        </div>

                        {qrisOrder.qrisUrl ? (
                          <a
                            href={qrisOrder.qrisUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-ink underline underline-offset-4 hover:text-ink-2 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                          >
                            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>Buka Tautan QRIS Midtrans</span>
                          </a>
                        ) : null}
                      </div>

                      <p className="border-t border-rule pt-2 text-center text-xs text-ink-2">
                        Menunggu konfirmasi otomatis dari Midtrans…
                      </p>
                    </div>
                  )}
                </div>
              ) : !qrisWindow.allowed ? (
                <div className="border-2 border-ink bg-paper-2 p-4 text-sm text-ink-2">
                  {qrisWindow.reason === 'CUTOFF_WINDOW'
                    ? 'Pembuatan transaksi QRIS ditutup 2 menit sebelum waktu voting berakhir.'
                    : qrisWindow.reason === 'PAID_VOTE_DISABLED'
                      ? 'Dukungan suara QRIS tidak diaktifkan untuk event ini.'
                      : qrisWindow.reason === 'VOTING_NOT_STARTED'
                        ? 'Voting belum dibuka.'
                        : 'Waktu voting sudah berakhir.'}
                </div>
              ) : (
                <form onSubmit={handleCreateQrisSubmit} noValidate className="space-y-4">
                  <div>
                    <p className="text-sm font-medium text-ink">
                      Pilih Jumlah Suara ({formatRupiah(event.votePrice)} / suara)
                    </p>
                    <div className="mt-2 grid grid-cols-4 gap-2">
                      {QUICK_QUANTITIES.map((qty) => (
                        <button
                          key={qty}
                          type="button"
                          onClick={() => selectQuickQuantity(qty)}
                          className={`figure min-h-[44px] border-2 border-ink px-2 py-2 text-sm font-medium transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px ${
                            previewQty === qty
                              ? 'bg-accent text-accent-ink'
                              : 'bg-paper-2 text-ink hover:bg-paper-3'
                          }`}
                        >
                          +{qty}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="qris-custom-qty"
                      className="block text-sm font-medium text-ink"
                    >
                      Jumlah Kustom (1–100)
                    </label>
                    <input
                      id="qris-custom-qty"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={100}
                      value={quantityInput}
                      onChange={(e) => handleCustomQuantityChange(e.target.value)}
                      className="figure mt-1.5 min-h-[44px] w-full border-2 border-ink bg-paper-2 px-3 py-2 text-base text-ink focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="qris-voter-name"
                      className="block text-sm font-medium text-ink"
                    >
                      Nama Pendukung (opsional)
                    </label>
                    <input
                      id="qris-voter-name"
                      type="text"
                      maxLength={80}
                      placeholder="Alumni Angkatan 2022"
                      value={voterName}
                      onChange={(e) => setVoterName(e.target.value)}
                      className="mt-1.5 min-h-[44px] w-full border-2 border-ink bg-paper-2 px-3 py-2 text-base text-ink focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="qris-support-message"
                      className="block text-sm font-medium text-ink"
                    >
                      Pesan Dukungan Panggung (opsional)
                    </label>
                    <textarea
                      id="qris-support-message"
                      rows={2}
                      maxLength={200}
                      placeholder="Semangat tampil maksimal di lapangan!"
                      value={supportMessage}
                      onChange={(e) => setSupportMessage(e.target.value)}
                      className="mt-1.5 w-full border-2 border-ink bg-paper-2 px-3 py-2 text-base text-ink focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                    />
                  </div>

                  <div className="flex items-center justify-between border-2 border-ink bg-paper-2 px-4 py-3">
                    <span className="text-sm font-medium text-ink-2">
                      Total Pembayaran
                    </span>
                    <span className="figure text-lg font-medium text-ink">
                      {totalPreviewRupiah !== null
                        ? formatRupiah(totalPreviewRupiah)
                        : 'Jumlah tidak valid'}
                    </span>
                  </div>

                  {qrisError ? (
                    <div
                      role="alert"
                      className="border-2 border-ink bg-paper-2 p-3 text-sm text-error"
                    >
                      {qrisError}
                    </div>
                  ) : null}

                  <button
                    type="submit"
                    disabled={qrisSubmitting}
                    className="btn btn--primary min-h-[44px] w-full disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
                  >
                    <QrCode className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {qrisSubmitting ? 'Membuat QRIS...' : 'Buat Kode QRIS'}
                    </span>
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
