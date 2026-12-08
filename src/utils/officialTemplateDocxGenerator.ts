import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  ImageRun,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import type { DocumentCategory, HospitalUnit } from '../types/qr';

const NAVY_HEX = '0F2C59';
const MHKN_BLUE_HEX = '0065A4';
const LIGHT_SHADE_HEX = 'EEF4FA';
const BORDER_HEX = '1E293B';
const MUTED_HEX = '475569';
const FONT_FAMILY = 'Times New Roman';

const DEFAULT_DIRECTOR_NAME = 'dr. Deasy Sugesty, MARS';
const DEFAULT_DIRECTOR_TITLE = 'Direktur Mayapada Hospital Kuningan';

export interface OfficialTemplateMeta {
  category: DocumentCategory;
  subcategory?: string;
  unit?: HospitalUnit | string;
  title?: string;
  docNumber?: string;
  programPicName?: string;
}

export interface OfficialPdfReferenceInfo {
  label: string;
  pdfUrl: string | null;
  fileName: string;
  hasOfficialPdfAttachment: boolean;
}

export function getOfficialPdfReferenceInfo(
  category: DocumentCategory,
  subcategory?: string
): OfficialPdfReferenceInfo {
  if (category === 'Kebijakan') {
    return {
      label: 'Template Kebijakan Resmi MHKN',
      pdfUrl: '/assets/aistudio/CONTOH_TEMPLATE_KEBIJAKAN_BESAR_c5cf4165.pdf',
      fileName: 'Template_Resmi_Kebijakan_MHKN.docx',
      hasOfficialPdfAttachment: true,
    };
  }
  if (category === 'Panduan') {
    return {
      label: 'Template Panduan Resmi MHKN',
      pdfUrl: '/assets/aistudio/FIX_Template_Panduan_5c2de61d.pdf',
      fileName: 'Template_Resmi_Panduan_MHKN.docx',
      hasOfficialPdfAttachment: true,
    };
  }
  if (category === 'Pedoman') {
    if (subcategory === 'Pedoman Pengorganisasian') {
      return {
        label: 'Template Pedoman Pengorganisasian Resmi MHKN',
        pdfUrl: '/assets/aistudio/FIX_Template_Pedoman_Pengorganisasian_9c1245fe.pdf',
        fileName: 'Template_Resmi_Pedoman_Pengorganisasian_MHKN.docx',
        hasOfficialPdfAttachment: true,
      };
    }
    if (subcategory === 'Pedoman Kerja') {
      return {
        label: 'Template Pedoman Kerja Resmi MHKN',
        pdfUrl: '/assets/aistudio/FIX_Template_Pedoman_Kerja_14954462.pdf',
        fileName: 'Template_Resmi_Pedoman_Kerja_MHKN.docx',
        hasOfficialPdfAttachment: true,
      };
    }
    return {
      label: 'Template Pedoman Pelayanan Resmi MHKN',
      pdfUrl: '/assets/aistudio/FIX_Template_Pedoman_Pelayanan_4b1e1e1b.pdf',
      fileName: 'Template_Resmi_Pedoman_Pelayanan_MHKN.docx',
      hasOfficialPdfAttachment: true,
    };
  }
  if (category === 'Program Kerja') {
    return {
      label: 'Template Program Kerja Resmi MHKN',
      pdfUrl: '/assets/aistudio/FIX_Template_Program_Kerja_cb0a9d03.pdf',
      fileName: 'Template_Resmi_Program_Kerja_MHKN.docx',
      hasOfficialPdfAttachment: true,
    };
  }
  if (category === 'SK') {
    return {
      label: 'Template SK Tim Resmi MHKN',
      pdfUrl: '/assets/aistudio/FIX_TEMPLATE_SK_TIM_-_Copy_089e7f02.pdf',
      fileName: 'Template_Resmi_SK_Tim_MHKN.docx',
      hasOfficialPdfAttachment: true,
    };
  }
  return {
    label: 'Template Laporan Kerja Evaluasi Standar MHKN',
    pdfUrl: null,
    fileName: 'Template_Standar_Laporan_Evaluasi_MHKN.docx',
    hasOfficialPdfAttachment: false,
  };
}

let cachedLogoBytes: Uint8Array | null | undefined;

async function fetchMhknLogoBytes(): Promise<Uint8Array | null> {
  if (cachedLogoBytes !== undefined) return cachedLogoBytes;
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    cachedLogoBytes = null;
    return null;
  }
  const candidates = [
    '/assets/aistudio/LOGO_684a4f40.png',
    '/assets/mayapada-logo.png',
  ];
  for (const url of candidates) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      if (buf.byteLength > 100) {
        cachedLogoBytes = new Uint8Array(buf);
        return cachedLogoBytes;
      }
    } catch {
      // try next candidate
    }
  }
  cachedLogoBytes = null;
  return null;
}

const SOLID_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 6, color: BORDER_HEX },
  bottom: { style: BorderStyle.SINGLE, size: 6, color: BORDER_HEX },
  left: { style: BorderStyle.SINGLE, size: 6, color: BORDER_HEX },
  right: { style: BorderStyle.SINGLE, size: 6, color: BORDER_HEX },
};

const NO_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
};

