import { buildJurySlotLabels } from '@/lib/admin-helpers';
import {
  computeDivisionRankings,
  mapDomainScoringInputs,
  type DivisionRankingsResult,
} from '@/lib/scoring';
import type {
  Contingent,
  ContingentPenalty,
  ContingentVoteTotal,
  Division,
  EventConfig,
  JuryCategory,
  JuryScore,
  Transaction,
  Vote,
  VoteCategory,
} from '@/types/domain';

export interface JuryExportData {
  event: EventConfig;
  categories: readonly JuryCategory[];
  contingents: readonly Contingent[];
  scores: readonly JuryScore[];
  penalties: readonly ContingentPenalty[];
  generatedAt?: string;
  generatedBy?: string | null;
}

export interface VotingExportData {
  event: EventConfig;
  contingents: readonly Contingent[];
  voteCategories: readonly VoteCategory[];
  votes: readonly Vote[];
  voteTotals: readonly ContingentVoteTotal[];
  transactions: readonly Transaction[];
  generatedAt?: string;
  generatedBy?: string | null;
}

export interface JuryDivisionReport {
  division: Division;
  slotLabels: string[];
  sortedCategories: JuryCategory[];
  rankings: DivisionRankingsResult;
  /** Key: `${contingentId}:${slot}:${categoryId}` */
  scoreLookup: Map<string, number>;
  /** Penalties belonging to contingents in this division */
  penalties: Array<
    ContingentPenalty & {
      displayNumber: number;
      schoolName: string;
      teamName: string | null;
    }
  >;
}

export interface VotingContingentRow {
  rank: number;
  contingentId: string;
  displayNumber: number;
  schoolName: string;
  teamName: string | null;
  originCity: string | null;
  freeVotes: number;
  paidVotes: number;
  totalValidVotes: number;
  percentage: number;
}

export interface VotingCategoryReport {
  category: VoteCategory;
  totalFreeVotes: number;
  totalPaidVotes: number;
  totalValidVotes: number;
  rows: VotingContingentRow[];
}

export interface VotingDivisionReport {
  division: Division;
  categories: VotingCategoryReport[];
  totalFreeVotes: number;
  totalPaidVotes: number;
  totalValidVotes: number;
}

export interface LatePaidRefundRow {
  orderId: string;
  paidAt: string | null;
  expiresAt: string;
  createdAt: string;
  division: Division | '-';
  contingentLabel: string;
  categoryName: string;
  voterName: string | null;
  supportMessage: string | null;
  voteQuantity: number;
  amount: number;
  status: string;
}

export function formatDateTimeId(value: string | null | undefined): string {
  if (!value) {
    return '-';
  }
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) {
    return value;
  }
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(new Date(parsed)) + ' WIB';
}

