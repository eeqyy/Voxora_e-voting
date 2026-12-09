'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Minus,
  Plus,
  QrCode,
  ReceiptText,
  Vote,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { FormationCrest } from '@/components/ui/FormationCrest';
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
  const [copiedOrderId, setCopiedOrderId] = useState(false);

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
    setCopiedOrderId(false);
    setQuantityInput('1');
    setMode(event.freeVoteEnabled ? 'free' : 'qris');
  }, [isOpen, contingent?.id, category?.id, event.freeVoteEnabled]);

  useEffect(() => {
    if (!isOpen) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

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

  function handleStepQuantity(delta: number) {
    const base = previewQty ?? 1;
    const next = Math.min(100, Math.max(1, base + delta));
    setQuantityInput(String(next));
    setQrisError(null);
  }

  function handleCustomQuantityChange(rawValue: string) {
    setQuantityInput(rawValue);
    setQrisError(null);
  }

  async function handleCopyOrderId(orderId: string) {
    try {
      await navigator.clipboard.writeText(orderId);
      setCopiedOrderId(true);
      window.setTimeout(() => setCopiedOrderId(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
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
      className="fixed inset-0 z-[400] flex items-end justify-center bg-[#040A18]/75 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vote-sheet-heading"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="card flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[18px] bg-plate text-ink sm:rounded-[16px]">
        {/* Cobalt Arena Sheet Header */}
        <div className="arena-hero flex items-start justify-between gap-3 px-5 py-4">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-8 -right-10 select-none text-[#7DD3FC] opacity-[0.12]"
          >
            <BrandLogo className="h-36 w-auto" />
          </div>

          <div className="relative z-10 flex min-w-0 items-center gap-3">
            <div className="h-14 w-14 shrink-0 overflow-hidden rounded-[10px] border border-white/25 bg-[#031536]">
              {contingent.photoUrl ? (
                <img
                  src={contingent.photoUrl}
                  alt={`Foto ${contingent.schoolName}`}
                  width={56}
                  height={56}
                  className="h-full w-full object-cover"
                />
              ) : (
                <FormationCrest
                  displayNumber={contingent.displayNumber}
                  division={contingent.division}
                  schoolName={contingent.schoolName}
                  size="sm"
                />
              )}
            </div>

            <div className="min-w-0">
              <span className="inline-flex items-center rounded-[6px] border border-white/20 bg-white/12 px-2 py-0.5 text-xs font-bold text-[#BAE6FD]">
                {category.name} · {category.division}
              </span>
              <h2
                id="vote-sheet-heading"
                className="mt-1 truncate text-lg font-extrabold text-white sm:text-xl"
              >
                {formatDisplayNumber(contingent.displayNumber)} {contingent.schoolName}
              </h2>
              {contingent.teamName ? (
                <p className="truncate text-xs text-blue-200">{contingent.teamName}</p>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel vote"
            className="relative z-10 inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[10px] border border-white/25 bg-white/10 text-white transition-colors hover:bg-white/20 active:translate-y-[1px]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 border-b border-rule bg-paper-2 p-2">
          <button
            type="button"
            onClick={() => setMode('free')}
            className={`min-h-[44px] rounded-[9px] px-4 py-2 text-sm font-bold transition-colors ${
              mode === 'free'
                ? 'bg-accent text-accent-ink shadow-sm'
                : 'text-ink-2 hover:bg-paper-3 hover:text-ink'
            }`}
          >
            Suara Gratis
          </button>
          <button
            type="button"
            onClick={() => setMode('qris')}
            className={`min-h-[44px] rounded-[9px] px-4 py-2 text-sm font-bold transition-colors ${
              mode === 'qris'
                ? 'bg-accent text-accent-ink shadow-sm'
                : 'text-ink-2 hover:bg-paper-3 hover:text-ink'
            }`}
          >
            Dukungan QRIS
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5">
          {mode === 'free' ? (
            <div className="space-y-4">
              {!event.freeVoteEnabled ? (
                <div className="rounded-[12px] border border-rule bg-paper-2 p-4 text-sm text-ink-2">
                  Voting gratis tidak diaktifkan pada event ini. Gunakan dukungan QRIS.
                </div>
              ) : !isVotingOpen ? (
                <div className="rounded-[12px] border border-rule bg-paper-2 p-4 text-sm text-ink-2">
                  {votingStatusMessage || 'Voting saat ini sedang ditutup.'}
                </div>
              ) : !user ? (
                <div className="space-y-3 rounded-[12px] border border-rule bg-paper-2 p-4">
                  <p className="text-sm leading-relaxed text-ink-2">
                    Setiap akun Google berhak memberikan 1 suara gratis per kategori
                    lomba. Masuk terlebih dahulu untuk melanjutkan.
                  </p>
                  <button
                    type="button"
                    onClick={onLoginWithGoogle}
                    className="btn btn--primary w-full"
                  >
                    Masuk dengan Google
                  </button>
                </div>
              ) : freeSuccess ? (
                <div className="space-y-4 rounded-[12px] border border-success/40 bg-paper-2 p-4">
                  <div className="flex items-start gap-3">
                    <CheckCircle2
                      className="mt-0.5 h-5 w-5 shrink-0 text-success"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-bold text-ink">
                        1 Suara Gratis Berhasil Tercatat
                      </p>
                      <p className="mt-1 text-sm text-ink-2">
                        Pilihan Anda untuk {contingent.schoolName} pada kategori{' '}
                        {category.name} sudah tersimpan di buku suara resmi.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={onOpenReceipt}
                      className="btn btn--secondary flex-1"
                    >
                      <ReceiptText className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Lihat Bukti Pilih</span>
                    </button>
                    {event.paidVoteEnabled ? (
                      <button
                        type="button"
                        onClick={() => setMode('qris')}
                        className="btn btn--primary flex-1"
                      >
                        Tambah via QRIS
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : hasUsedFreeVoteInCategory ? (
                <div className="space-y-3 rounded-[12px] border border-rule bg-paper-2 p-4">
                  <p className="font-bold text-ink">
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
                      className="btn btn--primary w-full"
                    >
                      <QrCode className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Lanjut ke Dukungan QRIS</span>
                    </button>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="rounded-[12px] border border-rule bg-paper-2 p-4 text-sm text-ink-2">
                    <p className="font-bold text-ink">
                      Masuk sebagai {user.fullName || user.email}
                    </p>
                    <p className="mt-1 leading-relaxed">
                      Anda akan mengirimkan 1 suara gratis untuk{' '}
                      <strong className="text-ink">{contingent.schoolName}</strong> pada
                      kategori <strong className="text-ink">{category.name}</strong>.
                    </p>
                  </div>

                  {freeError ? (
                    <div
                      role="alert"
                      className="rounded-[10px] border border-error/40 bg-paper-2 p-3 text-sm font-medium text-error"
                    >
                      {freeError}
                    </div>
                  ) : null}

                  <button
                    type="button"
                    onClick={handleFreeVoteSubmit}
                    disabled={freeSubmitting}
                    className="btn btn--primary w-full"
                  >
                    <Vote className="h-4 w-4 shrink-0" aria-hidden="true" />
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
                    <div className="space-y-4 rounded-[12px] border border-success/40 bg-paper-2 p-4">
                      <div className="flex items-start gap-3">
                        <CheckCircle2
                          className="mt-0.5 h-5 w-5 shrink-0 text-success"
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-ink">Pembayaran QRIS Diterima</p>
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
                          className="btn btn--primary flex-1"
                        >
                          <ReceiptText className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>Lihat Bukti Pilih</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setQrisOrder(null)}
                          className="btn btn--secondary flex-1"
                        >
                          Dukung Lagi
                        </button>
                      </div>
                    </div>
                  ) : qrisOrder.status === 'LATE_PAID' ? (
                    <div className="space-y-3 rounded-[12px] border border-error/40 bg-paper-2 p-4">
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle
                          className="mt-0.5 h-5 w-5 shrink-0 text-error"
                          aria-hidden="true"
                        />
                        <div>
                          <p className="font-bold text-ink">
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
                    <div className="space-y-3 rounded-[12px] border border-rule bg-paper-2 p-4">
                      <p className="font-bold text-ink">
                        Transaksi {qrisOrder.status === 'EXPIRED' ? 'Kedaluwarsa' : 'Gagal'}
                      </p>
                      <p className="text-sm text-ink-2">
                        Kode QRIS <span className="figure">{qrisOrder.orderId}</span> tidak
                        dapat digunakan lagi.
                      </p>
                      <button
                        type="button"
                        onClick={() => setQrisOrder(null)}
                        className="btn btn--primary w-full"
                      >
                        Buat QRIS Baru
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-4 rounded-[12px] border border-rule bg-paper-2 p-4">
                      <div className="flex items-center justify-between gap-2 border-b border-rule pb-2.5">
                        <span className="text-sm font-bold text-ink">Scan Kode QRIS</span>
                        <span className="figure rounded-[6px] bg-accent-soft px-2.5 py-0.5 text-sm font-bold text-accent">
                          Sisa {formatCountdownDuration(orderRemainingMs)}
                        </span>
                      </div>

                      <div className="flex flex-col items-center gap-3">
                        <div className="rounded-[12px] border border-rule bg-white p-3.5 text-[#014AAD] shadow-sm">
                          <QRCodeSVG
                            value={
                              qrisOrder.qrisPayload ||
                              qrisOrder.qrisUrl ||
                              qrisOrder.orderId
                            }
                            size={196}
                            bgColor="#FFFFFF"
                            fgColor="#014AAD"
                            level="M"
                          />
                        </div>

                        <div className="text-center">
                          <p className="figure text-xl font-extrabold text-ink">
                            {formatRupiah(qrisOrder.amount)} ({qrisOrder.voteQuantity}{' '}
                            suara)
                          </p>
                          <div className="mt-1 flex items-center justify-center gap-2">
                            <span className="figure text-xs text-muted">
                              {qrisOrder.orderId}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopyOrderId(qrisOrder.orderId)}
                              aria-label="Salin Order ID QRIS"
                              className="inline-flex min-h-[28px] items-center gap-1 rounded-[6px] border border-rule bg-plate px-2 py-0.5 text-xs font-semibold text-ink-2 hover:border-accent hover:text-ink"
                            >
                              {copiedOrderId ? (
                                <>
                                  <Check className="h-3 w-3 text-success" aria-hidden="true" />
                                  <span>Tersalin</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" aria-hidden="true" />
                                  <span>Salin</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        {qrisOrder.qrisUrl ? (
                          <a
                            href={qrisOrder.qrisUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-accent underline underline-offset-4 hover:text-accent-deep"
                          >
                            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>Buka Tautan QRIS Midtrans</span>
                          </a>
                        ) : null}
                      </div>

                      <p className="border-t border-rule pt-2.5 text-center text-xs text-ink-2">
                        Menunggu konfirmasi otomatis dari Midtrans...
                      </p>
                    </div>
                  )}
                </div>
              ) : !qrisWindow.allowed ? (
                <div className="rounded-[12px] border border-rule bg-paper-2 p-4 text-sm text-ink-2">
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
                    <p className="text-sm font-bold text-ink">
                      Pilih Paket Suara ({formatRupiah(event.votePrice)} / suara)
                    </p>
                    <div className="mt-2 grid grid-cols-4 gap-2">
                      {QUICK_QUANTITIES.map((qty) => (
                        <button
                          key={qty}
                          type="button"
                          onClick={() => selectQuickQuantity(qty)}
                          className={`figure min-h-[46px] rounded-[10px] border px-2 py-2 text-base font-extrabold transition-colors ${
                            previewQty === qty
                              ? 'border-accent bg-accent text-accent-ink shadow-sm'
                              : 'border-rule bg-paper-2 text-ink hover:border-accent hover:bg-paper-3'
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
                      className="block text-sm font-semibold text-ink"
                    >
                      Jumlah Kustom (1 sampai 100)
                    </label>
                    <div className="mt-1.5 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleStepQuantity(-1)}
                        aria-label="Kurangi 1 suara"
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[10px] border border-rule bg-paper-2 text-ink hover:border-accent hover:bg-paper-3"
                      >
                        <Minus className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <input
                        id="qris-custom-qty"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={100}
                        value={quantityInput}
                        onChange={(e) => handleCustomQuantityChange(e.target.value)}
                        className="figure min-h-[44px] flex-1 rounded-[10px] border border-rule bg-paper px-3 py-2 text-center text-lg font-bold text-ink focus:border-accent"
                      />
                      <button
                        type="button"
                        onClick={() => handleStepQuantity(1)}
                        aria-label="Tambah 1 suara"
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[10px] border border-rule bg-paper-2 text-ink hover:border-accent hover:bg-paper-3"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="qris-voter-name"
                      className="block text-sm font-semibold text-ink"
                    >
                      Nama Pendukung (opsional)
                    </label>
                    <input
                      id="qris-voter-name"
                      type="text"
                      maxLength={80}
                      placeholder="Contoh: Alumni Angkatan 2022"
                      value={voterName}
                      onChange={(e) => setVoterName(e.target.value)}
                      className="mt-1.5 min-h-[44px] w-full rounded-[10px] border border-rule bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-accent"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="qris-support-message"
                        className="block text-sm font-semibold text-ink"
                      >
                        Pesan Dukungan Panggung (opsional)
                      </label>
                      <span className="figure text-xs text-muted">
                        {supportMessage.length}/200
                      </span>
                    </div>
                    <textarea
                      id="qris-support-message"
                      rows={2}
                      maxLength={200}
                      placeholder="Tampil di ticker layar panggung setelah pembayaran berhasil"
                      value={supportMessage}
                      onChange={(e) => setSupportMessage(e.target.value)}
                      className="mt-1.5 w-full rounded-[10px] border border-rule bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-accent"
                    />
                  </div>

                  <div className="flex items-center justify-between rounded-[12px] border border-accent/35 bg-accent-soft/60 px-4 py-3">
                    <span className="text-sm font-semibold text-ink-2">
                      Total Pembayaran
                    </span>
                    <span className="figure text-xl font-extrabold text-ink">
                      {totalPreviewRupiah !== null
                        ? formatRupiah(totalPreviewRupiah)
                        : 'Jumlah tidak valid'}
                    </span>
                  </div>

                  {qrisError ? (
                    <div
                      role="alert"
                      className="rounded-[10px] border border-error/40 bg-paper-2 p-3 text-sm font-medium text-error"
                    >
                      {qrisError}
                    </div>
                  ) : null}

                  <button
                    type="submit"
                    disabled={qrisSubmitting}
                    className="btn btn--primary min-h-[48px] w-full text-base"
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
