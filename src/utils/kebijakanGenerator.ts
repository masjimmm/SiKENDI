import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { KebijakanDocumentData } from '../types/qr';
import { OFFICIAL_DEPARTMENT_UNIT_CODES, OFFICIAL_DIVISIONS } from '../data/masterData';
import { generateOfficialTemplateDocxBlob } from './officialTemplateDocxGenerator';

function formatIdSlashDate(isoOrText?: string): string {
  const raw = (isoOrText ?? '').trim();
  if (!raw) return '—';
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  return raw;
}

async function fetchHealthcareLogoDataUrl(): Promise<string | null> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return null;
  for (const url of [
    '/assets/templates/mayapada-healthcare-logo.jpg',
    '/assets/aistudio/LOGO_684a4f40.png',
    '/assets/mayapada-logo.png',
  ]) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const blob = await res.blob();
      if (blob.size < 100) continue;
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject());
        reader.onerror = () => reject();
        reader.readAsDataURL(blob);
      });
      return dataUrl;
    } catch {
      // try next
    }
  }
  return null;
}

/**
 * Generates an official MHKN Kebijakan Word (.docx) Blob from structured KebijakanDocumentData.
 */
export async function generateKebijakanDocxBlob(data: KebijakanDocumentData): Promise<Blob> {
  const { blob } = await generateOfficialTemplateDocxBlob({
    category: 'Kebijakan',
    unit: data.unit,
    title: data.title,
    docNumber: data.docNumber,
    kebijakanData: data,
  });
  return blob;
}

/**
 * Generates a synced 1:1 PDF Data URI mirroring the official MHKN Kebijakan format
 * (Navy Banner, 4-column Header Metadata Table, 4-column Riwayat Perubahan Table,
 * Daftar Isi, Sections 1-8, Kode Divisi/Departemen/Unit Table, and 5-column APPROVAL Table).
 */