function pText(
  text: string,
  opts?: {
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    size?: number;
    color?: string;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    spaceBefore?: number;
    spaceAfter?: number;
    leftIndent?: number;
  }
): Paragraph {
  return new Paragraph({
    alignment: opts?.align ?? AlignmentType.LEFT,
    spacing: {
      before: opts?.spaceBefore ?? 0,
      after: opts?.spaceAfter ?? 100,
      line: 276, // 1.15 line spacing
    },
    indent: opts?.leftIndent ? { left: opts.leftIndent } : undefined,
    children: [
      new TextRun({
        text,
        font: FONT_FAMILY,
        size: opts?.size ?? 24, // 12pt
        bold: opts?.bold ?? false,
        italics: opts?.italic ?? false,
        underline: opts?.underline ? {} : undefined,
        color: opts?.color ?? '000000',
      }),
    ],
  });
}

function makeLogoParagraph(
  logoBytes: Uint8Array | null,
  align: (typeof AlignmentType)[keyof typeof AlignmentType] = AlignmentType.LEFT,
  width = 165,
  height = 48
): Paragraph {
  if (logoBytes) {
    return new Paragraph({
      alignment: align,
      spacing: { before: 0, after: 120 },
      children: [
        new ImageRun({
          data: logoBytes,
          type: 'png',
          transformation: { width, height },
        }),
      ],
    });
  }
  return new Paragraph({
    alignment: align,
    spacing: { before: 0, after: 120 },
    children: [
      new TextRun({
        text: 'mayapada hospital',
        font: 'Arial',
        bold: true,
        size: 28,
        color: MHKN_BLUE_HEX,
      }),
      new TextRun({
        text: ' — Experience Better Care',
        font: 'Arial',
        italics: true,
        size: 18,
        color: '00A63E',
      }),
    ],
  });
}

function makeMhknHeader(logoBytes: Uint8Array | null): Header {
  return new Header({
    children: [makeLogoParagraph(logoBytes, AlignmentType.LEFT, 150, 44)],
  });
}

function makeMhknFooter(footerLabel: string): Footer {
  return new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        children: [
          new TextRun({
            text: `${footerLabel}  |  Halaman `,
            font: FONT_FAMILY,
            size: 18,
            color: MUTED_HEX,
          }),
          new TextRun({
            children: [PageNumber.CURRENT],
            font: FONT_FAMILY,
            size: 18,
            color: MUTED_HEX,
          }),
        ],
      }),
    ],
  });
}

/**
 * Standard MHKN SK Direktur page matching attached Panduan, Pedoman Pelayanan,
 * Pedoman Pengorganisasian, Pedoman Kerja, and SK Tim PDFs verbatim (points 6-8 + dr. Deasy Sugesty, MARS).
 */
function buildSkDirekturBlocks(params: {
  titlePlaceholder: string;
  tentangPrefix: string;
  kesatuText: string;
  docNumber?: string;
}): Paragraph[] {
  const numText = params.docNumber?.trim() || 'XXX/SK-DIR/MHKN/MM/YYYY';
  return [
    pText('KEPUTUSAN DIREKTUR', { bold: true, align: AlignmentType.CENTER, spaceAfter: 40 }),
    pText('MAYAPADA HOSPITAL KUNINGAN', { bold: true, align: AlignmentType.CENTER, spaceAfter: 40 }),
    pText(`NOMOR: ${numText}`, { bold: true, align: AlignmentType.CENTER, spaceAfter: 200 }),
    pText('TENTANG', { bold: true, align: AlignmentType.CENTER, spaceAfter: 40 }),
    pText(`${params.tentangPrefix}${params.titlePlaceholder}`, {
      bold: true,
      align: AlignmentType.CENTER,
      spaceAfter: 240,
    }),
    pText('Menimbang :', { spaceAfter: 60 }),
    pText('a. Bahwa ........', { leftIndent: 360, spaceAfter: 40 }),
    pText('b. Bahwa .....', { leftIndent: 360, spaceAfter: 40 }),
    pText('Dan seterusnya...', { spaceAfter: 180 }),
    pText('Mengingat :', { spaceAfter: 60 }),
    pText('1. Undang-undang ...', { leftIndent: 360, spaceAfter: 40 }),
    pText('2. Peraturan ...', { leftIndent: 360, spaceAfter: 40 }),
    pText('3. Keputusan Menteri ...', { leftIndent: 360, spaceAfter: 40 }),
    pText('4. Anggaran Dasar ...', { leftIndent: 360, spaceAfter: 40 }),
    pText('5. Peraturan ...', { leftIndent: 360, spaceAfter: 40 }),
    pText(
      '6. Keputusan Menteri Hukum dan Hak Asasi Manusia Republik Indonesia Nomor AHU-2436801.AH.01.01.TAHUN 2015, Tentang Pengesahan Badan Hukum Perseroan Terbatas PT. Sejahtera Inti Sentosa;',
      { leftIndent: 360, align: AlignmentType.JUSTIFIED, spaceAfter: 60 }
    ),
    pText(
      '7. Keputusan Kepala Unit Pengelolaan Modal dan Pelayanan Terpadu Satu Pintu Kota Administrasi Jakarta Selatan Nomor 81200142408310003 tentang Ijin Operasional Rumah Sakit Umum Mayapada Hospital Kuningan;',
      { leftIndent: 360, align: AlignmentType.JUSTIFIED, spaceAfter: 60 }
    ),
    pText(
      '8. Keputusan Direksi PT. SejahteraRaya AnugrahJaya Tbk No.019/CORP/HC/I/2023 tentang Pengangkatan Sebagai Direktur Mayapada Hospital Kuningan.',
      { leftIndent: 360, align: AlignmentType.JUSTIFIED, spaceAfter: 200 }
    ),
    pText('MEMUTUSKAN', { bold: true, align: AlignmentType.CENTER, spaceAfter: 120 }),
    pText('Menetapkan :', { spaceAfter: 60 }),
    pText(`KESATU   : ${params.kesatuText}`, { align: AlignmentType.JUSTIFIED, spaceAfter: 60 }),
    pText('KEDUA    : ....', { spaceAfter: 60 }),
    pText('KETIGA   : ...', { spaceAfter: 240 }),
    pText('Ditetapkan di : Jakarta Selatan', { spaceAfter: 40 }),
    pText('Pada tanggal  : ', { spaceAfter: 560 }),
    pText(DEFAULT_DIRECTOR_NAME, { bold: true, underline: true, spaceAfter: 40 }),
    pText(DEFAULT_DIRECTOR_TITLE, { bold: true, spaceAfter: 100 }),
  ];
}

