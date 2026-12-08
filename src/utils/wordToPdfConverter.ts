import { renderAsync } from 'docx-preview';
import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';

export const MAX_UPLOAD_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_UPLOAD_FILE_LABEL = '10 MB';

export interface UploadFileValidationResult {
  ok: boolean;
  error?: string;
}

export function validateUploadFile(
  file: Pick<File, 'name' | 'size'>,
  kind: 'word' | 'pdf'
): UploadFileValidationResult {
  const lower = file.name.trim().toLowerCase();

  if (kind === 'word') {
    if (!lower.endsWith('.docx') && !lower.endsWith('.doc')) {
      return {
        ok: false,
        error: `Format file "${file.name}" tidak sesuai. Hanya file Microsoft Word berformat .docx atau .doc yang diterima.`,
      };
    }
  } else if (!lower.endsWith('.pdf')) {
    return {
      ok: false,
      error: `Format file "${file.name}" tidak sesuai. Hanya file PDF berformat .pdf yang diterima.`,
    };
  }

  if (file.size <= 0) {
    return {
      ok: false,
      error: `File "${file.name}" kosong (0 byte). Silakan pilih file dokumen yang valid.`,
    };
  }

  if (file.size > MAX_UPLOAD_FILE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      ok: false,
      error: `Ukuran file "${file.name}" (${sizeMb} MB) melebihi batas maksimal ${MAX_UPLOAD_FILE_LABEL}.`,
    };
  }

  return { ok: true };
}

export interface WordToPdfConversionResult {
  pdfBlob: Blob;
  pdfBase64: string;
  pageCount: number;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

async function waitForImagesInDocument(doc: Document): Promise<void> {
  const imgs = Array.from(doc.querySelectorAll('img'));
  await Promise.all(
    imgs.map((img) => {
      if (img.complete && img.naturalWidth > 0) return Promise.resolve();
      return new Promise<void>((resolve) => {
        const done = () => resolve();
        img.addEventListener('load', done, { once: true });
        img.addEventListener('error', done, { once: true });
        window.setTimeout(done, 2500);
      });
    })
  );
}

/**
 * Converts an uploaded Word (.docx) file into a faithful PDF preserving exact Word layout,
 * margins, tables, logos, headers/footers, and typography by rendering via docx-preview inside
 * an isolated clean iframe and capturing each page into a multi-page PDF.
 */
export async function convertWordFileToPdf(file: File): Promise<WordToPdfConversionResult> {
  const validation = validateUploadFile(file, 'word');
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  const lower = file.name.trim().toLowerCase();
  const arrayBuffer = await file.arrayBuffer();
  const headerBytes = new Uint8Array(arrayBuffer.slice(0, 4));
  const isZipDocx = headerBytes[0] === 0x50 && headerBytes[1] === 0x4b;

  if (lower.endsWith('.doc') && !isZipDocx) {
    throw new Error(
      'File berformat Word lama (.doc biner) tidak dapat dikonversi otomatis di browser. Simpan ulang file sebagai .docx di Microsoft Word atau unggah langsung file PDF-nya.'
    );
  }

  if (!isZipDocx) {
    throw new Error(
      'Struktur file Word (.docx) tidak valid atau rusak. Pastikan file dapat dibuka di Microsoft Word lalu coba lagi.'
    );
  }

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('Konversi pratinjau Word ke PDF hanya dapat dijalankan di browser.');
  }

  // Render inside an isolated offscreen iframe so app CSS (Tailwind v4) never alters Word styles
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.left = '-100000px';
  iframe.style.top = '0';
  iframe.style.width = '1120px';
  iframe.style.height = '1600px';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  iframe.style.background = '#ffffff';
  document.body.appendChild(iframe);

