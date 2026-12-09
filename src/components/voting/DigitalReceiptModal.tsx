'use client';

import { useEffect, useState } from 'react';
import { Check, CheckCircle2, Copy, ReceiptText, RefreshCw, X } from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';
import type {
  PublicContingent,
  PublicVoteCategory,
  VoterUserInfo,
} from '@/lib/public-event-data';
import { formatDisplayNumber, formatRupiah } from '@/lib/voting-display';

export interface LocalPaidReceiptItem {
  orderId: string;
  voteCategoryId: string;
  contingentId: string;
  voteQuantity: number;
  amount: number;
  paidAt: string | null;
}

interface ServerVoteReceipt {
  id: string;
  eventId: string;
  voteCategoryId: string;
  contingentId: string;
  transactionId: string | null;
  source: 'free_google' | 'paid_qris';
  voteWeight: number;
  createdAt: string;
}

interface ServerTransactionReceipt {
  orderId: string;
  eventId: string;
  voteCategoryId: string;
  contingentId: string;
  voteQuantity: number;
  amount: number;
  status: string;
  paidAt: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface DigitalReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  eventId: string;
  eventName: string;
  user: VoterUserInfo | null;
  categories: PublicVoteCategory[];
  contingents: PublicContingent[];
  localPaidReceipts: LocalPaidReceiptItem[];
  onLoginWithGoogle: () => void;
}