function buildCoverBlocks(params: {
  logoBytes: Uint8Array | null;
  docTitleLine: string;
  unitLine: string;
}): Paragraph[] {
  const year = new Date().getFullYear();
  return [
    makeLogoParagraph(params.logoBytes, AlignmentType.CENTER, 210, 62),
    pText('', { spaceBefore: 1200, spaceAfter: 100 }),
    pText(params.docTitleLine.toUpperCase(), {
      bold: true,
      size: 32,
      color: NAVY_HEX,
      align: AlignmentType.CENTER,
      spaceAfter: 140,
    }),
    pText(params.unitLine.toUpperCase(), {
      bold: true,
      size: 28,
      align: AlignmentType.CENTER,
      spaceAfter: 2200,
    }),
    pText('MAYAPADA HOSPITAL KUNINGAN', {
      bold: true,
      size: 26,
      color: MHKN_BLUE_HEX,
      align: AlignmentType.CENTER,
      spaceAfter: 60,
    }),
    pText(`TAHUN ${year}`, {
      bold: true,
      size: 24,
      align: AlignmentType.CENTER,
      spaceAfter: 120,
    }),
    new Paragraph({ children: [new PageBreak()] }),
  ];
}

function buildKebijakanDoc(meta: OfficialTemplateMeta, logoBytes: Uint8Array | null): Document {
  const titleText = (meta.title?.trim() || 'KEBIJAKAN ...').toUpperCase();
  const docNo = meta.docNumber?.trim() || 'Diisi oleh QRM';

  const headerMetaTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 100, type: WidthType.PERCENTAGE },
            columnSpan: 3,
            shading: { type: ShadingType.CLEAR, color: 'auto', fill: NAVY_HEX },
            borders: SOLID_BORDERS,
            children: [
              pText(titleText, {
                bold: true,
                size: 26,
                color: 'FFFFFF',
                align: AlignmentType.CENTER,
                spaceBefore: 60,
                spaceAfter: 60,
              }),
            ],
          }),
        ],
      }),
      new TableRow({
        children: [
          new TableCell({
            width: { size: 28, type: WidthType.PERCENTAGE },
            borders: SOLID_BORDERS,
            verticalAlign: VerticalAlign.CENTER,
            children: [
              makeLogoParagraph(logoBytes, AlignmentType.CENTER, 125, 36),
              pText('KEBIJAKAN', { bold: true, size: 22, align: AlignmentType.CENTER, spaceAfter: 40 }),
            ],
          }),
          new TableCell({
            width: { size: 42, type: WidthType.PERCENTAGE },
            borders: SOLID_BORDERS,
            children: [
              pText(`JUDUL: ${meta.title?.trim() || '[Isi Judul Kebijakan]'}`, { bold: true, size: 20, spaceAfter: 60 }),
              pText('TINGKAT:', { bold: true, size: 20, spaceAfter: 20 }),
              pText('☐ System   ☐ Organization   ☐ Division   ☐ Departement', { size: 18, spaceAfter: 60 }),
              pText('KATEGORI:', { bold: true, size: 20, spaceAfter: 20 }),
              pText('☐ Clinical   ☐ Manajemen   ☐ Regulatory', { size: 18, spaceAfter: 40 }),
            ],
          }),
          new TableCell({
            width: { size: 30, type: WidthType.PERCENTAGE },
            borders: SOLID_BORDERS,
            children: [
              pText(`No: ${docNo}`, { bold: true, size: 20, spaceAfter: 60 }),
              pText('TANGGAL TERBIT:', { bold: true, size: 18, spaceAfter: 40 }),
              pText('DD / MM / YYYY', { size: 18, color: MUTED_HEX, spaceAfter: 60 }),
              pText('TANGGAL EFEKTIF:', { bold: true, size: 18, spaceAfter: 40 }),
              pText('DD / MM / YYYY', { size: 18, color: MUTED_HEX, spaceAfter: 40 }),
            ],
          }),
        ],
      }),
      new TableRow({
        children: [
          new TableCell({
            columnSpan: 2,
            borders: SOLID_BORDERS,
            children: [
              pText('SIKLUS REVIEW:  ☐ 1 Tahun   ☐ 3 Tahun     |     TANGGAL REVIEW TERAKHIR: ........................', {
                size: 18,
                spaceBefore: 40,
                spaceAfter: 40,
              }),
            ],
          }),
          new TableCell({
            borders: SOLID_BORDERS,
            children: [
              pText('MENGGANTIKAN JUDUL: Nil', { size: 18, spaceBefore: 40, spaceAfter: 20 }),
              pText('TANGGAL EFEKTIF: Nil', { size: 18, spaceAfter: 40 }),
            ],
          }),
        ],
      }),
    ],
  });

  const riwayatTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: ['No. Dokumen', 'Revisi', 'Tanggal', 'Ringkasan Perubahan'].map(
          (col) =>
            new TableCell({
              borders: SOLID_BORDERS,
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: LIGHT_SHADE_HEX },
              children: [pText(col, { bold: true, size: 20, align: AlignmentType.CENTER, spaceAfter: 40 })],
            })
        ),
      }),
      new TableRow({
        children: [docNo, '00', '...', 'Penerbitan dokumen awal / baru'].map(
          (val) =>
            new TableCell({
              borders: SOLID_BORDERS,
              children: [pText(val, { size: 20, spaceAfter: 40 })],
            })
        ),
      }),
    ],
  });

  const approvalTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: ['Role', 'Name', 'Title', 'Signature', 'Date'].map(
          (head) =>
            new TableCell({
              borders: SOLID_BORDERS,
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: NAVY_HEX },
              children: [
                pText(head, { bold: true, size: 20, color: 'FFFFFF', align: AlignmentType.CENTER, spaceAfter: 40 }),
              ],
            })
        ),
      }),
      ...[
        ['Prepared by', '[Nama Kepala Unit terkait]', `Kepala Unit ${meta.unit || '...'}`],
        ['Reviewed by', '[Nama Kadept / Kadiv terkait]', 'Kepala Departemen / Kepala Divisi'],
        ['Approved by', DEFAULT_DIRECTOR_NAME, DEFAULT_DIRECTOR_TITLE],
      ].map(
        ([role, name, title]) =>
          new TableRow({
            children: [
              new TableCell({
                borders: SOLID_BORDERS,
                verticalAlign: VerticalAlign.CENTER,
                children: [pText(role, { bold: true, size: 20, spaceBefore: 120, spaceAfter: 120 })],
              }),
              new TableCell({
                borders: SOLID_BORDERS,
                verticalAlign: VerticalAlign.CENTER,
                children: [pText(name, { size: 20, spaceBefore: 120, spaceAfter: 120 })],
              }),
              new TableCell({
                borders: SOLID_BORDERS,
                verticalAlign: VerticalAlign.CENTER,
                children: [pText(title, { size: 20, spaceBefore: 120, spaceAfter: 120 })],
              }),
              new TableCell({
                borders: SOLID_BORDERS,
                verticalAlign: VerticalAlign.CENTER,
                children: [pText(' ', { size: 20, spaceBefore: 240, spaceAfter: 240 })],
              }),
              new TableCell({
                borders: SOLID_BORDERS,
                verticalAlign: VerticalAlign.CENTER,
                children: [pText(' ', { size: 20, spaceBefore: 120, spaceAfter: 120 })],
              }),
            ],
          })
      ),
    ],
  });

  return new Document({
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1417, right: 1417, bottom: 1417, left: 1417 }, // 2.5cm A4
          },
        },
        footers: { default: makeMhknFooter('KEBIJAKAN MAYAPADA HOSPITAL KUNINGAN') },
        children: [
          headerMetaTable,
          pText('RIWAYAT PERUBAHAN', { bold: true, spaceBefore: 200, spaceAfter: 80 }),
          riwayatTable,
          pText('DAFTAR ISI', { bold: true, spaceBefore: 240, spaceAfter: 80 }),
          pText('1. PERNYATAAN KEBIJAKAN', { spaceAfter: 40 }),
          pText('2. TUJUAN', { spaceAfter: 40 }),
          pText('3. RUANG LINGKUP', { spaceAfter: 40 }),
          pText('4. DEFINISI', { spaceAfter: 40 }),
          pText('5. KEBIJAKAN UMUM & KHUSUS', { spaceAfter: 40 }),
          pText('6. TANGGUNG JAWAB', { spaceAfter: 40 }),
          pText('7. REFERENSI', { spaceAfter: 40 }),
          pText('8. LAMPIRAN', { spaceAfter: 200 }),
          pText('1. PERNYATAAN KEBIJAKAN', { bold: true, spaceBefore: 160, spaceAfter: 60 }),
          pText('[Uraikan pernyataan kebijakan resmi rumah sakit...]', { align: AlignmentType.JUSTIFIED }),
          pText('2. TUJUAN', { bold: true, spaceBefore: 140, spaceAfter: 60 }),
          pText('[Uraikan tujuan kebijakan...]', { align: AlignmentType.JUSTIFIED }),
          pText('3. RUANG LINGKUP', { bold: true, spaceBefore: 140, spaceAfter: 60 }),
          pText('[Uraikan ruang lingkup dan unit yang tercakup...]', { align: AlignmentType.JUSTIFIED }),
          pText('4. DEFINISI', { bold: true, spaceBefore: 140, spaceAfter: 60 }),
          pText('[Uraikan definisi istilah penting...]', { align: AlignmentType.JUSTIFIED }),
          pText('5. KEBIJAKAN UMUM & KHUSUS', { bold: true, spaceBefore: 140, spaceAfter: 60 }),
          pText('[Uraikan poin-poin kebijakan umum dan kebijakan khusus...]', { align: AlignmentType.JUSTIFIED }),
          pText('6. TANGGUNG JAWAB', { bold: true, spaceBefore: 140, spaceAfter: 60 }),
          pText('[Uraikan peran dan tanggung jawab masing-masing unit...]', { align: AlignmentType.JUSTIFIED }),
          pText('7. REFERENSI', { bold: true, spaceBefore: 140, spaceAfter: 60 }),
          pText('[Cantumkan regulasi dan standar akreditasi acuan...]', { align: AlignmentType.JUSTIFIED }),
          pText('8. LAMPIRAN', { bold: true, spaceBefore: 140, spaceAfter: 60 }),
          pText('[Cantumkan daftar lampiran bila ada...]', { align: AlignmentType.JUSTIFIED }),
          new Paragraph({ children: [new PageBreak()] }),
          pText('APPROVAL:', { bold: true, size: 24, spaceBefore: 100, spaceAfter: 120 }),
          approvalTable,
        ],
      },
    ],
  });
}

