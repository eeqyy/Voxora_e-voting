import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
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

interface JsPdfWithAutoTable extends jsPDF {
  lastAutoTable?: {
    finalY?: number;
  };
}

function getNextY(doc: JsPdfWithAutoTable, fallbackY: number): number {
  const lastY = doc.lastAutoTable?.finalY;
  return typeof lastY === 'number' ? lastY + 8 : fallbackY;
}

function addDocumentHeader(
  doc: JsPdfWithAutoTable,
  title: string,
  subtitleLines: string[]
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(title, 14, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  let y = 22;
  for (const line of subtitleLines) {
    doc.text(line, 14, y);
    y += 4.5;
  }

  doc.setDrawColor(40, 40, 40);
  doc.setLineWidth(0.5);
  doc.line(14, y + 1, pageWidth - 14, y + 1);
  return y + 7;
}

function renderJuryDivisionSection(
  doc: JsPdfWithAutoTable,
  data: JuryExportData,
  division: Division,
  startY: number
): number {
  const report = buildJuryDivisionReport(data, division);
  let y = startY;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(`DIVISI ${division}`, 14, y);
  y += 4;

  // Table 1: Overall Rankings & Category Totals
  const overallHead = [
    'Rank',
    'No.',
    'Sekolah / Tim',
    ...report.sortedCategories.map((c) => c.name),
    'Kotor',
    'Penalti',
    'Akhir',
    'Slot',
  ];

  const overallBody =
    report.rankings.overallRankings.length === 0
      ? [['-', '-', `Belum ada pasukan di divisi ${division}`, ...report.sortedCategories.map(() => '-'), '-', '-', '-', '-']]
      : report.rankings.overallRankings.map((entry) => [
          entry.isExactTie ? `${entry.rank}*` : String(entry.rank),
          `#${String(entry.displayNumber).padStart(2, '0')}`,
          entry.teamName
            ? `${entry.schoolName} (${entry.teamName})`
            : entry.schoolName,
          ...report.sortedCategories.map((c) =>
            String(entry.categoryTotals[c.id] ?? 0)
          ),
          String(entry.grossScore),
          String(entry.totalPenalty),
          String(entry.finalScore),
          `${entry.completedSlots}/${entry.juryCount}`,
        ]);

  autoTable(doc, {
    startY: y,
    head: [overallHead],
    body: overallBody,
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [32, 32, 36], textColor: [255, 255, 255] },
    margin: { left: 14, right: 14 },
  });

  y = getNextY(doc, y + 20);

  // Table 2: Per-Slot & Per-Category Matrix
  if (report.rankings.overallRankings.length > 0 && report.sortedCategories.length > 0) {
    if (y > doc.internal.pageSize.getHeight() - 45) {
      doc.addPage();
      y = 16;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(`Rincian Nilai Per Slot Juri - Divisi ${division}`, 14, y);
    y += 3;

    const slotHead = [
      'No.',
      'Sekolah',
      'Slot Juri',
      ...report.sortedCategories.map((c) => c.name),
      'Subtotal Slot',
    ];

    const slotBody: string[][] = [];
    for (const entry of report.rankings.overallRankings) {
      for (let slot = 1; slot <= data.event.jury_count; slot++) {
        const slotLabel = report.slotLabels[slot - 1] ?? `Juri ${slot}`;
        let subtotal = 0;
        let hasAny = false;
        const catCells = report.sortedCategories.map((cat) => {
          const val = report.scoreLookup.get(
            `${entry.contingentId}:${slot}:${cat.id}`
          );
          if (val !== undefined) {
            subtotal += val;
            hasAny = true;
            return String(val);
          }
          return '-';
        });
        slotBody.push([
          `#${String(entry.displayNumber).padStart(2, '0')}`,
          entry.schoolName,
          slotLabel,
          ...catCells,
          hasAny ? String(subtotal) : '-',
        ]);
      }
    }

    autoTable(doc, {
      startY: y,
      head: [slotHead],
      body: slotBody,
      theme: 'striped',
      styles: { fontSize: 7.5, cellPadding: 1.8 },
      headStyles: { fillColor: [64, 64, 70], textColor: [255, 255, 255] },
      margin: { left: 14, right: 14 },
    });

    y = getNextY(doc, y + 20);
  }

  // Table 3: Juara Kategori
  if (y > doc.internal.pageSize.getHeight() - 45) {
    doc.addPage();
    y = 16;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`Juara Kategori - Divisi ${division}`, 14, y);
  y += 3;

  const winnerBody: string[][] = [];
  for (const group of report.rankings.categoryRankings) {
    const top = group.rankings.slice(0, 3);
    if (top.length === 0) {
      winnerBody.push([group.categoryName, '-', '-', 'Belum ada data', '0']);
    } else {
      for (const row of top) {
        winnerBody.push([
          group.categoryName,
          row.isExactTie ? `Juara ${row.rank} (Seri)` : `Juara ${row.rank}`,
          `#${String(row.displayNumber).padStart(2, '0')}`,
          row.teamName ? `${row.schoolName} (${row.teamName})` : row.schoolName,
          String(row.score),
        ]);
      }
    }
  }

  autoTable(doc, {
    startY: y,
    head: [['Kategori', 'Peringkat', 'No.', 'Sekolah / Tim', 'Nilai']],
    body:
      winnerBody.length > 0
        ? winnerBody
        : [['-', '-', '-', 'Belum ada kategori penilaian', '-']],
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [32, 32, 36], textColor: [255, 255, 255] },
    margin: { left: 14, right: 14 },
  });

  y = getNextY(doc, y + 20);

  // Table 4: Penalties
  if (report.penalties.length > 0) {
    if (y > doc.internal.pageSize.getHeight() - 40) {
      doc.addPage();
      y = 16;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(`Catatan Penalti - Divisi ${division}`, 14, y);
    y += 3;

    autoTable(doc, {
      startY: y,
      head: [['No.', 'Sekolah', 'Alasan Penalti', 'Poin', 'Waktu']],
      body: report.penalties.map((p) => [
        `#${String(p.displayNumber).padStart(2, '0')}`,
        p.schoolName,
        p.reason,
        `-${p.points}`,
        formatDateTimeId(p.created_at),
      ]),
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: [140, 45, 35], textColor: [255, 255, 255] },
      margin: { left: 14, right: 14 },
    });

    y = getNextY(doc, y + 20);
  }

  return y;
}