function formatReceiptTime(iso: string | null): string {
  if (!iso) {
    return '-';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '-';
  }
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function DigitalReceiptModal({
  isOpen,
  onClose,
  eventId,
  eventName,
  user,
  categories,
  contingents,
  localPaidReceipts,
  onLoginWithGoogle,
}: DigitalReceiptModalProps) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [serverVotes, setServerVotes] = useState<ServerVoteReceipt[]>([]);
  const [serverTransactions, setServerTransactions] = useState<
    ServerTransactionReceipt[]
  >([]);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      setServerVotes([]);
      setServerTransactions([]);
      setErrorMsg(null);
      setLoading(false);
      return;
    }

    if (!isOpen) {
      return;
    }

    const controller = new AbortController();

    async function loadReceipts() {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetch(
          `/api/votes/receipts?eventId=${encodeURIComponent(eventId)}`,
          { signal: controller.signal }
        );
        if (!res.ok) {
          const payload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(payload.error || 'Gagal memuat bukti pilih.');
        }
        const data = (await res.json()) as {
          votes?: ServerVoteReceipt[];
          transactions?: ServerTransactionReceipt[];
        };
        setServerVotes(data.votes ?? []);
        setServerTransactions(data.transactions ?? []);
      } catch (err) {
        if ((err as Error).name === 'AbortError') {
          return;
        }
        setErrorMsg((err as Error).message || 'Gagal memuat bukti pilih.');
      } finally {
        setLoading(false);
      }
    }

    void loadReceipts();
    return () => controller.abort();
  }, [eventId, isOpen, reloadNonce, user]);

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

  if (!isOpen) {
    return null;
  }

  async function handleCopyId(id: string) {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedKey(id);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === id ? null : prev));
      }, 1600);
    } catch {
      // Ignore clipboard failures
    }
  }

  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const contingentMap = new Map(contingents.map((c) => [c.id, c]));

  const serverOrderIds = new Set(serverTransactions.map((tx) => tx.orderId));
  const extraLocalReceipts = localPaidReceipts.filter(
    (item) => !serverOrderIds.has(item.orderId)
  );

  const hasAnyReceipts =
    serverVotes.length > 0 ||
    serverTransactions.length > 0 ||
    extraLocalReceipts.length > 0;

  return (
    <div
      className="fixed inset-0 z-[400] flex items-end justify-center bg-[#040A18]/75 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="digital-receipt-heading"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="card flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[18px] bg-plate text-ink sm:rounded-[16px]">
        <div className="arena-hero flex items-start justify-between gap-3 px-5 py-4">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-8 -right-10 select-none text-[#7DD3FC] opacity-[0.12]"
          >
            <BrandLogo className="h-36 w-auto" />
          </div>

          <div className="relative z-10 min-w-0">
            <div className="inline-flex items-center gap-1.5 rounded-[6px] border border-white/20 bg-white/12 px-2.5 py-0.5 text-xs font-bold text-[#BAE6FD]">
              <ReceiptText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Pas Bukti Pilih Digital</span>
            </div>
            <h2
              id="digital-receipt-heading"
              className="mt-1 truncate text-lg font-extrabold text-white sm:text-xl"
            >
              {eventName}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup bukti pilih"
            className="relative z-10 inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-[10px] border border-white/25 bg-white/10 text-white transition-colors hover:bg-white/20 active:translate-y-[1px]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {user ? (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-rule bg-paper-2 p-3 text-sm">
              <div className="min-w-0">
                <p className="font-bold text-ink">{user.fullName || 'Pemilih Terdaftar'}</p>
                {user.email ? (
                  <p className="truncate text-xs text-ink-2">{user.email}</p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                disabled={loading}
                className="btn btn--secondary min-h-[40px] px-3 py-1.5 text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Muat Ulang</span>
              </button>
            </div>
          ) : (
            <div className="mb-4 rounded-[12px] border border-rule bg-paper-2 p-4">
              <p className="text-sm leading-relaxed text-ink-2">
                Masuk dengan akun Google untuk melihat seluruh riwayat suara gratis dan
                transaksi QRIS yang tersimpan permanen di akun Anda.
              </p>
              <button
                type="button"
                onClick={onLoginWithGoogle}
                className="btn btn--primary mt-3 w-full"
              >
                Masuk dengan Google
              </button>
            </div>
          )}

          {loading ? (
            <p className="py-8 text-center text-sm font-medium text-ink-2">
              Memuat catatan bukti pilih...
            </p>
          ) : errorMsg ? (
            <div className="rounded-[10px] border border-error/40 bg-paper-2 p-4 text-sm text-error">
              {errorMsg}
            </div>
          ) : !hasAnyReceipts ? (
            <div className="rounded-[12px] border border-dashed border-rule bg-paper p-6 text-center">
              <p className="text-sm font-medium text-ink-2">
                Belum ada suara yang tercatat pada event ini.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {serverVotes.length > 0 ? (
                <section aria-label="Riwayat suara tercatat">
                  <h3 className="text-sm font-extrabold tracking-wide text-accent">
                    Suara Terverifikasi
                  </h3>
                  <ul className="mt-2.5 space-y-2.5">
                    {serverVotes.map((vote) => {
                      const cat = categoryMap.get(vote.voteCategoryId);
                      const cont = contingentMap.get(vote.contingentId);
                      return (
                        <li
                          key={vote.id}
                          className="rounded-[12px] border border-rule bg-paper p-3.5"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-bold text-ink">
                                {cont
                                  ? `${formatDisplayNumber(cont.displayNumber)} ${cont.schoolName}`
                                  : 'Kontingen'}
                              </p>
                              <p className="text-xs font-semibold text-ink-2">
                                {cat ? `${cat.name} (${cat.division})` : 'Kategori'}
                              </p>
                              <p className="mt-1.5 border-t border-dashed border-rule pt-1.5 text-xs text-muted">
                                {vote.source === 'free_google'
                                  ? 'Suara Gratis Google'
                                  : 'Dukungan QRIS'}{' '}
                                · {formatReceiptTime(vote.createdAt)}
                              </p>
                            </div>
                            <span className="figure inline-flex shrink-0 items-center gap-1 rounded-[8px] bg-accent-soft px-2.5 py-1 text-sm font-extrabold text-accent">
                              <CheckCircle2
                                className="h-3.5 w-3.5 text-success"
                                aria-hidden="true"
                              />
                              +{vote.voteWeight}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : null}

              {serverTransactions.length > 0 || extraLocalReceipts.length > 0 ? (
                <section aria-label="Riwayat transaksi QRIS">
                  <h3 className="text-sm font-extrabold tracking-wide text-accent">
                    Transaksi QRIS
                  </h3>
                  <ul className="mt-2.5 space-y-2.5">
                    {extraLocalReceipts.map((tx) => {
                      const cat = categoryMap.get(tx.voteCategoryId);
                      const cont = contingentMap.get(tx.contingentId);
                      return (
                        <li
                          key={tx.orderId}
                          className="rounded-[12px] border border-rule bg-paper p-3.5"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-bold text-ink">
                                {cont
                                  ? `${formatDisplayNumber(cont.displayNumber)} ${cont.schoolName}`
                                  : 'Kontingen'}
                              </p>
                              <p className="text-xs font-semibold text-ink-2">
                                {cat ? `${cat.name} (${cat.division})` : 'Kategori'}
                              </p>
                              <div className="mt-1.5 flex flex-wrap items-center gap-2 border-t border-dashed border-rule pt-1.5">
                                <span className="figure text-xs text-muted">
                                  {tx.orderId} · {formatReceiptTime(tx.paidAt)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleCopyId(tx.orderId)}
                                  aria-label={`Salin ID transaksi ${tx.orderId}`}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
                                >
                                  {copiedKey === tx.orderId ? (
                                    <Check className="h-3 w-3 text-success" aria-hidden="true" />
                                  ) : (
                                    <Copy className="h-3 w-3" aria-hidden="true" />
                                  )}
                                </button>
                              </div>
                            </div>
                            <div className="shrink-0 text-right">
                              <span className="figure block text-base font-extrabold text-ink">
                                +{tx.voteQuantity} suara
                              </span>
                              <span className="figure text-xs font-semibold text-ink-2">
                                {formatRupiah(tx.amount)}
                              </span>
                            </div>
                          </div>
                        </li>
                      );
                    })}

                    {serverTransactions.map((tx) => {
                      const cat = categoryMap.get(tx.voteCategoryId);
                      const cont = contingentMap.get(tx.contingentId);
                      return (
                        <li
                          key={tx.orderId}
                          className="rounded-[12px] border border-rule bg-paper p-3.5"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-bold text-ink">
                                {cont
                                  ? `${formatDisplayNumber(cont.displayNumber)} ${cont.schoolName}`
                                  : 'Kontingen'}
                              </p>
                              <p className="text-xs font-semibold text-ink-2">
                                {cat ? `${cat.name} (${cat.division})` : 'Kategori'}
                              </p>
                              <div className="mt-1.5 flex flex-wrap items-center gap-2 border-t border-dashed border-rule pt-1.5">
                                <span className="figure text-xs text-muted">
                                  {tx.orderId} · {tx.status} ·{' '}
                                  {formatReceiptTime(tx.paidAt ?? tx.createdAt)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleCopyId(tx.orderId)}
                                  aria-label={`Salin ID transaksi ${tx.orderId}`}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
                                >
                                  {copiedKey === tx.orderId ? (
                                    <Check className="h-3 w-3 text-success" aria-hidden="true" />
                                  ) : (
                                    <Copy className="h-3 w-3" aria-hidden="true" />
                                  )}
                                </button>
                              </div>
                            </div>
                            <div className="shrink-0 text-right">
                              <span className="figure block text-base font-extrabold text-ink">
                                +{tx.voteQuantity} suara
                              </span>
                              <span className="figure text-xs font-semibold text-ink-2">
                                {formatRupiah(tx.amount)}
                              </span>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : null}
            </div>
          )}
        </div>

        <div className="border-t border-rule bg-paper-2 px-5 py-3">
          <button type="button" onClick={onClose} className="btn btn--secondary w-full">
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