function buildPanduanDoc(meta: OfficialTemplateMeta, logoBytes: Uint8Array | null): Document {
  const unitName = meta.unit || 'NAMA UNIT';
  const titleText = meta.title?.trim() || 'JUDUL PANDUAN';
  return new Document({
    sections: [
      {
        properties: { page: { margin: { top: 1417, right: 1417, bottom: 1417, left: 1417 } } },
        headers: { default: makeMhknHeader(logoBytes) },
        footers: { default: makeMhknFooter(`PANDUAN ${String(unitName).toUpperCase()}_00`) },
        children: [
          ...buildCoverBlocks({
            logoBytes,
            docTitleLine: titleText,
            unitLine: `UNIT ${unitName}`,
          }),
          ...buildSkDirekturBlocks({
            titlePlaceholder: titleText.toUpperCase(),
            tentangPrefix: '',
            kesatuText: `KEPUTUSAN DIREKTUR MAYAPADA HOSPITAL KUNINGAN TENTANG ${titleText.toUpperCase()}...`,
            docNumber: meta.docNumber,
          }),
          new Paragraph({ children: [new PageBreak()] }),
          pText('BAB I', { bold: true, align: AlignmentType.CENTER, spaceAfter: 40 }),
          pText('DEFINISI', { bold: true, align: AlignmentType.CENTER, spaceAfter: 120 }),
          pText('[Tuliskan definisi operasional panduan di sini...]', { align: AlignmentType.JUSTIFIED, spaceAfter: 180 }),
          pText('BAB II', { bold: true, align: AlignmentType.CENTER, spaceAfter: 40 }),
          pText('RUANG LINGKUP', { bold: true, align: AlignmentType.CENTER, spaceAfter: 120 }),
          pText('[Tuliskan ruang lingkup pelaksanaan panduan di sini...]', { align: AlignmentType.JUSTIFIED, spaceAfter: 180 }),
          pText('BAB III', { bold: true, align: AlignmentType.CENTER, spaceAfter: 40 }),
          pText('KEBIJAKAN', { bold: true, align: AlignmentType.CENTER, spaceAfter: 120 }),
          pText('[Tuliskan kebijakan yang mendasari panduan di sini...]', { align: AlignmentType.JUSTIFIED, spaceAfter: 180 }),
          pText('BAB IV', { bold: true, align: AlignmentType.CENTER, spaceAfter: 40 }),
          pText('TATA LAKSANA', { bold: true, align: AlignmentType.CENTER, spaceAfter: 120 }),
          pText('[Tuliskan tata laksana rinci langkah demi langkah di sini...]', { align: AlignmentType.JUSTIFIED, spaceAfter: 180 }),
          pText('BAB V', { bold: true, align: AlignmentType.CENTER, spaceAfter: 40 }),
          pText('DOKUMENTASI', { bold: true, align: AlignmentType.CENTER, spaceAfter: 120 }),
          pText('[Tuliskan formulir, pencatatan, dan dokumentasi pendukung di sini...]', { align: AlignmentType.JUSTIFIED }),
        ],
      },
    ],
  });
}

