import ExcelJS from 'exceljs';
import {
  buildJuryDivisionReport,
  buildLatePaidRefundRows,
  buildVotingDivisionReport,
  formatDateTimeId,
  formatIdr,
  type JuryExportData,
  type VotingExportData,
} from './shared';
import type { Division } from '@/types/domain';

export type { JuryExportData, VotingExportData };

const FORMULA_INJECTION_REGEX = /^[ ]*[=+\-@\t\r]/;

/**
 * Prevents spreadsheet formula injection by prefixing any string that starts
 * with =, +, -, @, tab, or carriage return (including after leading spaces) with '.
 */
export function sanitizeSpreadsheetCell(value: string): string;
export function sanitizeSpreadsheetCell(value: number): number;
export function sanitizeSpreadsheetCell(value: boolean): boolean;
export function sanitizeSpreadsheetCell(value: null | undefined): null;
export function sanitizeSpreadsheetCell(
  value: string | number | boolean | null | undefined
): string | number | boolean | null;
export function sanitizeSpreadsheetCell(
  value: string | number | boolean | null | undefined
): string | number | boolean | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'string') {
    if (FORMULA_INJECTION_REGEX.test(value) || /^\s+[=+\-@]/.test(value)) {
      return `'${value}`;
    }
    return value;
  }
  return value;
}

function sanitizeRow(
  cells: Array<string | number | boolean | null | undefined>
): Array<string | number | boolean | null> {
  return cells.map((cell) => sanitizeSpreadsheetCell(cell));
}

function styleHeaderRow(row: ExcelJS.Row) {
  row.font = { bold: true };
  row.eachCell((cell) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFE5E7EB' },
    };
    cell.border = {
      top: { style: 'thin' },
      bottom: { style: 'medium' },
      left: { style: 'thin' },
      right: { style: 'thin' },
    };
  });
}

function autoSizeColumns(sheet: ExcelJS.Worksheet) {
  sheet.columns?.forEach((column) => {
    if (!column || typeof column.eachCell !== 'function') {
      return;
    }
    let maxLen = 10;
    column.eachCell({ includeEmpty: false }, (cell) => {
      const len = String(cell.value ?? '').length;
      if (len > maxLen) {
        maxLen = Math.min(len + 3, 44);
      }
    });
    column.width = maxLen;
  });
}

