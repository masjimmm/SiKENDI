import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
  convertInchesToTwip,
} from 'docx';
import { PDFDocument } from 'pdf-lib';
import type { HospitalDocument, OfficialCcAssetMeta } from '../types/qr';
import {
  loadOfficialCcAssetFromVault,
  loadOfficialUcAssetFromVault,
} from './fileVault';
import {
  blobToBase64DataUrl,
  fetchMhknLogoBytes,
  generateSpoDocxBlob,
  generateSpoPdfDataUri,
} from './spoGenerator';

export interface LoadedOfficialCcAsset extends OfficialCcAssetMeta {
  bytes: Uint8Array;
  dataUrl: string;
}

const STATIC_CC_ASSET_PATH = '/assets/cc/cc-stamp-reference.png';
const STATIC_UC_ASSET_PATH = '/assets/cc/uc-stamp-reference.png';

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.byteLength));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToUint8Array(base64OrDataUrl: string): Uint8Array {
  const clean = base64OrDataUrl.includes(',')
    ? base64OrDataUrl.split(',')[1]
    : base64OrDataUrl.trim();
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(clean, 'base64'));
  }
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Reads natural pixel dimensions from PNG or JPEG binary header without needing DOM Image().
 */
export function readImageDimensionsFromBytes(
  bytes: Uint8Array,
  mimeType: 'image/png' | 'image/jpeg'
): { width: number; height: number } {
  if (
    mimeType === 'image/png' &&
    bytes.length >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const width = view.getUint32(16, false);
    const height = view.getUint32(20, false);
    if (width > 0 && height > 0) return { width, height };
  }

  if (mimeType === 'image/jpeg' && bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) break;
      const marker = bytes[offset + 1];
      const segLen = (bytes[offset + 2] << 8) | bytes[offset + 3];
      if (
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf)
      ) {
        const height = (bytes[offset + 5] << 8) | bytes[offset + 6];
        const width = (bytes[offset + 7] << 8) | bytes[offset + 8];
        if (width > 0 && height > 0) return { width, height };
      }
      if (segLen < 2) break;
      offset += 2 + segLen;
    }
  }

  return { width: 375, height: 127 };
}

/**
 * Computes proportional stamp size strictly preserving natural aspect ratio.
 * Never distorts or redesigns the official CC / UC reference image.
 */
export function computeProportionalCcDimensions(
  naturalWidth: number,
  naturalHeight: number,
  maxWidth: number,
  maxHeight: number
): { width: number; height: number } {
  const safeW = Math.max(1, naturalWidth);
  const safeH = Math.max(1, naturalHeight);
  const scale = Math.min(maxWidth / safeW, maxHeight / safeH, 1);
  return {
    width: Math.max(24, Math.round(safeW * scale * 100) / 100),
    height: Math.max(16, Math.round(safeH * scale * 100) / 100),
  };
}

async function loadStaticStampAsset(
  assetPath: string,
  defaultFileName: string
): Promise<LoadedOfficialCcAsset | null> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return null;
  try {
    const res = await fetch(assetPath, { cache: 'no-store' });
    const contentType = res.headers.get('content-type') ?? '';
    if (res.ok && contentType.startsWith('image/')) {
      const buffer = await res.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      if (bytes.byteLength > 32) {
        const mimeType: 'image/png' | 'image/jpeg' = contentType.includes('jpeg')
          ? 'image/jpeg'
          : 'image/png';
        const { width, height } = readImageDimensionsFromBytes(bytes, mimeType);
        const dataUrl = `data:${mimeType};base64,${uint8ArrayToBase64(bytes)}`;
        return {
          fileName: defaultFileName,
          mimeType,
          width,
          height,
          source: 'project_asset',
          uploadedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
          bytes,
          dataUrl,
        };
      }
    }
  } catch {
    // Fall through
  }
  return null;
}

/**
 * Loads the official CONTROLLED COPY reference image:
 * 1) Admin QR uploaded custom override in IndexedDB vault (if explicitly uploaded)
 * 2) Bundled official MHKN project asset `/assets/cc/cc-stamp-reference.png`
 */