function buildPedomanDoc(
  meta: OfficialTemplateMeta,
  logoBytes: Uint8Array | null
): Document {
  const sub = meta.subcategory || 'Pedoman Pelayanan';
  const unitName = meta.unit || 'NAMA UNIT';
  const titleText = meta.title?.trim() || `${sub.toUpperCase()} UNIT ${unitName}`;

  let chapters: Array<{ bab: string; heading: string; subItems?: string[] }> = [];
  let footerCode = `PEDOMAN PELAYANAN ${String(unitName).toUpperCase()}_01`;

  if (sub === 'Pedoman Pengorganisasian') {
    footerCode = `PEDOMAN PENGORGANISASIAN ${String(unitName).toUpperCase()}_00`;
    chapters = [
      { bab: 'BAB I', heading: 'PENDAHULUAN', subItems: ['A. Latar Belakang', 'B. Tujuan', 'C. Ruang Lingkup'] },
      { bab: 'BAB II', heading: 'GAMBARAN UMUM MAYAPADA HOSPITAL KUNINGAN' },
      { bab: 'BAB III', heading: 'VISI, MISI, FALSAFAH, NILAI DAN TUJUAN RUMAH SAKIT' },
      { bab: 'BAB IV', heading: 'STRUKTUR ORGANISASI RUMAH SAKIT' },
      { bab: 'BAB V', heading: `STRUKTUR ORGANISASI UNIT ${String(unitName).toUpperCase()}` },
      { bab: 'BAB VI', heading: 'URAIAN JABATAN' },
      { bab: 'BAB VII', heading: 'TATA HUBUNGAN KERJA' },
      { bab: 'BAB VIII', heading: 'POLA KETENAGAAN DAN KUALIFIKASI PERSONIL' },
      { bab: 'BAB IX', heading: 'KEGIATAN ORIENTASI' },
      { bab: 'BAB X', heading: 'PERTEMUAN / RAPAT' },
      { bab: 'BAB XI', heading: 'PELAPORAN', subItems: ['1. Laporan Harian', '2. Laporan Bulanan', '3. Laporan Tahunan'] },
    ];
  } else if (sub === 'Pedoman Kerja') {
    footerCode = `PEDOMAN KERJA ${String(unitName).toUpperCase()}_01`;
    chapters = [
      { bab: 'BAB I', heading: 'PENDAHULUAN' },
      { bab: 'BAB II', heading: 'GAMBARAN UMUM RUMAH SAKIT' },
      { bab: 'BAB III', heading: 'VISI, MISI, NILAI DAN TUJUAN' },
      { bab: 'BAB IV', heading: 'STRUKTUR ORGANISASI DAN TATA KERJA' },
      { bab: 'BAB V', heading: 'URAIAN TUGAS DAN WEWENANG' },
      { bab: 'BAB VI', heading: 'TATA HUBUNGAN KERJA' },
      { bab: 'BAB VII', heading: 'STANDAR FASILITAS DAN SARANA' },
      { bab: 'BAB VIII', heading: 'TATA LAKSANA KERJA' },
      { bab: 'BAB IX', heading: 'PENGENDALIAN MUTU DAN KESELAMATAN PASIEN' },
      { bab: 'BAB X', heading: 'PENUTUP' },
    ];
  } else {
    footerCode = `PEDOMAN PELAYANAN ${String(unitName).toUpperCase()}_01`;
    chapters = [
      {
        bab: 'BAB I',
        heading: 'PENDAHULUAN',
        subItems: [
          'A. Latar Belakang',
          'B. Tujuan Pedoman',
          'C. Ruang Lingkup Pelayanan',
          'D. Batasan Operasional',
          'E. Landasan Hukum',
        ],
      },
      { bab: 'BAB II', heading: 'STANDAR KETENAGAAN' },
      { bab: 'BAB III', heading: 'STANDAR FASILITAS' },
      { bab: 'BAB IV', heading: 'TATA LAKSANA PELAYANAN' },
      { bab: 'BAB V', heading: 'LOGISTIK' },
      { bab: 'BAB VI', heading: 'KESELAMATAN PASIEN' },
      { bab: 'BAB VII', heading: 'KESELAMATAN KERJA' },
      { bab: 'BAB VIII', heading: 'PENGENDALIAN MUTU' },
      { bab: 'BAB IX', heading: 'PENUTUP' },
    ];
  }

  const chapterParagraphs: Paragraph[] = [
    pText('DAFTAR ISI / KERANGKA PEDOMAN', { bold: true, align: AlignmentType.CENTER, spaceAfter: 160 }),
  ];

  for (const ch of chapters) {
    chapterParagraphs.push(pText(ch.bab, { bold: true, align: AlignmentType.CENTER, spaceBefore: 140, spaceAfter: 20 }));
    chapterParagraphs.push(pText(ch.heading, { bold: true, align: AlignmentType.CENTER, spaceAfter: 80 }));
    if (ch.subItems) {
      for (const item of ch.subItems) {
        chapterParagraphs.push(pText(item, { bold: true, leftIndent: 240, spaceAfter: 40 }));
        chapterParagraphs.push(pText('[Isi uraian...]', { leftIndent: 420, color: MUTED_HEX, spaceAfter: 60 }));
      }
    } else {
      chapterParagraphs.push(pText('[Isi uraian bab di sini...]', { align: AlignmentType.JUSTIFIED, color: MUTED_HEX, spaceAfter: 100 }));
    }
  }

  return new Document({
    sections: [
      {
        properties: { page: { margin: { top: 1417, right: 1417, bottom: 1417, left: 1417 } } },
        headers: { default: makeMhknHeader(logoBytes) },
        footers: { default: makeMhknFooter(footerCode) },
        children: [
          ...buildCoverBlocks({
            logoBytes,
            docTitleLine: titleText,
            unitLine: `UNIT ${unitName}`,
          }),
          ...buildSkDirekturBlocks({
            titlePlaceholder: titleText.toUpperCase(),
            tentangPrefix: '',
            kesatuText: `KEPUTUSAN DIREKTUR MAYAPADA HOSPITAL KUNINGAN TENTANG ${titleText.toUpperCase()}...`,
            docNumber: meta.docNumber,
          }),
          new Paragraph({ children: [new PageBreak()] }),
          ...chapterParagraphs,
        ],
      },
    ],
  });
}