function populateJuryDivisionSheet(
  workbook: ExcelJS.Workbook,
  data: JuryExportData,
  division: Division
) {
  const sheet = workbook.addWorksheet(`Rekap ${division}`);
  const report = buildJuryDivisionReport(data, division);
  const generatedAt = formatDateTimeId(
    data.generatedAt ?? new Date().toISOString()
  );

  const titleRow = sheet.addRow(
    sanitizeRow([`BERITA ACARA PENILAIAN DEWAN JURI - DIVISI ${division}`])
  );
  titleRow.font = { bold: true, size: 13 };
  sheet.addRow(
    sanitizeRow([
      'Event',
      data.event.name,
      'Slug',
      data.event.slug,
      'Status Juri',
      data.event.is_jury_locked ? 'TERKUNCI' : 'TERBUKA',
    ])
  );
  sheet.addRow(
    sanitizeRow([
      'Dicetak Pada',
      generatedAt,
      'Admin Pencetak',
      data.generatedBy ?? 'Panitia',
    ])
  );
  sheet.addRow([]);

  // Main overall & per-slot / per-category matrix
  const headers: string[] = [
    'Peringkat',
    'No. Tampil',
    'Sekolah',
    'Nama Tim',
    'Kota/Kab',
  ];

  for (let slot = 1; slot <= data.event.jury_count; slot++) {
    const slotLabel = report.slotLabels[slot - 1] ?? `Juri ${slot}`;
    for (const cat of report.sortedCategories) {
      headers.push(`${slotLabel} - ${cat.name}`);
    }
    headers.push(`${slotLabel} Subtotal`);
  }

  for (const cat of report.sortedCategories) {
    headers.push(`Total ${cat.name}`);
  }
  headers.push('Nilai Kotor', 'Total Penalti', 'Nilai Akhir', 'Slot Selesai');

  const tableHead = sheet.addRow(sanitizeRow(headers));
  styleHeaderRow(tableHead);

  const overallRows = report.rankings.overallRankings;
  if (overallRows.length === 0) {
    sheet.addRow(
      sanitizeRow([`Belum ada pasukan terdaftar untuk divisi ${division}.`])
    );
  } else {
    for (const entry of overallRows) {
      const cells: Array<string | number | null> = [
        entry.isExactTie ? `${entry.rank} (Seri)` : entry.rank,
        `#${String(entry.displayNumber).padStart(2, '0')}`,
        entry.schoolName,
        entry.teamName ?? '-',
        entry.originCity ?? '-',
      ];

      for (let slot = 1; slot <= data.event.jury_count; slot++) {
        let slotSum = 0;
        let hasAny = false;
        for (const cat of report.sortedCategories) {
          const val = report.scoreLookup.get(
            `${entry.contingentId}:${slot}:${cat.id}`
          );
          if (val !== undefined) {
            cells.push(val);
            slotSum += val;
            hasAny = true;
          } else {
            cells.push('-');
          }
        }
        cells.push(hasAny ? slotSum : '-');
      }

      for (const cat of report.sortedCategories) {
        cells.push(entry.categoryTotals[cat.id] ?? 0);
      }

      cells.push(
        entry.grossScore,
        entry.totalPenalty,
        entry.finalScore,
        `${entry.completedSlots}/${entry.juryCount}`
      );

      sheet.addRow(sanitizeRow(cells));
    }
  }

  sheet.addRow([]);

  // Category winners section
  const catSectionTitle = sheet.addRow(
    sanitizeRow([`JUARA KATEGORI DIVISI ${division}`])
  );
  catSectionTitle.font = { bold: true, size: 12 };
  const catHeader = sheet.addRow(
    sanitizeRow([
      'Kategori',
      'Peringkat',
      'No. Tampil',
      'Sekolah',
      'Nama Tim',
      'Total Nilai Kategori',
    ])
  );
  styleHeaderRow(catHeader);

  if (report.rankings.categoryRankings.length === 0) {
    sheet.addRow(sanitizeRow(['Belum ada kategori penilaian juri.']));
  } else {
    for (const group of report.rankings.categoryRankings) {
      const topRows = group.rankings.slice(0, 3);
      if (topRows.length === 0) {
        sheet.addRow(sanitizeRow([group.categoryName, '-', '-', 'Belum ada data']));
      } else {
        for (const r of topRows) {
          sheet.addRow(
            sanitizeRow([
              group.categoryName,
              r.isExactTie ? `Juara ${r.rank} (Seri)` : `Juara ${r.rank}`,
              `#${String(r.displayNumber).padStart(2, '0')}`,
              r.schoolName,
              r.teamName ?? '-',
              r.score,
            ])
          );
        }
      }
    }
  }

  sheet.addRow([]);

  // Penalties ledger
  const penaltySectionTitle = sheet.addRow(
    sanitizeRow([`DAFTAR PENALTI DIVISI ${division}`])
  );
  penaltySectionTitle.font = { bold: true, size: 12 };
  const penaltyHeader = sheet.addRow(
    sanitizeRow(['No. Tampil', 'Sekolah', 'Alasan Pengurangan', 'Poin Penalti', 'Waktu'])
  );
  styleHeaderRow(penaltyHeader);

  if (report.penalties.length === 0) {
    sheet.addRow(sanitizeRow([`Tidak ada penalti pada divisi ${division}.`]));
  } else {
    for (const penalty of report.penalties) {
      sheet.addRow(
        sanitizeRow([
          `#${String(penalty.displayNumber).padStart(2, '0')}`,
          penalty.schoolName,
          penalty.reason,
          penalty.points,
          formatDateTimeId(penalty.created_at),
        ])
      );
    }
  }

  autoSizeColumns(sheet);
}

function populateVotingDivisionSheet(
  workbook: ExcelJS.Workbook,
  data: VotingExportData,
  division: Division
) {
  const sheet = workbook.addWorksheet(`Rekap Voting ${division}`);
  const report = buildVotingDivisionReport(data, division);
  const generatedAt = formatDateTimeId(
    data.generatedAt ?? new Date().toISOString()
  );

  const titleRow = sheet.addRow(
    sanitizeRow([`BERITA ACARA VOTING PUBLIK - DIVISI ${division}`])
  );
  titleRow.font = { bold: true, size: 13 };
  sheet.addRow(
    sanitizeRow([
      'Event',
      data.event.name,
      'Harga Vote QRIS',
      formatIdr(data.event.vote_price),
      'Status Freeze',
      data.event.is_frozen ? 'FROZEN' : 'TERBUKA',
    ])
  );
  sheet.addRow(
    sanitizeRow([
      'Dicetak Pada',
      generatedAt,
      'Total Vote Gratis',
      report.totalFreeVotes,
      'Total Vote Berbayar',
      report.totalPaidVotes,
      'Total Vote Sah',
      report.totalValidVotes,
    ])
  );
  sheet.addRow([]);

  if (report.categories.length === 0) {
    sheet.addRow(
      sanitizeRow([`Belum ada kategori voting untuk divisi ${division}.`])
    );
    autoSizeColumns(sheet);
    return;
  }

  for (const catReport of report.categories) {
    const catTitle = sheet.addRow(
      sanitizeRow(['Kategori Voting', catReport.category.name])
    );
    catTitle.font = { bold: true, size: 11 };

    const headRow = sheet.addRow(
      sanitizeRow([
        'Peringkat',
        'No. Tampil',
        'Sekolah',
        'Nama Tim',
        'Vote Gratis (Google)',
        'Vote Berbayar (QRIS)',
        'Total Vote Sah',
        'Persentase (%)',
      ])
    );
    styleHeaderRow(headRow);

    if (catReport.rows.length === 0) {
      sheet.addRow(sanitizeRow(['Belum ada kontingen di divisi ini.']));
    } else {
      for (const row of catReport.rows) {
        sheet.addRow(
          sanitizeRow([
            row.rank,
            `#${String(row.displayNumber).padStart(2, '0')}`,
            row.schoolName,
            row.teamName ?? '-',
            row.freeVotes,
            row.paidVotes,
            row.totalValidVotes,
            row.percentage,
          ])
        );
      }
      const totalRow = sheet.addRow(
        sanitizeRow([
          '',
          '',
          'TOTAL KATEGORI',
          catReport.category.name,
          catReport.totalFreeVotes,
          catReport.totalPaidVotes,
          catReport.totalValidVotes,
          catReport.totalValidVotes > 0 ? 100 : 0,
        ])
      );
      totalRow.font = { bold: true };
    }

    sheet.addRow([]);
  }

  autoSizeColumns(sheet);
}

