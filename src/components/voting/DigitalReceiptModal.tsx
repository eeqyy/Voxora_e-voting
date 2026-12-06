'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, ReceiptText, RefreshCw, X } from 'lucide-react';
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

    loadReceipts();
    return () => controller.abort();
  }, [eventId, isOpen, reloadNonce, user]);

  if (!isOpen) {
    return null;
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
      className="fixed inset-0 z-[400] flex items-end justify-center bg-ink/70 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="digital-receipt-heading"
    >
      <div className="card flex max-h-[90dvh] w-full max-w-lg flex-col bg-plate text-ink">
        <div className="flex items-start justify-between gap-3 border-b-[3px] border-ink bg-paper-2 px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-medium text-ink-2">
              <ReceiptText className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Bukti Pilih Digital</span>
            </div>
            <h2 id="digital-receipt-heading" className="mt-1 text-xl text-ink">
              {eventName}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup bukti pilih"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center border-2 border-ink bg-paper text-ink transition-colors duration-150 motion-reduce:transition-none hover:bg-paper-3 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {user ? (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-3 text-sm">
              <div className="min-w-0">
                <p className="font-medium text-ink">{user.fullName || 'Pemilih'}</p>
                {user.email ? (
                  <p className="truncate text-ink-2">{user.email}</p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                disabled={loading}
                className="btn btn--secondary min-h-[44px] px-3 py-1.5 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
              >
                <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Muat Ulang</span>
              </button>
            </div>
          ) : (
            <div className="mb-4 border-2 border-ink bg-paper-2 p-4">
              <p className="text-sm text-ink-2">
                Masuk dengan akun Google untuk melihat seluruh riwayat suara gratis
                dan transaksi QRIS yang tersimpan di akun Anda.
              </p>
              <button
                type="button"
                onClick={onLoginWithGoogle}
                className="btn btn--primary mt-3 min-h-[44px] w-full focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2"
              >
                Masuk dengan Google
              </button>
            </div>
          )}

          {loading ? (
            <p className="py-6 text-center text-sm text-ink-2">
              Memuat catatan bukti pilih…
            </p>
          ) : errorMsg ? (
            <div className="border-2 border-ink bg-paper-2 p-4 text-sm text-error">
              {errorMsg}
            </div>
          ) : !hasAnyReceipts ? (
            <p className="py-6 text-center text-sm text-ink-2">
              Belum ada suara yang tercatat pada event ini.
            </p>
          ) : (
            <div className="space-y-5">
              {serverVotes.length > 0 ? (
                <section aria-label="Riwayat suara tercatat">
                  <h3 className="text-base text-ink">Suara Terverifikasi</h3>
                  <ul className="mt-2 divide-y divide-rule border-t-2 border-b-2 border-ink">
                    {serverVotes.map((vote) => {
                      const cat = categoryMap.get(vote.voteCategoryId);
                      const cont = contingentMap.get(vote.contingentId);
                      return (
                        <li key={vote.id} className="py-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-medium text-ink">
                                {cont
                                  ? `${formatDisplayNumber(cont.displayNumber)} ${cont.schoolName}`
                                  : 'Kontingen'}
                              </p>
                              <p className="text-sm text-ink-2">
                                {cat ? `${cat.name} (${cat.division})` : 'Kategori'}
                              </p>
                              <p className="mt-1 text-xs text-muted">
                                {vote.source === 'free_google'
                                  ? 'Suara Gratis Google'
                                  : 'Dukungan QRIS'}{' '}
                                • {formatReceiptTime(vote.createdAt)}
                              </p>
                            </div>
                            <span className="figure inline-flex shrink-0 items-center gap-1 border-2 border-ink bg-paper-2 px-2 py-1 text-sm text-ink">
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
                  <h3 className="text-base text-ink">Transaksi QRIS</h3>
                  <ul className="mt-2 divide-y divide-rule border-t-2 border-b-2 border-ink">
                    {extraLocalReceipts.map((tx) => {
                      const cat = categoryMap.get(tx.voteCategoryId);
                      const cont = contingentMap.get(tx.contingentId);
                      return (
                        <li key={tx.orderId} className="py-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-medium text-ink">
                                {cont
                                  ? `${formatDisplayNumber(cont.displayNumber)} ${cont.schoolName}`
                                  : 'Kontingen'}
                              </p>
                              <p className="text-sm text-ink-2">
                                {cat ? `${cat.name} (${cat.division})` : 'Kategori'}
                              </p>
                              <p className="figure mt-1 text-xs text-muted">
                                {tx.orderId} • {formatReceiptTime(tx.paidAt)}
                              </p>
                            </div>
                            <div className="text-right">
                              <span className="figure block text-sm font-medium text-ink">
                                +{tx.voteQuantity} suara
                              </span>
                              <span className="figure text-xs text-ink-2">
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
                        <li key={tx.orderId} className="py-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-medium text-ink">
                                {cont
                                  ? `${formatDisplayNumber(cont.displayNumber)} ${cont.schoolName}`
                                  : 'Kontingen'}
                              </p>
                              <p className="text-sm text-ink-2">
                                {cat ? `${cat.name} (${cat.division})` : 'Kategori'}
                              </p>
                              <p className="figure mt-1 text-xs text-muted">
                                {tx.orderId} • {tx.status} •{' '}
                                {formatReceiptTime(tx.paidAt ?? tx.createdAt)}
                              </p>
                            </div>
                            <div className="text-right">
                              <span className="figure block text-sm font-medium text-ink">
                                +{tx.voteQuantity} suara
                              </span>
                              <span className="figure text-xs text-ink-2">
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

        <div className="border-t-2 border-ink bg-paper-2 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="btn btn--secondary min-h-[44px] w-full focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 active:translate-y-px"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
