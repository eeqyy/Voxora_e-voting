import { describe, expect, it } from 'vitest';
import type ExcelJS from 'exceljs';
import {
  buildJuryExcelBuffer,
  buildJuryExcelWorkbook,
  buildVotingExcelBuffer,
  buildVotingExcelWorkbook,
  sanitizeSpreadsheetCell,
  type JuryExportData,
  type VotingExportData,
} from '@/lib/export/berita-acara-excel';
import {
  buildJuryPdfBuffer,
  buildVotingPdfBuffer,
} from '@/lib/export/berita-acara-pdf';

const EVENT_ID = '10000000-0000-4000-8000-000000000001';
const CAT_PBB_ID = '20000000-0000-4000-8000-000000000001';
const CAT_DANTON_ID = '20000000-0000-4000-8000-000000000002';
const CONT_SMP_1 = '30000000-0000-4000-8000-000000000001';
const CONT_SMP_2 = '30000000-0000-4000-8000-000000000002';
const CONT_SMA_1 = '30000000-0000-4000-8000-000000000003';
const VOTE_CAT_SMP = '40000000-0000-4000-8000-000000000001';
const VOTE_CAT_SMA = '40000000-0000-4000-8000-000000000002';

function collectWorksheetStrings(sheet: ExcelJS.Worksheet): string[] {
  const values: string[] = [];
  sheet.eachRow((row) => {
    row.eachCell((cell) => {
      if (typeof cell.value === 'string') {
        values.push(cell.value);
      }
    });
  });
  return values;
}

function makeSampleJuryData(): JuryExportData {
  return {
    event: {
      id: EVENT_ID,
      slug: 'lkbb-2026',
      name: 'LKBB Garuda Nusantara 2026',
      is_active: true,
      voting_start_at: '2026-12-10T08:00:00Z',
      voting_end_at: '2026-12-10T18:00:00Z',
      is_frozen: false,
      vote_price: 2000,
      free_vote_enabled: true,
      paid_vote_enabled: true,
      jury_count: 2,
      jury_slot_labels: ['Juri PBB', 'Juri Utama'],
      is_jury_locked: true,
      created_at: '2026-12-01T00:00:00Z',
    },
    categories: [
      {
        id: CAT_PBB_ID,
        event_id: EVENT_ID,
        name: 'PBB',
        min_score: 0,
        max_score: 100,
        sort_order: 1,
      },
      {
        id: CAT_DANTON_ID,
        event_id: EVENT_ID,
        name: 'Danton',
        min_score: 0,
        max_score: 100,
        sort_order: 2,
      },
    ],
    contingents: [
      {
        id: CONT_SMP_1,
        event_id: EVENT_ID,
        division: 'SMP',
        display_number: 1,
        school_name: 'SMPN 1 Bandung',
        team_name: 'Pasukan Rajawali',
        origin_city: 'Bandung',
        photo_url: null,
      },
      {
        id: CONT_SMP_2,
        event_id: EVENT_ID,
        division: 'SMP',
        display_number: 2,
        school_name: '=HYPERLINK("http://evil.example","SMPN 2")',
        team_name: '  +CMD("calc")',
        origin_city: '@SUM(A1:A2)',
        photo_url: null,
      },
      {
        id: CONT_SMA_1,
        event_id: EVENT_ID,
        division: 'SMA',
        display_number: 1,
        school_name: 'SMAN 3 Jakarta',
        team_name: 'Bramasta',
        origin_city: 'Jakarta',
        photo_url: null,
      },
    ],
    scores: [
      {
        id: 's1',
        event_id: EVENT_ID,
        contingent_id: CONT_SMP_1,
        jury_category_id: CAT_PBB_ID,
        jury_slot: 1,
        score: 90,
        notes: 'Rapi',
        updated_by: 'admin-1',
        updated_at: '2026-12-10T10:00:00Z',
      },
      {
        id: 's2',
        event_id: EVENT_ID,
        contingent_id: CONT_SMP_1,
        jury_category_id: CAT_DANTON_ID,
        jury_slot: 1,
        score: 85,
        notes: null,
        updated_by: 'admin-1',
        updated_at: '2026-12-10T10:00:00Z',
      },
      {
        id: 's3',
        event_id: EVENT_ID,
        contingent_id: CONT_SMP_1,
        jury_category_id: CAT_PBB_ID,
        jury_slot: 2,
        score: 92,
        notes: null,
        updated_by: 'admin-1',
        updated_at: '2026-12-10T10:05:00Z',
      },
      {
        id: 's4',
        event_id: EVENT_ID,
        contingent_id: CONT_SMP_1,
        jury_category_id: CAT_DANTON_ID,
        jury_slot: 2,
        score: 88,
        notes: null,
        updated_by: 'admin-1',
        updated_at: '2026-12-10T10:05:00Z',
      },
      {
        id: 's5',
        event_id: EVENT_ID,
        contingent_id: CONT_SMP_2,
        jury_category_id: CAT_PBB_ID,
        jury_slot: 1,
        score: 80,
        notes: null,
        updated_by: 'admin-1',
        updated_at: '2026-12-10T10:10:00Z',
      },
      {
        id: 's6',
        event_id: EVENT_ID,
        contingent_id: CONT_SMA_1,
        jury_category_id: CAT_PBB_ID,
        jury_slot: 1,
        score: 95,
        notes: null,
        updated_by: 'admin-1',
        updated_at: '2026-12-10T11:00:00Z',
      },
      {
        id: 's7',
        event_id: EVENT_ID,
        contingent_id: CONT_SMA_1,
        jury_category_id: CAT_DANTON_ID,
        jury_slot: 1,
        score: 91,
        notes: null,
        updated_by: 'admin-1',
        updated_at: '2026-12-10T11:00:00Z',
      },
    ],
    penalties: [
      {
        id: 'p1',
        event_id: EVENT_ID,
        contingent_id: CONT_SMP_1,
        reason: '-Melewati garis lapangan',
        points: 10,
        created_by: 'admin-1',
        created_at: '2026-12-10T10:20:00Z',
      },
    ],
    generatedAt: '2026-12-10T19:00:00Z',
    generatedBy: 'Panitia Utama',
  };
}