export async function loadOfficialCcAsset(): Promise<LoadedOfficialCcAsset | null> {
  const stored = await loadOfficialCcAssetFromVault();
  if (stored && stored.dataUrl) {
    const mimeType: 'image/png' | 'image/jpeg' =
      stored.mimeType === 'image/jpeg' ? 'image/jpeg' : 'image/png';
    const bytes = base64ToUint8Array(stored.dataUrl);
    const dims =
      stored.width && stored.height
        ? { width: stored.width, height: stored.height }
        : readImageDimensionsFromBytes(bytes, mimeType);
    return {
      fileName: stored.fileName,
      mimeType,
      width: dims.width,
      height: dims.height,
      source: 'uploaded_slot',
      uploadedAt: stored.updatedAt,
      bytes,
      dataUrl: stored.dataUrl,
    };
  }

  return loadStaticStampAsset(STATIC_CC_ASSET_PATH, 'cc-stamp-reference.png');
}

/**
 * Loads the official UNCONTROLLED COPY reference image:
 * 1) Admin QR uploaded override in IndexedDB vault (if explicitly uploaded)
 * 2) Bundled official MHKN project asset `/assets/cc/uc-stamp-reference.png`
 */
export async function loadOfficialUcAsset(): Promise<LoadedOfficialCcAsset | null> {
  const stored = await loadOfficialUcAssetFromVault();
  if (stored && stored.dataUrl) {
    const mimeType: 'image/png' | 'image/jpeg' =
      stored.mimeType === 'image/jpeg' ? 'image/jpeg' : 'image/png';
    const bytes = base64ToUint8Array(stored.dataUrl);
    const dims =
      stored.width && stored.height
        ? { width: stored.width, height: stored.height }
        : readImageDimensionsFromBytes(bytes, mimeType);
    return {
      fileName: stored.fileName,
      mimeType,
      width: dims.width,
      height: dims.height,
      source: 'uploaded_slot',
      uploadedAt: stored.updatedAt,
      bytes,
      dataUrl: stored.dataUrl,
    };
  }

  return loadStaticStampAsset(STATIC_UC_ASSET_PATH, 'uc-stamp-reference.png');
}

/**
 * Stamps the official CC or UC reference image onto the bottom-right corner of EVERY page
 * of an existing PDF using `pdf-lib`, mirroring the exact placement & subtle watermark opacity
 * seen in the official MHKN SPO reference (`SPO/MHKN/PHA/001-01`).
 */
export async function applyStampToPdfBytes(
  sourcePdfBytes: Uint8Array,
  stampAsset: Pick<LoadedOfficialCcAsset, 'bytes' | 'mimeType' | 'width' | 'height'>,
  options?: { opacity?: number; maxWidth?: number; maxHeight?: number }
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(sourcePdfBytes, { ignoreEncryption: true });
  const embedded =
    stampAsset.mimeType === 'image/jpeg'
      ? await pdfDoc.embedJpg(stampAsset.bytes)
      : await pdfDoc.embedPng(stampAsset.bytes);

  const naturalDims = embedded.size();
  const { width: drawW, height: drawH } = computeProportionalCcDimensions(
    naturalDims.width || stampAsset.width,
    naturalDims.height || stampAsset.height,
    options?.maxWidth ?? 150, // ~53mm width matching official MHKN SPO bottom-right stamp
    options?.maxHeight ?? 58
  );

  const pages = pdfDoc.getPages();
  const marginRight = 32;
  const marginBottom = 42; // Safely inside bottom-right frame, clear of footer & signatures
  const opacity = options?.opacity ?? 0.36;

  for (const page of pages) {
    const { width: pageW } = page.getSize();
    const x = Math.max(marginRight, pageW - marginRight - drawW);
    const y = marginBottom;
    page.drawImage(embedded, {
      x,
      y,
      width: drawW,
      height: drawH,
      opacity,
    });
  }

  return pdfDoc.save();
}

export async function applyCcStampToPdfBytes(
  sourcePdfBytes: Uint8Array,
  ccAsset: Pick<LoadedOfficialCcAsset, 'bytes' | 'mimeType' | 'width' | 'height'>
): Promise<Uint8Array> {
  return applyStampToPdfBytes(sourcePdfBytes, ccAsset, {
    opacity: 0.36,
    maxWidth: 150,
    maxHeight: 58,
  });
}