export function formatIdr(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function buildJuryDivisionReport(
  data: JuryExportData,
  division: Division
): JuryDivisionReport {
  const sortedCategories = [...data.categories].sort((a, b) => {
    if (a.sort_order !== b.sort_order) {
      return a.sort_order - b.sort_order;
    }
    return a.name.localeCompare(b.name);
  });

  const slotLabels = buildJurySlotLabels(
    data.event.jury_count,
    Array.isArray(data.event.jury_slot_labels)
      ? data.event.jury_slot_labels
      : undefined
  );

  const mapped = mapDomainScoringInputs({
    contingents: data.contingents,
    categories: sortedCategories,
    scores: data.scores,
    penalties: data.penalties,
  });

  const rankings = computeDivisionRankings({
    division,
    juryCount: data.event.jury_count,
    ...mapped,
  });

  const divisionContingents = data.contingents.filter(
    (c) => c.division === division
  );
  const contingentMap = new Map(divisionContingents.map((c) => [c.id, c]));

  const scoreLookup = new Map<string, number>();
  for (const s of data.scores) {
    if (!contingentMap.has(s.contingent_id)) {
      continue;
    }
    scoreLookup.set(
      `${s.contingent_id}:${s.jury_slot}:${s.jury_category_id}`,
      s.score
    );
  }

  const penalties = data.penalties
    .filter((p) => contingentMap.has(p.contingent_id))
    .map((p) => {
      const contingent = contingentMap.get(p.contingent_id)!;
      return {
        ...p,
        displayNumber: contingent.display_number,
        schoolName: contingent.school_name,
        teamName: contingent.team_name,
      };
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  return {
    division,
    slotLabels,
    sortedCategories,
    rankings,
    scoreLookup,
    penalties,
  };
}

export function buildVotingDivisionReport(
  data: VotingExportData,
  division: Division
): VotingDivisionReport {
  const divisionContingents = data.contingents
    .filter((c) => c.division === division)
    .sort((a, b) => a.display_number - b.display_number);

  const divisionCategories = data.voteCategories
    .filter((vc) => vc.division === division)
    .sort((a, b) => {
      if (a.sort_order !== b.sort_order) {
        return a.sort_order - b.sort_order;
      }
      return a.name.localeCompare(b.name);
    });

  const freeByPair = new Map<string, number>();
  const paidByPair = new Map<string, number>();

  for (const v of data.votes) {
    const key = `${v.vote_category_id}:${v.contingent_id}`;
    if (v.source === 'free_google') {
      freeByPair.set(key, (freeByPair.get(key) ?? 0) + v.vote_weight);
    } else if (v.source === 'paid_qris') {
      paidByPair.set(key, (paidByPair.get(key) ?? 0) + v.vote_weight);
    }
  }

  const aggregatedTotalByPair = new Map<string, number>();
  for (const total of data.voteTotals) {
    aggregatedTotalByPair.set(
      `${total.vote_category_id}:${total.contingent_id}`,
      total.total_votes
    );
  }

  let divisionFree = 0;
  let divisionPaid = 0;
  let divisionTotal = 0;

  const categories: VotingCategoryReport[] = divisionCategories.map((category) => {
    let catFree = 0;
    let catPaid = 0;
    let catTotal = 0;

    const rawRows = divisionContingents.map((contingent) => {
      const key = `${category.id}:${contingent.id}`;
      const freeVotes = freeByPair.get(key) ?? 0;
      const paidVotes = paidByPair.get(key) ?? 0;
      const sumFromVotes = freeVotes + paidVotes;
      const aggregatedTotal = aggregatedTotalByPair.get(key);
      const totalValidVotes =
        aggregatedTotal !== undefined
          ? Math.max(sumFromVotes, aggregatedTotal)
          : sumFromVotes;

      catFree += freeVotes;
      catPaid += paidVotes;
      catTotal += totalValidVotes;

      return {
        contingentId: contingent.id,
        displayNumber: contingent.display_number,
        schoolName: contingent.school_name,
        teamName: contingent.team_name,
        originCity: contingent.origin_city,
        freeVotes,
        paidVotes,
        totalValidVotes,
      };
    });

    rawRows.sort((a, b) => {
      if (b.totalValidVotes !== a.totalValidVotes) {
        return b.totalValidVotes - a.totalValidVotes;
      }
      return a.displayNumber - b.displayNumber;
    });

    const rows: VotingContingentRow[] = rawRows.map((row, idx) => {
      const percentage =
        catTotal > 0 ? Number(((row.totalValidVotes / catTotal) * 100).toFixed(1)) : 0;
      return {
        ...row,
        rank: idx + 1,
        percentage,
      };
    });

    for (let i = 1; i < rows.length; i++) {
      if (rows[i].totalValidVotes === rows[i - 1].totalValidVotes) {
        rows[i].rank = rows[i - 1].rank;
      }
    }

    divisionFree += catFree;
    divisionPaid += catPaid;
    divisionTotal += catTotal;

    return {
      category,
      totalFreeVotes: catFree,
      totalPaidVotes: catPaid,
      totalValidVotes: catTotal,
      rows,
    };
  });

  return {
    division,
    categories,
    totalFreeVotes: divisionFree,
    totalPaidVotes: divisionPaid,
    totalValidVotes: divisionTotal,
  };
}

export function buildLatePaidRefundRows(data: VotingExportData): LatePaidRefundRow[] {
  const contingentMap = new Map(data.contingents.map((c) => [c.id, c]));
  const categoryMap = new Map(data.voteCategories.map((vc) => [vc.id, vc]));

  return data.transactions
    .filter((tx) => tx.status === 'LATE_PAID')
    .sort((a, b) => {
      const aTime = a.paid_at ?? a.created_at;
      const bTime = b.paid_at ?? b.created_at;
      return bTime.localeCompare(aTime);
    })
    .map((tx) => {
      const contingent = contingentMap.get(tx.contingent_id);
      const category = categoryMap.get(tx.vote_category_id);
      const contingentLabel = contingent
        ? `#${String(contingent.display_number).padStart(2, '0')} ${contingent.school_name}`
        : tx.contingent_id;

      return {
        orderId: tx.order_id,
        paidAt: tx.paid_at,
        expiresAt: tx.expires_at,
        createdAt: tx.created_at,
        division: contingent?.division ?? '-',
        contingentLabel,
        categoryName: category?.name ?? tx.vote_category_id,
        voterName: tx.voter_name,
        supportMessage: tx.support_message,
        voteQuantity: tx.vote_quantity,
        amount: tx.amount,
        status: tx.status,
      };
    });
}