function addSignatureBlocks(
  doc: JsPdfWithAutoTable,
  leftTitle: string,
  rightTitle: string,
  startY: number
) {
  const pageHeight = doc.internal.pageSize.getHeight();
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = startY;

  if (y > pageHeight - 44) {
    doc.addPage();
    y = 20;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('Disahkan dan ditandatangani sebagai dokumen resmi hasil perlombaan:', 14, y);
  y += 8;

  const leftX = 24;
  const rightX = pageWidth - 88;

  doc.setFont('helvetica', 'bold');
  doc.text(leftTitle, leftX, y);
  doc.text(rightTitle, rightX, y);

  doc.setFont('helvetica', 'normal');
  doc.text('( ........................................ )', leftX, y + 22);
  doc.text('( ........................................ )', rightX, y + 22);
}

/**
 * Generates a PDF Buffer for Jury Scoring Berita Acara (SMP & SMA sections,
 * slot/category matrix, penalties, category winners, and signature blocks).
 */
export function buildJuryPdfBuffer(data: JuryExportData): Buffer {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  }) as JsPdfWithAutoTable;

  const generatedAt = formatDateTimeId(
    data.generatedAt ?? new Date().toISOString()
  );

  const smpStartY = addDocumentHeader(doc, 'BERITA ACARA PENILAIAN DEWAN JURI', [
    `Event: ${data.event.name} (${data.event.slug}) | Status Juri: ${
      data.event.is_jury_locked ? 'TERKUNCI' : 'TERBUKA'
    }`,
    `Dicetak pada: ${generatedAt} | Pencetak: ${data.generatedBy ?? 'Panitia'}`,
  ]);

  renderJuryDivisionSection(doc, data, 'SMP', smpStartY);

  doc.addPage();
  const smaStartY = addDocumentHeader(
    doc,
    'BERITA ACARA PENILAIAN DEWAN JURI (LANJUTAN)',
    [`Event: ${data.event.name} | Divisi SMA`]
  );
  const finalY = renderJuryDivisionSection(doc, data, 'SMA', smaStartY);

  addSignatureBlocks(doc, 'Perwakilan Dewan Juri', 'Ketua Panitia', finalY + 4);

  return Buffer.from(doc.output('arraybuffer'));
}