function makeSampleVotingData(): VotingExportData {
  return {
    event: {
      id: EVENT_ID,
      slug: 'lkbb-2026',
      name: 'LKBB Garuda Nusantara 2026',
      is_active: true,
      voting_start_at: '2026-12-10T08:00:00Z',
      voting_end_at: '2026-12-10T18:00:00Z',
      is_frozen: false,
      vote_price: 2000,
      free_vote_enabled: true,
      paid_vote_enabled: true,
      jury_count: 2,
      jury_slot_labels: ['Juri 1', 'Juri 2'],
      is_jury_locked: false,
      created_at: '2026-12-01T00:00:00Z',
    },
    contingents: [
      {
        id: CONT_SMP_1,
        event_id: EVENT_ID,
        division: 'SMP',
        display_number: 1,
        school_name: 'SMPN 1 Bandung',
        team_name: 'Pasukan Rajawali',
        origin_city: 'Bandung',
        photo_url: null,
      },
      {
        id: CONT_SMA_1,
        event_id: EVENT_ID,
        division: 'SMA',
        display_number: 1,
        school_name: 'SMAN 3 Jakarta',
        team_name: 'Bramasta',
        origin_city: 'Jakarta',
        photo_url: null,
      },
    ],
    voteCategories: [
      {
        id: VOTE_CAT_SMP,
        event_id: EVENT_ID,
        division: 'SMP',
        name: 'Pasukan Terfavorit SMP',
        sort_order: 1,
      },
      {
        id: VOTE_CAT_SMA,
        event_id: EVENT_ID,
        division: 'SMA',
        name: 'Pasukan Terfavorit SMA',
        sort_order: 1,
      },
    ],
    votes: [
      {
        id: 'v1',
        event_id: EVENT_ID,
        vote_category_id: VOTE_CAT_SMP,
        contingent_id: CONT_SMP_1,
        user_id: 'u1',
        transaction_id: null,
        source: 'free_google',
        vote_weight: 1,
        ip_address: null,
        device_fingerprint: null,
        created_at: '2026-12-10T09:00:00Z',
      },
      {
        id: 'v2',
        event_id: EVENT_ID,
        vote_category_id: VOTE_CAT_SMP,
        contingent_id: CONT_SMP_1,
        user_id: null,
        transaction_id: 'tx-paid-1',
        source: 'paid_qris',
        vote_weight: 5,
        ip_address: null,
        device_fingerprint: null,
        created_at: '2026-12-10T09:30:00Z',
      },
      {
        id: 'v3',
        event_id: EVENT_ID,
        vote_category_id: VOTE_CAT_SMA,
        contingent_id: CONT_SMA_1,
        user_id: 'u2',
        transaction_id: null,
        source: 'free_google',
        vote_weight: 1,
        ip_address: null,
        device_fingerprint: null,
        created_at: '2026-12-10T10:00:00Z',
      },
    ],
    voteTotals: [
      {
        contingent_id: CONT_SMP_1,
        vote_category_id: VOTE_CAT_SMP,
        total_votes: 6,
        updated_at: '2026-12-10T09:30:00Z',
      },
      {
        contingent_id: CONT_SMA_1,
        vote_category_id: VOTE_CAT_SMA,
        total_votes: 1,
        updated_at: '2026-12-10T10:00:00Z',
      },
    ],
    transactions: [
      {
        id: 'tx-paid-1',
        order_id: 'ORD-PAID-001',
        event_id: EVENT_ID,
        vote_category_id: VOTE_CAT_SMP,
        contingent_id: CONT_SMP_1,
        user_id: null,
        voter_name: 'Alumni A',
        support_message: 'Semangat!',
        vote_quantity: 5,
        amount: 10000,
        status: 'PAID',
        qris_payload: null,
        qris_url: null,
        paid_at: '2026-12-10T09:30:00Z',
        expires_at: '2026-12-10T09:45:00Z',
        created_at: '2026-12-10T09:25:00Z',
      },
      {
        id: 'tx-late-1',
        order_id: 'ORD-LATE-999',
        event_id: EVENT_ID,
        vote_category_id: VOTE_CAT_SMA,
        contingent_id: CONT_SMA_1,
        user_id: null,
        voter_name: '=CMD("evil")',
        support_message: '\t+refund-check',
        vote_quantity: 10,
        amount: 20000,
        status: 'LATE_PAID',
        qris_payload: null,
        qris_url: null,
        paid_at: '2026-12-10T18:02:00Z',
        expires_at: '2026-12-10T18:01:00Z',
        created_at: '2026-12-10T17:55:00Z',
      },
    ],
    generatedAt: '2026-12-10T19:00:00Z',
    generatedBy: 'Panitia Utama',
  };
}