export async function applyUcStampToPdfBytes(
  sourcePdfBytes: Uint8Array,
  ucAsset: Pick<LoadedOfficialCcAsset, 'bytes' | 'mimeType' | 'width' | 'height'>
): Promise<Uint8Array> {
  return applyStampToPdfBytes(sourcePdfBytes, ucAsset, {
    opacity: 0.42,
    maxWidth: 162,
    maxHeight: 58,
  });
}

const FONT_NAME = 'Times New Roman';
const LINE_SPACING_115 = 276;

function buildEditableCcFooter(
  docNumber: string,
  revisionNumber: string,
  ccAsset: Pick<LoadedOfficialCcAsset, 'bytes' | 'mimeType' | 'width' | 'height'>
): Footer {
  const { width: imgW, height: imgH } = computeProportionalCcDimensions(
    ccAsset.width,
    ccAsset.height,
    136,
    54
  );

  const noBorders = {
    top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  };

  return new Footer({
    children: [
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
          ...noBorders,
          insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 66, type: WidthType.PERCENTAGE },
                verticalAlign: VerticalAlign.BOTTOM,
                borders: noBorders,
                children: [
                  new Paragraph({
                    alignment: AlignmentType.LEFT,
                    spacing: { line: LINE_SPACING_115 },
                    children: [
                      new TextRun({
                        text: `Mayapada Hospital Kuningan (MHKN) | ${docNumber} | Rev. ${revisionNumber} | Hal. `,
                        font: FONT_NAME,
                        size: 18,
                        color: '475569',
                      }),
                      new TextRun({
                        children: [PageNumber.CURRENT],
                        font: FONT_NAME,
                        size: 18,
                        color: '475569',
                      }),
                      new TextRun({
                        text: '/',
                        font: FONT_NAME,
                        size: 18,
                        color: '475569',
                      }),
                      new TextRun({
                        children: [PageNumber.TOTAL_PAGES],
                        font: FONT_NAME,
                        size: 18,
                        color: '475569',
                      }),
                    ],
                  }),
                ],
              }),
              new TableCell({
                width: { size: 34, type: WidthType.PERCENTAGE },
                verticalAlign: VerticalAlign.BOTTOM,
                borders: noBorders,
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    spacing: { before: 0, after: 0 },
                    children: [
                      new ImageRun({
                        data: ccAsset.bytes,
                        transformation: {
                          width: Math.round(imgW),
                          height: Math.round(imgH),
                        },
                        type: ccAsset.mimeType === 'image/jpeg' ? 'jpg' : 'png',
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

/**
 * Generates an AUTHENTIC, FULLY EDITABLE Microsoft Word (.docx) file with the official
 * CC reference image embedded proportionally in the bottom-right footer cell.
 * - For SPO documents with `doc.spoData`, strictly preserves the official MHKN SPO layout.
 * - NEVER converts the Word document into a static image.
 */
export async function generateCcStampedEditableDocxBytes(
  doc: HospitalDocument,
  ccAsset: Pick<LoadedOfficialCcAsset, 'bytes' | 'mimeType' | 'width' | 'height'>,
  logoBytes?: Uint8Array
): Promise<Uint8Array> {
  const resolvedLogo = logoBytes ?? (await fetchMhknLogoBytes());

  if (doc.spoData) {
    const spoBlob = await generateSpoDocxBlob(
      { ...doc.spoData, docNumber: doc.docNumber },
      resolvedLogo,
      ccAsset
    );
    const ab = await spoBlob.arrayBuffer();
    return new Uint8Array(ab);
  }

  const revNumber = doc.version.replace(/^v/i, '') || '00';
  const ccFooter = buildEditableCcFooter(doc.docNumber, revNumber, ccAsset);

  const borderStyle = {
    top: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
    bottom: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
    left: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
    right: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
  };

  const makeRun = (text: string, opts?: { bold?: boolean; italics?: boolean; size?: number; color?: string }) =>
    new TextRun({
      text,
      font: FONT_NAME,
      size: opts?.size ?? 24,
      bold: opts?.bold ?? false,
      italics: opts?.italics ?? false,
      color: opts?.color ?? '000000',
    });

  const splitJustified = (text: string): Paragraph[] =>
    (text.trim() || '-').split(/\r?\n/).map(
      (line) =>
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          spacing: { line: LINE_SPACING_115, after: 80 },
          children: [makeRun(line.trim() || ' ')],
        })
    );

  const logoParagraphs: Paragraph[] = [];
  if (resolvedLogo && resolvedLogo.byteLength > 0) {
    logoParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 30 },
        children: [
          new ImageRun({
            data: resolvedLogo,
            transformation: { width: 44, height: 44 },
            type: 'png',
          }),
        ],
      })
    );
  }
  logoParagraphs.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        makeRun('mayapada', { bold: true, size: 20, color: '0065A4' }),
        makeRun(' healthcare', { bold: true, size: 20, color: '00A63E' }),
      ],
    })
  );

  const headerTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          new TableCell({
            width: { size: 25, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: borderStyle,
            children: logoParagraphs,
          }),
          new TableCell({
            width: { size: 49, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: borderStyle,
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [makeRun(doc.category.toUpperCase(), { bold: true, size: 22 })],
              }),
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [makeRun(doc.title.toUpperCase(), { bold: true, size: 22 })],
              }),
            ],
          }),
          new TableCell({
            width: { size: 26, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            borders: borderStyle,
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                children: [makeRun(`No: ${doc.docNumber}`, { bold: true, size: 18 })],
              }),
              new Paragraph({
                alignment: AlignmentType.LEFT,
                children: [makeRun(`Unit: ${doc.unit} | Rev: ${revNumber}`, { size: 18 })],
              }),
              new Paragraph({
                alignment: AlignmentType.LEFT,
                children: [makeRun(`Berlaku: ${doc.effectiveDate}`, { size: 18 })],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const sectionsContent = [
    { heading: '1. RUANG LINGKUP & DESKRIPSI', body: doc.description },
    { heading: '2. UNIT PEMILIK & DISTRIBUSI (CC)', body: `Unit Pemilik: ${doc.unit}. Distribusi CC: ${doc.ccUnits.join(', ')}.` },
    { heading: '3. MASA BERLAKU & PENGESAHAN', body: `Berlaku efektif ${doc.effectiveDate} s/d ${doc.expiryDate}. Disahkan dengan tanda tangan manual KANIT (${doc.manualSignatures.kanit.signerName}), KADEPT/KADIV (${doc.manualSignatures.kadeptKadiv.signerName}), dan DIREKTUR (${doc.manualSignatures.direktur.signerName}).` },
  ];

  const bodyTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: sectionsContent.map(
      (sec) =>
        new TableRow({
          children: [
            new TableCell({
              width: { size: 28, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, fill: 'F8FAFC' },
              borders: borderStyle,
              children: [
                new Paragraph({
                  alignment: AlignmentType.LEFT,
                  spacing: { line: LINE_SPACING_115 },
                  children: [makeRun(sec.heading, { bold: true, size: 22 })],
                }),
              ],
            }),
            new TableCell({
              width: { size: 72, type: WidthType.PERCENTAGE },
              borders: borderStyle,
              children: splitJustified(sec.body),
            }),
          ],
        })
    ),
  });

  const sigTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          doc.manualSignatures.kanit,
          doc.manualSignatures.kadeptKadiv,
          doc.manualSignatures.direktur,
        ].map(
          (sig) =>
            new TableCell({
              width: { size: 33.33, type: WidthType.PERCENTAGE },
              borders: borderStyle,
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [makeRun(sig.roleLabel, { bold: true, size: 18 })],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 420, after: 80 },
                  children: [
                    makeRun(
                      sig.status === 'sudah_ditandatangani'
                        ? '(Tanda Tangan Manual Terverifikasi QR)'
                        : '(Tanda Tangan Manual)',
                      { italics: true, size: 16, color: '475569' }
                    ),
                  ],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [makeRun(sig.signerName, { bold: true, size: 20 })],
                }),
              ],
            })
        ),
      }),
    ],
  });

  const wordDoc = new Document({
    creator: 'QR Portal – Mayapada Hospital Kuningan (MHKN)',
    title: `${doc.title} (Control Copy)`,
    description: `Dokumen Terkendali ${doc.docNumber} - Post-CC Editable Word`,
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: {
              top: convertInchesToTwip(0.7),
              bottom: convertInchesToTwip(0.95),
              left: convertInchesToTwip(0.7),
              right: convertInchesToTwip(0.7),
              header: convertInchesToTwip(0.4),
              footer: convertInchesToTwip(0.32),
            },
          },
        },
        headers: {
          default: new Header({
            children: [headerTable, new Paragraph({ spacing: { after: 100 }, children: [] })],
          }),
        },
        footers: {
          default: ccFooter,
        },
        children: [
          sigTable,
          new Paragraph({ spacing: { after: 160 }, children: [] }),
          bodyTable,
        ],
      },
    ],
  });

  if (typeof Buffer !== 'undefined' && typeof Blob === 'undefined') {
    const buf = await Packer.toBuffer(wordDoc);
    return new Uint8Array(buf);
  }
  const blob = await Packer.toBlob(wordDoc);
  const ab = await blob.arrayBuffer();
  return new Uint8Array(ab);
}