function buildTwoSignerTable(programPicName: string, unitLabel: string): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: NO_BORDERS,
            children: [
              pText('Disusun / Diajukan Oleh,', { align: AlignmentType.CENTER, spaceAfter: 40 }),
              pText('Ketua Program / PIC Penanggung Jawab', { bold: true, align: AlignmentType.CENTER, spaceAfter: 600 }),
              pText(programPicName || `[Nama Ketua Program / PIC ${unitLabel}]`, {
                bold: true,
                underline: true,
                align: AlignmentType.CENTER,
                spaceAfter: 40,
              }),
              pText(`Unit ${unitLabel}`, { align: AlignmentType.CENTER, spaceAfter: 40 }),
            ],
          }),
          new TableCell({
            width: { size: 50, type: WidthType.PERCENTAGE },
            borders: NO_BORDERS,
            children: [
              pText('Mengetahui / Menyetujui,', { align: AlignmentType.CENTER, spaceAfter: 40 }),
              pText('Direktur Mayapada Hospital Kuningan', { bold: true, align: AlignmentType.CENTER, spaceAfter: 600 }),
              pText(DEFAULT_DIRECTOR_NAME, {
                bold: true,
                underline: true,
                align: AlignmentType.CENTER,
                spaceAfter: 40,
              }),
              pText(DEFAULT_DIRECTOR_TITLE, { align: AlignmentType.CENTER, spaceAfter: 40 }),
            ],
          }),
        ],
      }),
    ],
  });
}