describe('Berita Acara Excel & PDF Exports', () => {
  describe('sanitizeSpreadsheetCell', () => {
    it('escapes formula injection prefixes even after leading whitespace', () => {
      expect(sanitizeSpreadsheetCell('=1+1')).toBe("'=1+1");
      expect(sanitizeSpreadsheetCell('+SUM(A1:A2)')).toBe("'+SUM(A1:A2)");
      expect(sanitizeSpreadsheetCell('-10+20')).toBe("'-10+20");
      expect(sanitizeSpreadsheetCell('@cmd')).toBe("'@cmd");
      expect(sanitizeSpreadsheetCell('\t=1+1')).toBe("'\t=1+1");
      expect(sanitizeSpreadsheetCell('\r=1+1')).toBe("'\r=1+1");
      expect(sanitizeSpreadsheetCell('   =HYPERLINK("x","y")')).toBe(
        '\'   =HYPERLINK("x","y")'
      );
      expect(sanitizeSpreadsheetCell('  \t+evil')).toBe("'  \t+evil");
    });

    it('preserves normal strings and numeric values', () => {
      expect(sanitizeSpreadsheetCell('SMPN 1 Bandung')).toBe('SMPN 1 Bandung');
      expect(sanitizeSpreadsheetCell('Pasukan Rajawali - Timur')).toBe(
        'Pasukan Rajawali - Timur'
      );
      expect(sanitizeSpreadsheetCell(345)).toBe(345);
      expect(sanitizeSpreadsheetCell(null)).toBeNull();
    });
  });

  describe('buildJuryExcelWorkbook', () => {
    it('creates separate Rekap SMP and Rekap SMA sheets with slot columns, penalties, final score, and category winners', async () => {
      const workbook = buildJuryExcelWorkbook(makeSampleJuryData());

      const smpSheet = workbook.getWorksheet('Rekap SMP');
      const smaSheet = workbook.getWorksheet('Rekap SMA');

      expect(smpSheet).toBeDefined();
      expect(smaSheet).toBeDefined();

      const smpStrings = collectWorksheetStrings(smpSheet!);
      const smaStrings = collectWorksheetStrings(smaSheet!);

      // Division isolation
      expect(smpStrings).toContain('SMPN 1 Bandung');
      expect(smpStrings).not.toContain('SMAN 3 Jakarta');
      expect(smaStrings).toContain('SMAN 3 Jakarta');
      expect(smaStrings).not.toContain('SMPN 1 Bandung');

      // Per-slot headers & category winners section
      expect(smpStrings.some((s) => s.includes('Juri PBB'))).toBe(true);
      expect(smpStrings.some((s) => s.includes('Juri Utama'))).toBe(true);
      expect(smpStrings.some((s) => s.includes('Nilai Akhir'))).toBe(true);
      expect(smpStrings.some((s) => s.includes('JUARA KATEGORI'))).toBe(true);

      // Formula injection cells must be escaped with leading apostrophe
      expect(
        smpStrings.some((s) => s === '\'=HYPERLINK("http://evil.example","SMPN 2")')
      ).toBe(true);
      expect(smpStrings.some((s) => s === '\'  +CMD("calc")')).toBe(true);
      expect(smpStrings.some((s) => s === "'@SUM(A1:A2)")).toBe(true);
      expect(smpStrings.some((s) => s === "'-Melewati garis lapangan")).toBe(true);

      // Numeric final score for SMPN 1 Bandung: (90+85+92+88) - 10 = 345
      let foundFinalScore345 = false;
      smpSheet!.eachRow((row) => {
        row.eachCell((cell) => {
          if (cell.value === 345) {
            foundFinalScore345 = true;
          }
        });
      });
      expect(foundFinalScore345).toBe(true);

      const buffer = await buildJuryExcelBuffer(makeSampleJuryData());
      expect(Buffer.isBuffer(buffer)).toBe(true);
      expect(buffer.subarray(0, 2).toString('utf8')).toBe('PK');
    });
  });

  describe('buildVotingExcelWorkbook', () => {
    it('creates division category recap sheets and dedicated Transaksi LATE_PAID (Refund) sheet', async () => {
      const workbook = buildVotingExcelWorkbook(makeSampleVotingData());

      const smpSheet = workbook.getWorksheet('Rekap Voting SMP');
      const smaSheet = workbook.getWorksheet('Rekap Voting SMA');
      const lateSheet = workbook.getWorksheet('Transaksi LATE_PAID (Refund)');

      expect(smpSheet).toBeDefined();
      expect(smaSheet).toBeDefined();
      expect(lateSheet).toBeDefined();

      const smpStrings = collectWorksheetStrings(smpSheet!);
      const smaStrings = collectWorksheetStrings(smaSheet!);
      const lateStrings = collectWorksheetStrings(lateSheet!);

      expect(smpStrings).toContain('Pasukan Terfavorit SMP');
      expect(smpStrings).toContain('SMPN 1 Bandung');
      expect(smaStrings).toContain('Pasukan Terfavorit SMA');
      expect(smaStrings).toContain('SMAN 3 Jakarta');

      // LATE_PAID sheet includes ORD-LATE-999 and excludes ORD-PAID-001
      expect(lateStrings).toContain('ORD-LATE-999');
      expect(lateStrings).not.toContain('ORD-PAID-001');
      // Escaped formula strings in LATE_PAID sheet
      expect(lateStrings).toContain('\'=CMD("evil")');
      expect(lateStrings).toContain("'\t+refund-check");

      const buffer = await buildVotingExcelBuffer(makeSampleVotingData());
      expect(Buffer.isBuffer(buffer)).toBe(true);
      expect(buffer.subarray(0, 2).toString('utf8')).toBe('PK');
    });
  });

  describe('PDF Berita Acara Generators', () => {
    it('buildJuryPdfBuffer returns a valid PDF buffer starting with %PDF-', () => {
      const pdfBuffer = buildJuryPdfBuffer(makeSampleJuryData());
      expect(Buffer.isBuffer(pdfBuffer)).toBe(true);
      expect(pdfBuffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
      expect(pdfBuffer.byteLength).toBeGreaterThan(1000);
    });

    it('buildVotingPdfBuffer returns a valid PDF buffer starting with %PDF-', () => {
      const pdfBuffer = buildVotingPdfBuffer(makeSampleVotingData());
      expect(Buffer.isBuffer(pdfBuffer)).toBe(true);
      expect(pdfBuffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
      expect(pdfBuffer.byteLength).toBeGreaterThan(1000);
    });
  });
});