export async function generateKebijakanPdfDataUri(data: KebijakanDocumentData): Promise<string> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 20;
  const contentW = pageW - marginX * 2;
  const logoDataUrl = await fetchHealthcareLogoDataUrl();

  const resolvedTitle = data.title.trim() || 'JUDUL KEBIJAKAN';
  const docNo = data.docNumber.trim() || 'Diisi oleh Admin QR';
  const revNo = data.revisionNumber?.trim() || '00';

  // === PAGE 1: Banner + Header Metadata Table + Riwayat Perubahan ===
  let cursorY = 18;
  doc.setFillColor(11, 33, 84);
  doc.rect(marginX, cursorY, contentW, 14, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('times', 'bold');
  doc.setFontSize(13);
  const bannerLines = doc.splitTextToSize(resolvedTitle.toUpperCase(), contentW - 8);
  doc.text(bannerLines, pageW / 2, cursorY + 8.5, { align: 'center' });
  cursorY += 18;

  doc.setTextColor(0, 0, 0);
  const levelLines = [
    `${data.level === 'System' ? '[X]' : '[ ]'} System`,
    `${data.level === 'Organization' ? '[X]' : '[ ]'} Organization`,
    `${data.level === 'Division' ? '[X]' : '[ ]'} Division`,
    `${data.level === 'Department' ? '[X]' : '[ ]'} Departement`,
  ].join('\n');

  const catLines = [
    `${data.kebijakanCategory === 'Clinical' ? '[X]' : '[ ]'} Clinical`,
    `${data.kebijakanCategory === 'Manajemen' ? '[X]' : '[ ]'} Manajemen`,
    `${data.kebijakanCategory === 'Regulatory' ? '[X]' : '[ ]'} Regulatory`,
  ].join('\n');

  const reviewCycleLine = `SIKLUS REVIEW: ${data.reviewCycle === '1 Tahun' ? '[X]' : '[ ]'} 1 Tahun   ${
    data.reviewCycle === '3 Tahun' ? '[X]' : '[ ]'
  } 3 Tahun\nTANGGAL REVIEW TERAKHIR: ${formatIdSlashDate(data.lastReviewDate)}`;

  const replacesLine = `MENGGANTIKAN JUDUL: ${data.replacesTitle?.trim() || 'Nil'}\nTANGGAL EFEKTIF: ${
    data.replacesEffectiveDate?.trim() ? formatIdSlashDate(data.replacesEffectiveDate) : 'Nil'
  }`;

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: {
      font: 'times',
      fontSize: 9.5,
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.25,
      cellPadding: 2.5,
      valign: 'top',
    },
    columnStyles: {
      0: { cellWidth: contentW * 0.31 },
      1: { cellWidth: contentW * 0.2 },
      2: { cellWidth: contentW * 0.21 },
      3: { cellWidth: contentW * 0.28 },
    },
    body: [
      [
        { content: logoDataUrl ? '' : 'MAYAPADA HOSPITAL\nKUNINGAN', styles: { minCellHeight: 18, valign: 'middle', halign: 'center', fontStyle: 'bold' } },
        { content: `JUDUL :\n\n${resolvedTitle}`, colSpan: 2, styles: { halign: 'center' } },
        { content: `No:\n${docNo}\n\nRevisi: ${revNo}` },
      ],
      [
        { content: 'KEBIJAKAN', styles: { fontStyle: 'bold', fontSize: 12, valign: 'middle', halign: 'center', minCellHeight: 24 } },
        { content: `TINGKAT :\n${levelLines}` },
        { content: `KATEGORI :\n${catLines}` },
        {
          content: `TANGGAL TERBIT:\n${formatIdSlashDate(data.issueDate)}\n\nTANGGAL EFEKTIF:\n${formatIdSlashDate(
            data.effectiveDate
          )}`,
        },
      ],
      [
        { content: reviewCycleLine, colSpan: 2 },
        { content: replacesLine, colSpan: 2 },
      ],
    ],
    didDrawCell: (hookData) => {
      if (logoDataUrl && hookData.row.index === 0 && hookData.column.index === 0) {
        try {
          const imgType = logoDataUrl.includes('image/png') ? 'PNG' : 'JPEG';
          const pad = 2.5;
          const imgW = Math.min(36, hookData.cell.width - pad * 2);
          const imgH = imgW * 0.42;
          const x = hookData.cell.x + (hookData.cell.width - imgW) / 2;
          const y = hookData.cell.y + (hookData.cell.height - imgH) / 2;
          doc.addImage(logoDataUrl, imgType, x, y, imgW, imgH);
        } catch {
          // fallback text already safe
        }
      }
    },
  });

  cursorY = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 110) + 8;
  doc.setFont('times', 'bold');
  doc.setFontSize(10.5);
  doc.text('Riwayat Perubahan:', marginX, cursorY);
  cursorY += 3;

  const revBody =
    data.revisionHistory && data.revisionHistory.length > 0
      ? data.revisionHistory.map((r, i) => [
          String(i + 1),
          r.docNumber.trim() || docNo,
          r.revisionNumber.trim() || revNo,
          r.changeSummary.trim() || '—',
        ])
      : [['1', docNo, revNo, 'Diisi oleh Admin QR pada tahap Review QR.']];

  while (revBody.length < 6) {
    revBody.push(['', '', '', '']);
  }

  autoTable(doc, {
    startY: cursorY,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: {
      font: 'times',
      fontSize: 9.5,
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.25,
      cellPadding: 2.5,
    },
    headStyles: {
      fillColor: [255, 255, 255],
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 14, halign: 'center' },
      1: { cellWidth: 38, halign: 'center' },
      2: { cellWidth: 26, halign: 'center' },
      3: { cellWidth: contentW - 78 },
    },
    head: [['No.', 'Nomor Dokumen', 'Nomor Revisi', 'Isi Perubahan']],
    body: revBody,
  });

  // === PAGE 2: DAFTAR ISI ===
  doc.addPage();
  doc.setFont('times', 'bold');
  doc.setFontSize(13);
  doc.text('DAFTAR ISI', marginX, 24);
  doc.setFontSize(11);
  const tocItems = [
    '1.  PERNYATAAN KEBIJAKAN',
    '2.  TUJUAN',
    '3.  CAKUPAN',
    '4.  DEFINISI',
    '5.  TANGGUNG JAWAB',
    '6.  PROSEDUR',
    '7.  REFERENSI',
    '8.  LAMPIRAN',
  ];
  tocItems.forEach((item, idx) => {
    doc.text(item, marginX + 6, 36 + idx * 8);
  });

  // === PAGE 3+: ISI KEBIJAKAN ===
  doc.addPage();
  let y = 22;
  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageH - 20) {
      doc.addPage();
      y = 22;
    }
  };

  const renderSection = (heading: string, bodyText: string) => {
    ensureSpace(16);
    doc.setFont('times', 'bold');
    doc.setFontSize(11);
    doc.text(heading, marginX, y);
    y += 6;
    doc.setFont('times', 'normal');
    doc.setFontSize(10.5);
    const paragraphs = (bodyText.trim() || '—').split(/\r?\n/);
    for (const para of paragraphs) {
      const wrapped = doc.splitTextToSize(para.trim() || ' ', contentW);
      for (const line of wrapped) {
        ensureSpace(6);
        doc.text(line, marginX, y);
        y += 5.2;
      }
      y += 1.5;
    }
    y += 3;
  };

  renderSection('1. PERNYATAAN KEBIJAKAN', data.policyStatement);
  renderSection('2. TUJUAN', data.purpose);
  renderSection('3. CAKUPAN', data.scope);
  renderSection('4. DEFINISI', data.definition);
  renderSection('5. TANGGUNG JAWAB', data.responsibilities ?? data.responsibility ?? '');
  renderSection('6. PROSEDUR', data.procedure);

  if ((data.includeCodeReferenceTable ?? data.includeUnitCodeTable) !== false) {
    ensureSpace(24);
    doc.setFont('times', 'bold');
    doc.setFontSize(11);
    doc.text('Kode Divisi, Departemen dan Unit', pageW / 2, y, { align: 'center' });
    y += 4;
    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX },
      theme: 'grid',
      styles: {
        font: 'times',
        fontSize: 8.5,
        textColor: [0, 0, 0],
        lineColor: [0, 0, 0],
        lineWidth: 0.2,
        cellPadding: 1.8,
        halign: 'center',
      },
      columnStyles: {
        0: { cellWidth: 16 },
        1: { cellWidth: 34 },
        2: { cellWidth: contentW - 50 },
      },
      body: [
        [{ content: 'Kode Divisi', colSpan: 3, styles: { fontStyle: 'bold' } }],
        [
          { content: 'No', styles: { fontStyle: 'bold' } },
          { content: 'Kode', styles: { fontStyle: 'bold' } },
          { content: 'Deskripsi', styles: { fontStyle: 'bold' } },
        ],
        ...OFFICIAL_DIVISIONS.map((d) => [String(d.no), d.code, d.description]),
        [{ content: 'Kode Departemen dan Unit', colSpan: 3, styles: { fontStyle: 'bold' } }],
        [
          { content: 'No', styles: { fontStyle: 'bold' } },
          { content: 'Kode', styles: { fontStyle: 'bold' } },
          { content: 'Deskripsi', styles: { fontStyle: 'bold' } },
        ],
        ...OFFICIAL_DEPARTMENT_UNIT_CODES.map((u) => [String(u.no), u.code, u.description]),
      ],
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 40) + 8;
  }

  renderSection('7. REFERENSI', data.references);
  renderSection('8. LAMPIRAN', data.attachments);

  // === FINAL PAGE: APPROVAL TABLE ===
  doc.addPage();
  autoTable(doc, {
    startY: 26,
    margin: { left: marginX, right: marginX },
    theme: 'grid',
    styles: {
      font: 'times',
      fontSize: 10,
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.25,
      cellPadding: 3,
      valign: 'middle',
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: contentW * 0.16 },
      1: { cellWidth: contentW * 0.26 },
      2: { cellWidth: contentW * 0.26 },
      3: { cellWidth: contentW * 0.16 },
      4: { cellWidth: contentW * 0.16 },
    },
    body: [
      [
        { content: 'APPROVAL:', styles: { fillColor: [28, 59, 110], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'left' } },
        { content: '', styles: { fillColor: [28, 59, 110] } },
        { content: '', colSpan: 3, styles: { fillColor: [28, 59, 110] } },
      ],
      [
        { content: '', styles: { fontStyle: 'bold' } },
        { content: 'Name', styles: { fontStyle: 'bold' } },
        { content: 'Title', styles: { fontStyle: 'bold' } },
        { content: 'Signature', styles: { fontStyle: 'bold' } },
        { content: 'Date', styles: { fontStyle: 'bold' } },
      ],
      [
        { content: 'Prepared by', styles: { minCellHeight: 20 } },
        data.preparedBy.name || '',
        data.preparedBy.title || '',
        '',
        '',
      ],
      [
        { content: 'Reviewed by', styles: { minCellHeight: 20 } },
        data.reviewedBy.name || '',
        data.reviewedBy.title || '',
        '',
        '',
      ],
      [
        { content: 'Approved by', styles: { minCellHeight: 20 } },
        data.approvedBy.name || 'dr. Deasy Sugesty, MARS',
        data.approvedBy.title || 'Direktur Mayapada Hospital Kuningan',
        '',
        '',
      ],
    ],
  });

  // Add subtle page numbering footer on pages 2..N
  const totalPages = doc.getNumberOfPages();
  for (let p = 2; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('times', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`${docNo}  |  Halaman ${p} dari ${totalPages}`, pageW - marginX, pageH - 10, {
      align: 'right',
    });
  }

  return doc.output('datauristring');
}