function populateLatePaidSheet(
  workbook: ExcelJS.Workbook,
  data: VotingExportData
) {
  const sheet = workbook.addWorksheet('Transaksi LATE_PAID (Refund)');
  const lateRows = buildLatePaidRefundRows(data);
  const totalRefundAmount = lateRows.reduce((sum, r) => sum + r.amount, 0);

  const titleRow = sheet.addRow(
    sanitizeRow(['DAFTAR TRANSAKSI LATE_PAID (REKONSILIASI REFUND)'])
  );
  titleRow.font = { bold: true, size: 13 };
  sheet.addRow(
    sanitizeRow([
      'Event',
      data.event.name,
      'Jumlah Transaksi',
      lateRows.length,
      'Total Nominal Refund',
      formatIdr(totalRefundAmount),
    ])
  );
  sheet.addRow([]);

  const headRow = sheet.addRow(
    sanitizeRow([
      'No',
      'Order ID',
      'Waktu Bayar',
      'Waktu Kedaluwarsa',
      'Divisi',
      'Pasukan',
      'Kategori Vote',
      'Nama Pemilih',
      'Pesan Dukungan',
      'Jumlah Vote',
      'Nominal (IDR)',
      'Status',
    ])
  );
  styleHeaderRow(headRow);

  if (lateRows.length === 0) {
    sheet.addRow(
      sanitizeRow(['Tidak ada transaksi LATE_PAID yang memerlukan refund.'])
    );
  } else {
    lateRows.forEach((row, index) => {
      sheet.addRow(
        sanitizeRow([
          index + 1,
          row.orderId,
          formatDateTimeId(row.paidAt),
          formatDateTimeId(row.expiresAt),
          row.division,
          row.contingentLabel,
          row.categoryName,
          row.voterName ?? '-',
          row.supportMessage ?? '-',
          row.voteQuantity,
          row.amount,
          row.status,
        ])
      );
    });
  }

  autoSizeColumns(sheet);
}

/**
 * Builds an ExcelJS Workbook for Jury Scoring Berita Acara with separate Rekap SMP and Rekap SMA sheets.
 */
export function buildJuryExcelWorkbook(data: JuryExportData): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'E-Voting & Penilaian Juri LKBB Paskibra';
  workbook.created = data.generatedAt ? new Date(data.generatedAt) : new Date();

  populateJuryDivisionSheet(workbook, data, 'SMP');
  populateJuryDivisionSheet(workbook, data, 'SMA');

  return workbook;
}

/**
 * Serializes the Jury Scoring Excel Workbook into a Buffer (.xlsx).
 */
export async function buildJuryExcelBuffer(data: JuryExportData): Promise<Buffer> {
  const workbook = buildJuryExcelWorkbook(data);
  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

/**
 * Builds an ExcelJS Workbook for Public Voting Berita Acara with SMP/SMA category recaps and LATE_PAID refund sheet.
 */
export function buildVotingExcelWorkbook(data: VotingExportData): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'E-Voting & Penilaian Juri LKBB Paskibra';
  workbook.created = data.generatedAt ? new Date(data.generatedAt) : new Date();

  populateVotingDivisionSheet(workbook, data, 'SMP');
  populateVotingDivisionSheet(workbook, data, 'SMA');
  populateLatePaidSheet(workbook, data);

  return workbook;
}

/**
 * Serializes the Public Voting Excel Workbook into a Buffer (.xlsx).
 */
export async function buildVotingExcelBuffer(data: VotingExportData): Promise<Buffer> {
  const workbook = buildVotingExcelWorkbook(data);
  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