function buildProgramKerjaDoc(meta: OfficialTemplateMeta, logoBytes: Uint8Array | null): Document {
  const unitName = meta.unit || 'NAMA UNIT';
  const titleText = meta.title?.trim() || `PROGRAM KERJA UNIT ${unitName}`;
  const picName = meta.programPicName?.trim() || `[Nama Ketua Program / PIC ${unitName}]`;

  const chapters = [
    ['BAB I', 'PENDAHULUAN'],
    ['BAB II', 'LATAR BELAKANG'],
    ['BAB III', 'TUJUAN UMUM DAN TUJUAN KHUSUS'],
    ['BAB IV', 'KEGIATAN POKOK DAN RINCIAN KEGIATAN'],
    ['BAB V', 'CARA MELAKSANAKAN KEGIATAN'],
    ['BAB VI', 'SASARAN'],
    ['BAB VII', 'JADWAL PELAKSANAAN KEGIATAN'],
    ['BAB VIII', 'EVALUASI PELAKSANAAN KEGIATAN DAN PELAPORAN'],
    ['BAB IX', 'PENCATATAN, PELAPORAN DAN EVALUASI KEGIATAN'],
  ];

  const body: Paragraph[] = [];
  for (const [bab, heading] of chapters) {
    body.push(pText(bab, { bold: true, align: AlignmentType.CENTER, spaceBefore: 120, spaceAfter: 20 }));
    body.push(pText(heading, { bold: true, align: AlignmentType.CENTER, spaceAfter: 80 }));
    body.push(pText('[Tuliskan uraian bab secara lengkap di sini...]', { align: AlignmentType.JUSTIFIED, color: MUTED_HEX, spaceAfter: 100 }));
  }

  return new Document({
    sections: [
      {
        properties: { page: { margin: { top: 1417, right: 1417, bottom: 1417, left: 1417 } } },
        headers: { default: makeMhknHeader(logoBytes) },
        footers: { default: makeMhknFooter(`PROGRAM KERJA ${String(unitName).toUpperCase()}`) },
        children: [
          ...buildCoverBlocks({
            logoBytes,
            docTitleLine: titleText,
            unitLine: `UNIT ${unitName}`,
          }),
          ...body,
          new Paragraph({ children: [new PageBreak()] }),
          pText('LEMBAR PENGESAHAN PROGRAM KERJA', {
            bold: true,
            align: AlignmentType.CENTER,
            spaceBefore: 120,
            spaceAfter: 160,
          }),
          pText('Jakarta Selatan, ..............................', { align: AlignmentType.RIGHT, spaceAfter: 240 }),
          buildTwoSignerTable(picName, String(unitName)),
        ],
      },
    ],
  });
}

function buildSkTimDoc(meta: OfficialTemplateMeta, logoBytes: Uint8Array | null): Document {
  const titleText = meta.title?.trim() || 'JUDUL DARI SK TIM';
  const docNo = meta.docNumber?.trim() || 'XXX/SK-DIR/MHKN/MM/YYYY';

  const lampiranMetaBlock = (tentangText: string): Paragraph[] => [
    pText('Lampiran  : Keputusan Direktur Mayapada Hospital Kuningan', { spaceAfter: 40 }),
    pText('Tanggal   : [DD Bulan YYYY]', { spaceAfter: 40 }),
    pText(`Nomor     : ${docNo}`, { spaceAfter: 40 }),
    pText(`Tentang   : ${tentangText}`, { spaceAfter: 200 }),
  ];

  const teamTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          { label: 'No.', pct: 10 },
          { label: 'Jabatan/Tugas', pct: 45 },
          { label: 'Nama Penanggung Jawab', pct: 45 },
        ].map(
          (col) =>
            new TableCell({
              width: { size: col.pct, type: WidthType.PERCENTAGE },
              borders: SOLID_BORDERS,
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: NAVY_HEX },
              children: [
                pText(col.label, { bold: true, color: 'FFFFFF', align: AlignmentType.CENTER, spaceAfter: 40 }),
              ],
            })
        ),
      }),
      ...[1, 2, 3, 4, 5, 6].map(
        (num) =>
          new TableRow({
            children: [
              new TableCell({
                borders: SOLID_BORDERS,
                children: [pText(`${num}.`, { align: AlignmentType.CENTER, spaceAfter: 40 })],
              }),
              new TableCell({
                borders: SOLID_BORDERS,
                children: [pText(num === 1 ? 'Ketua Tim / Komite' : '', { spaceAfter: 40 })],
              }),
              new TableCell({
                borders: SOLID_BORDERS,
                children: [pText(num === 1 ? '[Nama Penanggung Jawab]' : '', { spaceAfter: 40 })],
              }),
            ],
          })
      ),
    ],
  });

  const dirSignBlock = (): Paragraph[] => [
    pText('Ditetapkan di : Jakarta Selatan', { spaceBefore: 360, spaceAfter: 40 }),
    pText('Pada tanggal  : ', { spaceAfter: 560 }),
    pText(DEFAULT_DIRECTOR_NAME, { bold: true, underline: true, spaceAfter: 40 }),
    pText(DEFAULT_DIRECTOR_TITLE, { bold: true, spaceAfter: 80 }),
  ];

  return new Document({
    sections: [
      {
        properties: { page: { margin: { top: 1417, right: 1417, bottom: 1417, left: 1417 } } },
        headers: { default: makeMhknHeader(logoBytes) },
        footers: { default: makeMhknFooter('SK TIM MAYAPADA HOSPITAL KUNINGAN') },
        children: [
          // Page 1: SK Direktur
          ...buildSkDirekturBlocks({
            titlePlaceholder: titleText.toUpperCase(),
            tentangPrefix: '',
            kesatuText: `KEPUTUSAN DIREKTUR MAYAPADA HOSPITAL KUNINGAN TENTANG ${titleText.toUpperCase()}...`,
            docNumber: docNo,
          }),
          // Page 2: Lampiran Susunan Tim
          new Paragraph({ children: [new PageBreak()] }),
          ...lampiranMetaBlock(titleText),
          teamTable,
          ...dirSignBlock(),
          // Page 3: Lampiran Uraian Tugas & Tanggung Jawab
          new Paragraph({ children: [new PageBreak()] }),
          ...lampiranMetaBlock(titleText),
          pText('A. Uraian Tugas PIC Pengumpul Data dan Penanggung Jawab Data Indikator Mutu Unit', {
            bold: true,
            underline: true,
            spaceAfter: 120,
          }),
          pText('1. [Tuliskan uraian tugas tim/PIC di sini...]', { leftIndent: 360, spaceAfter: 80 }),
          pText('2. ...', { leftIndent: 360, spaceAfter: 240 }),
          pText('B. Tanggung Jawab dan Wewenang', {
            bold: true,
            underline: true,
            spaceAfter: 120,
          }),
          pText('1. [Tuliskan tanggung jawab dan wewenang tim/PIC di sini...]', { leftIndent: 360, spaceAfter: 80 }),
          pText('2. ...', { leftIndent: 360, spaceAfter: 240 }),
          ...dirSignBlock(),
        ],
      },
    ],
  });
}