function renderVotingDivisionSection(
  doc: JsPdfWithAutoTable,
  data: VotingExportData,
  division: Division,
  startY: number
): number {
  const report = buildVotingDivisionReport(data, division);
  let y = startY;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(
    `DIVISI ${division} (Gratis: ${report.totalFreeVotes} | Berbayar: ${report.totalPaidVotes} | Total Sah: ${report.totalValidVotes})`,
    14,
    y
  );
  y += 5;

  if (report.categories.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(`Belum ada kategori voting untuk divisi ${division}.`, 14, y);
    return y + 8;
  }

  for (const catReport of report.categories) {
    if (y > doc.internal.pageSize.getHeight() - 45) {
      doc.addPage();
      y = 16;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(`Kategori: ${catReport.category.name}`, 14, y);
    y += 3;

    const body =
      catReport.rows.length === 0
        ? [['-', '-', 'Belum ada kontingen', '0', '0', '0', '0%']]
        : catReport.rows.map((row) => [
            String(row.rank),
            `#${String(row.displayNumber).padStart(2, '0')}`,
            row.teamName
              ? `${row.schoolName} (${row.teamName})`
              : row.schoolName,
            String(row.freeVotes),
            String(row.paidVotes),
            String(row.totalValidVotes),
            `${row.percentage}%`,
          ]);

    autoTable(doc, {
      startY: y,
      head: [
        [
          'Rank',
          'No.',
          'Sekolah / Tim',
          'Gratis (Google)',
          'Berbayar (QRIS)',
          'Total Sah',
          'Persentase',
        ],
      ],
      body,
      theme: 'grid',
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: [32, 32, 36], textColor: [255, 255, 255] },
      margin: { left: 14, right: 14 },
    });

    y = getNextY(doc, y + 18);
  }

  return y;
}

/**
 * Generates a PDF Buffer for Public Voting Berita Acara (SMP & SMA categories,
 * free_google vs paid_qris breakdown, LATE_PAID refund list, and signature blocks).
 */
export function buildVotingPdfBuffer(data: VotingExportData): Buffer {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  }) as JsPdfWithAutoTable;

  const generatedAt = formatDateTimeId(
    data.generatedAt ?? new Date().toISOString()
  );

  let y = addDocumentHeader(doc, 'BERITA ACARA REKAPITULASI VOTING PUBLIK', [
    `Event: ${data.event.name} (${data.event.slug}) | Tarif QRIS: ${formatIdr(
      data.event.vote_price
    )}`,
    `Jadwal Voting: ${formatDateTimeId(data.event.voting_start_at)} s.d. ${formatDateTimeId(
      data.event.voting_end_at
    )}`,
    `Dicetak pada: ${generatedAt} | Status Freeze: ${
      data.event.is_frozen ? 'FROZEN' : 'TERBUKA'
    }`,
  ]);

  y = renderVotingDivisionSection(doc, data, 'SMP', y);

  if (y > doc.internal.pageSize.getHeight() - 60) {
    doc.addPage();
    y = 16;
  } else {
    y += 4;
  }

  y = renderVotingDivisionSection(doc, data, 'SMA', y);

  // LATE_PAID refund transactions section
  const lateRows = buildLatePaidRefundRows(data);
  if (y > doc.internal.pageSize.getHeight() - 50) {
    doc.addPage();
    y = 16;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('DAFTAR TRANSAKSI LATE_PAID (PERLU REFUND)', 14, y);
  y += 4;

  if (lateRows.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(
      'Tidak ada transaksi LATE_PAID yang memerlukan pengembalian dana.',
      14,
      y
    );
    y += 10;
  } else {
    autoTable(doc, {
      startY: y,
      head: [
        [
          'Order ID',
          'Divisi',
          'Pasukan',
          'Kategori',
          'Pemilih',
          'Nominal',
          'Waktu Bayar',
        ],
      ],
      body: lateRows.map((row) => [
        row.orderId,
        row.division,
        row.contingentLabel,
        row.categoryName,
        row.voterName ?? '-',
        formatIdr(row.amount),
        formatDateTimeId(row.paidAt),
      ]),
      theme: 'grid',
      styles: { fontSize: 7.5, cellPadding: 1.8 },
      headStyles: { fillColor: [140, 45, 35], textColor: [255, 255, 255] },
      margin: { left: 14, right: 14 },
    });
    y = getNextY(doc, y + 20);
  }

  addSignatureBlocks(doc, 'Ketua Panitia', 'Bendahara / Verifikator QRIS', y + 2);

  return Buffer.from(doc.output('arraybuffer'));
}