/**
 * Generates both Pre-CC fallback source bytes (if missing) and Post-CC stamped outputs
 * for PDF and Editable Word (.docx).
 */
export async function processOfficialCcForDocument(
  doc: HospitalDocument,
  ccAsset: LoadedOfficialCcAsset
): Promise<{
  preCcPdfDataUrl: string;
  preCcWordDataUrl?: string;
  postCcPdfDataUrl: string;
  postCcWordDataUrl: string;
  postCcPdfFileName: string;
  postCcWordFileName: string;
}> {
  let sourcePdfBase64 = doc.signedPdfBase64 || doc.pdfFileBase64 || doc.uploadedPdfBase64;
  if (!sourcePdfBase64 && doc.spoData) {
    sourcePdfBase64 = await generateSpoPdfDataUri(doc.spoData);
  }
  if (!sourcePdfBase64) {
    const fallbackPdf = await PDFDocument.create();
    const page = fallbackPdf.addPage([595.28, 841.89]);
    page.drawText(`${doc.docNumber} - ${doc.title}`, { x: 48, y: 780, size: 12 });
    page.drawText(`Unit: ${doc.unit} | Kategori: ${doc.category} | Versi: ${doc.version}`, {
      x: 48,
      y: 760,
      size: 10,
    });
    page.drawText(
      `Tanda Tangan Manual Terverifikasi: KANIT (${doc.manualSignatures.kanit.signerName}), KADEPT/KADIV (${doc.manualSignatures.kadeptKadiv.signerName}), DIREKTUR (${doc.manualSignatures.direktur.signerName})`,
      { x: 48, y: 735, size: 9 }
    );
    const bytes = await fallbackPdf.save();
    sourcePdfBase64 = `data:application/pdf;base64,${uint8ArrayToBase64(bytes)}`;
  }

  const preCcPdfDataUrl = sourcePdfBase64.startsWith('data:')
    ? sourcePdfBase64
    : `data:application/pdf;base64,${sourcePdfBase64}`;

  const sourcePdfBytes = base64ToUint8Array(preCcPdfDataUrl);
  const stampedPdfBytes = await applyCcStampToPdfBytes(sourcePdfBytes, ccAsset);
  const postCcPdfDataUrl = `data:application/pdf;base64,${uint8ArrayToBase64(stampedPdfBytes)}`;

  let preCcWordDataUrl = doc.finalWordBase64 || doc.wordFileBase64;
  if (!preCcWordDataUrl && doc.spoData && typeof FileReader !== 'undefined') {
    const preBlob = await generateSpoDocxBlob(doc.spoData);
    preCcWordDataUrl = await blobToBase64DataUrl(preBlob);
  }

  const stampedWordBytes = await generateCcStampedEditableDocxBytes(doc, ccAsset);
  const postCcWordDataUrl = `data:application/vnd.openxmlformats-officedocument.wordprocessingml.document;base64,${uint8ArrayToBase64(
    stampedWordBytes
  )}`;

  const basePdfName = (doc.signedPdfFileName || doc.pdfFileName || `${doc.docNumber}.pdf`).replace(
    /\.pdf$/i,
    ''
  );
  const baseWordName = (
    doc.finalWordFileName ||
    doc.wordFileName ||
    `${doc.docNumber}.docx`
  ).replace(/\.docx?$/i, '');

  return {
    preCcPdfDataUrl,
    preCcWordDataUrl,
    postCcPdfDataUrl,
    postCcWordDataUrl,
    postCcPdfFileName: `${basePdfName}_CC.pdf`,
    postCcWordFileName: `${baseWordName}_CC.docx`,
  };
}