function buildLaporanEvaluasiDoc(meta: OfficialTemplateMeta, logoBytes: Uint8Array | null): Document {
  const unitName = meta.unit || 'NAMA UNIT';
  const titleText = meta.title?.trim() || `LAPORAN KERJA EVALUASI UNIT ${unitName}`;
  const picName = meta.programPicName?.trim() || `[Nama Ketua Program / PIC ${unitName}]`;

  return new Document({
    sections: [
      {
        properties: { page: { margin: { top: 1417, right: 1417, bottom: 1417, left: 1417 } } },
        headers: { default: makeMhknHeader(logoBytes) },
        footers: { default: makeMhknFooter(`LAPORAN EVALUASI ${String(unitName).toUpperCase()}`) },
        children: [
          ...buildCoverBlocks({
            logoBytes,
            docTitleLine: titleText,
            unitLine: `UNIT ${unitName}`,
          }),
          pText('BAB I — RINGKASAN EKSEKUTIF', { bold: true, spaceAfter: 80 }),
          pText('[Tuliskan ringkasan capaian program kerja pada periode evaluasi...]', {
            align: AlignmentType.JUSTIFIED,
            color: MUTED_HEX,
            spaceAfter: 140,
          }),
          pText('BAB II — CAPAIAN INDIKATOR & TARGET PROGRAM', { bold: true, spaceAfter: 80 }),
          pText('[Tuliskan realisasi vs target indikator mutu / program kerja unit...]', {
            align: AlignmentType.JUSTIFIED,
            color: MUTED_HEX,
            spaceAfter: 140,
          }),
          pText('BAB III — ANALISIS KENDALA & AKAR MASALAH', { bold: true, spaceAfter: 80 }),
          pText('[Tuliskan hambatan, gap capaian, dan analisis akar masalah...]', {
            align: AlignmentType.JUSTIFIED,
            color: MUTED_HEX,
            spaceAfter: 140,
          }),
          pText('BAB IV — RENCANA TINDAK LANJUT (RTL)', { bold: true, spaceAfter: 80 }),
          pText('[Tuliskan langkah perbaikan, PIC pelaksana, dan target waktu...]', {
            align: AlignmentType.JUSTIFIED,
            color: MUTED_HEX,
            spaceAfter: 280,
          }),
          pText('LEMBAR PENGESAHAN LAPORAN EVALUASI', {
            bold: true,
            align: AlignmentType.CENTER,
            spaceBefore: 120,
            spaceAfter: 160,
          }),
          pText('Jakarta Selatan, ..............................', { align: AlignmentType.RIGHT, spaceAfter: 240 }),
          buildTwoSignerTable(picName, String(unitName)),
        ],
      },
    ],
  });
}

/**
 * Generates an authentic editable Microsoft Word (.docx) template Blob
 * faithfully mirroring the official Mayapada Hospital Kuningan (MHKN) templates.
 */
export async function generateOfficialTemplateDocxBlob(
  meta: OfficialTemplateMeta
): Promise<{ blob: Blob; fileName: string }> {
  const logoBytes = await fetchMhknLogoBytes();
  const ref = getOfficialPdfReferenceInfo(meta.category, meta.subcategory);

  let doc: Document;
  switch (meta.category) {
    case 'Kebijakan':
      doc = buildKebijakanDoc(meta, logoBytes);
      break;
    case 'Panduan':
      doc = buildPanduanDoc(meta, logoBytes);
      break;
    case 'Pedoman':
      doc = buildPedomanDoc(meta, logoBytes);
      break;
    case 'Program Kerja':
      doc = buildProgramKerjaDoc(meta, logoBytes);
      break;
    case 'SK':
      doc = buildSkTimDoc(meta, logoBytes);
      break;
    case 'Laporan Evaluasi':
    default:
      doc = buildLaporanEvaluasiDoc(meta, logoBytes);
      break;
  }

  const blob = await Packer.toBlob(doc);
  return { blob, fileName: ref.fileName };
}

export async function downloadOfficialTemplateDocx(meta: OfficialTemplateMeta): Promise<string> {
  const { blob, fileName } = await generateOfficialTemplateDocxBlob(meta);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return fileName;
}