  try {
    const iframeDoc = iframe.contentDocument;
    if (!iframeDoc) {
      throw new Error('Gagal menyiapkan kanvas pratinjau PDF. Silakan coba lagi.');
    }

    iframeDoc.open();
    iframeDoc.write(
      '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' +
        'html,body{margin:0;padding:0;background:#ffffff;color:#000000;}' +
        '.docx-wrapper{background:#ffffff !important;padding:0 !important;display:flex;flex-direction:column;align-items:center;}' +
        '.docx-wrapper > section.docx{box-shadow:none !important;margin:0 !important;background:#ffffff !important;}' +
        '</style></head><body><div id="docx-render-root"></div></body></html>'
    );
    iframeDoc.close();

    const container = iframeDoc.getElementById('docx-render-root');
    if (!container) {
      throw new Error('Gagal menyiapkan kontainer konversi dokumen Word.');
    }

    await renderAsync(arrayBuffer, container, iframeDoc.head, {
      className: 'docx',
      inWrapper: true,
      ignoreWidth: false,
      ignoreHeight: false,
      ignoreFonts: false,
      breakPages: true,
      ignoreLastRenderedPageBreak: false,
      experimental: true,
      useBase64URL: true,
      renderHeaders: true,
      renderFooters: true,
      renderFootnotes: true,
      renderEndnotes: true,
    });

    await waitForImagesInDocument(iframeDoc);
    // Allow browser layout & font metrics to settle
    await new Promise<void>((resolve) => window.setTimeout(resolve, 120));

    const pageSections = Array.from(
      container.querySelectorAll<HTMLElement>('section.docx')
    );
    const targets: HTMLElement[] =
      pageSections.length > 0 ? pageSections : [container];

    let pdf: jsPDF | null = null;
    let totalPages = 0;

    for (let i = 0; i < targets.length; i++) {
      const pageEl = targets[i];
      const rect = pageEl.getBoundingClientRect();
      const targetWidth = Math.max(1, Math.ceil(rect.width || pageEl.scrollWidth || 794));
      const targetHeight = Math.max(1, Math.ceil(rect.height || pageEl.scrollHeight || 1123));

      const canvas = await html2canvas(pageEl, {
        scale: 1.75,
        backgroundColor: '#ffffff',
        useCORS: true,
        allowTaint: true,
        logging: false,
        width: targetWidth,
        height: targetHeight,
        windowWidth: Math.max(1120, targetWidth + 40),
        windowHeight: Math.max(1600, targetHeight + 40),
      });

      const isLandscape = canvas.width > canvas.height * 1.05;
      // Convert pixel dimensions (96 DPI CSS px) to mm (25.4 / 96) with sensible A4 clamp
      const pxToMm = 25.4 / 96;
      const pageW = Math.max(120, Math.min(420, targetWidth * pxToMm));
      const pageH = Math.max(120, Math.min(600, targetHeight * pxToMm));

      // If single container is taller than ~1.6x A4 height (no explicit page breaks in docx), slice vertically into A4 pages
      const standardA4HeightMm = isLandscape ? 210 : 297;
      const shouldSliceTallContent =
        pageSections.length === 0 && pageH > standardA4HeightMm * 1.25;

      if (shouldSliceTallContent) {
        const sliceRatio = standardA4HeightMm / pageW;
        const sliceHeightPx = Math.max(1, Math.floor(canvas.width * sliceRatio));
        let offsetY = 0;
        while (offsetY < canvas.height) {
          const currentSliceH = Math.min(sliceHeightPx, canvas.height - offsetY);
          const sliceCanvas = document.createElement('canvas');
          sliceCanvas.width = canvas.width;
          sliceCanvas.height = sliceHeightPx;
          const ctx = sliceCanvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
            ctx.drawImage(
              canvas,
              0,
              offsetY,
              canvas.width,
              currentSliceH,
              0,
              0,
              canvas.width,
              currentSliceH
            );
          }
          const imgData = sliceCanvas.toDataURL('image/jpeg', 0.94);
          if (!pdf) {
            pdf = new jsPDF({
              orientation: isLandscape ? 'landscape' : 'portrait',
              unit: 'mm',
              format: [pageW, standardA4HeightMm],
              compress: true,
            });
          } else {
            pdf.addPage([pageW, standardA4HeightMm], isLandscape ? 'landscape' : 'portrait');
          }
          pdf.addImage(imgData, 'JPEG', 0, 0, pageW, standardA4HeightMm, undefined, 'FAST');
          totalPages++;
          offsetY += sliceHeightPx;
        }
      } else {
        const imgData = canvas.toDataURL('image/jpeg', 0.94);
        if (!pdf) {
          pdf = new jsPDF({
            orientation: isLandscape ? 'landscape' : 'portrait',
            unit: 'mm',
            format: [pageW, pageH],
            compress: true,
          });
        } else {
          pdf.addPage([pageW, pageH], isLandscape ? 'landscape' : 'portrait');
        }
        pdf.addImage(imgData, 'JPEG', 0, 0, pageW, pageH, undefined, 'FAST');
        totalPages++;
      }
    }

    if (!pdf || totalPages === 0) {
      throw new Error('Konversi Word ke PDF tidak menghasilkan halaman. Silakan coba lagi.');
    }

    const pdfArrayBuffer = pdf.output('arraybuffer');
    const pdfBlob = new Blob([pdfArrayBuffer], { type: 'application/pdf' });
    const pdfBase64 = arrayBufferToBase64(pdfArrayBuffer);

    return {
      pdfBlob,
      pdfBase64,
      pageCount: totalPages,
    };
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'Gagal mengonversi file Word ke pratinjau PDF. Silakan coba lagi.';
    throw new Error(message);
  } finally {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  }
}
