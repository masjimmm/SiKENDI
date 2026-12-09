import type {
  AccreditationItem,
  AuditActionType,
  DocumentAuditEntry,
  DocumentCategory,
  DocumentHealthStatus,
  ExpiryAlertWindow,
  HospitalDocument,
  HospitalUnit,
  LifecycleStage,
  MainModule,
  ManualSignatureBundle,
  ManualSignatureStatus,
  ManualSignerKey,
  PedomanSubcategory,
  PortalNotification,
  QrTraining,
  ReleaseMilestoneItem,
  SmartSearchResponse,
  UmandRecord,
  UserAccount,
  WorkflowEventNotification,
} from '../types/qr';
import { HOSPITAL_UNITS } from '../types/qr';
import {
  compareTimestampsDesc,
  diffInWibCalendarDays,
  formatWibDateOnly,
  getWibDateKey,
  getWibParts,
  toWibDateKeyFromValue,
} from './wibTime';

export const CATEGORY_CODES: Record<DocumentCategory, string> = {
  Kebijakan: 'KEB',
  Pedoman: 'PED',
  Panduan: 'PAN',
  SPO: 'SPO',
  SK: 'SK',
  'Program Kerja': 'PRK',
  'Laporan Evaluasi': 'LEV',
};

export const CATEGORY_DISPLAY_LABELS: Record<DocumentCategory, string> = {
  Kebijakan: 'Kebijakan',
  Pedoman: 'Pedoman',
  Panduan: 'Panduan',
  SPO: 'SPO',
  SK: 'SK Tim',
  'Program Kerja': 'Program Kerja',
  'Laporan Evaluasi': 'Laporan Kerja Evaluasi',
};

export const REGULATION_FOLDER_ORDER: DocumentCategory[] = [
  'Kebijakan',
  'Pedoman',
  'Panduan',
  'SK',
  'SPO',
  'Program Kerja',
  'Laporan Evaluasi',
];

export function getRegulationFolderLabel(category: DocumentCategory): string {
  if (category === 'SK') return 'SK Tim';
  if (category === 'Laporan Evaluasi') return 'Laporan Evaluasi';
  return category;
}

export const PEDOMAN_SUBCATEGORIES: PedomanSubcategory[] = [
  'Pedoman Pelayanan',
  'Pedoman Pengorganisasian',
  'Pedoman Kerja',
];

export const PENDING_DOC_NUMBER_LABEL = 'Menunggu Penomoran QR';

export interface DocumentWorkflowPolicy {
  category: DocumentCategory;
  displayLabel: string;
  requiredSigners: ManualSignerKey[];
  requiresSignedScan: boolean;
  requiresInitialPdfPair: boolean;
  requiresKadeptReview: boolean;
  requiresQrReview: boolean;
  /** Hanya berlaku untuk SPO dan Kebijakan */
  requiresControlCopy: boolean;
  /** Hanya berlaku untuk SPO */
  requiresSocialization: boolean;
  subcategories?: readonly string[];
  signatureSummary: string;
  workflowSummary: string;
}

export function getDocumentCategoryLabel(category: DocumentCategory): string {
  return CATEGORY_DISPLAY_LABELS[category] ?? category;
}

export function getDocumentWorkflowPolicy(category: DocumentCategory): DocumentWorkflowPolicy {
  switch (category) {
    case 'SPO':
      return {
        category,
        displayLabel: 'SPO',
        requiredSigners: ['kanit', 'kadeptKadiv', 'direktur'],
        requiresSignedScan: true,
        requiresInitialPdfPair: true,
        requiresKadeptReview: true,
        requiresQrReview: true,
        requiresControlCopy: true,
        requiresSocialization: true,
        signatureSummary: '3 Tanda Tangan Manual (KANIT, KADEPT/KADIV, DIREKTUR)',
        workflowSummary:
          'Input/Form SPO → Review KADEPT/KADIV → Review QR → Cetak & 3 TTD Manual → CC/UNCC → Sosialisasi UMAN → Rilis QR',
      };
    case 'Kebijakan':
      return {
        category,
        displayLabel: 'Kebijakan',
        requiredSigners: ['kanit', 'kadeptKadiv', 'direktur'],
        requiresSignedScan: true,
        requiresInitialPdfPair: false,
        requiresKadeptReview: true,
        requiresQrReview: true,
        requiresControlCopy: true,
        requiresSocialization: false,
        signatureSummary: '3 Tanda Tangan Manual (Prepared By: KANIT, Reviewed By: KADEPT/KADIV, Approved By: DIREKTUR)',
        workflowSummary:
          'Upload Word → Review KADEPT/KADIV → Review QR → Cetak & 3 TTD Manual → Upload Scan PDF → CC/UNCC → Rilis QR',
      };
    case 'Pedoman':
      return {
        category,
        displayLabel: 'Pedoman',
        requiredSigners: ['direktur'],
        requiresSignedScan: true,
        requiresInitialPdfPair: false,
        requiresKadeptReview: true,
        requiresQrReview: true,
        requiresControlCopy: false,
        requiresSocialization: false,
        subcategories: PEDOMAN_SUBCATEGORIES,
        signatureSummary: '1 Tanda Tangan Manual (Approved By: DIREKTUR RS saja)',
        workflowSummary:
          'Upload Word → Review KADEPT/KADIV → Review QR → Cetak & 1 TTD Direktur RS → Upload Scan PDF → Rilis QR',
      };
    case 'Panduan':
      return {
        category,
        displayLabel: 'Panduan',
        requiredSigners: ['direktur'],
        requiresSignedScan: true,
        requiresInitialPdfPair: false,
        requiresKadeptReview: true,
        requiresQrReview: true,
        requiresControlCopy: false,
        requiresSocialization: false,
        signatureSummary: '1 Tanda Tangan Manual (Approved By: DIREKTUR RS saja)',
        workflowSummary:
          'Upload Word → Review KADEPT/KADIV → Review QR → Cetak & 1 TTD Direktur RS → Upload Scan PDF → Rilis QR',
      };
    case 'SK':
      return {
        category,
        displayLabel: 'SK Tim',
        requiredSigners: ['direktur'],
        requiresSignedScan: true,
        requiresInitialPdfPair: false,
        requiresKadeptReview: true,
        requiresQrReview: true,
        requiresControlCopy: false,
        requiresSocialization: false,
        signatureSummary: '1 Tanda Tangan Manual (Approved By: DIREKTUR RS saja)',
        workflowSummary:
          'Upload Word → Review KADEPT/KADIV → Review QR → Cetak & 1 TTD Direktur RS → Upload Scan PDF → Rilis QR',
      };
    case 'Program Kerja':
      return {
        category,
        displayLabel: 'Program Kerja',
        requiredSigners: ['programPic', 'direktur'],
        requiresSignedScan: true,
        requiresInitialPdfPair: false,
        requiresKadeptReview: true,
        requiresQrReview: true,
        requiresControlCopy: false,
        requiresSocialization: false,
        signatureSummary: '2 Tanda Tangan Manual (Ketua Program / PIC & DIREKTUR RS)',
        workflowSummary:
          'Upload Word → Review KADEPT/KADIV → Review QR → Cetak & 2 TTD Manual (Ketua Program/PIC + Direktur) → Upload Scan PDF → Rilis QR',
      };
    case 'Laporan Evaluasi':
      return {
        category,
        displayLabel: 'Laporan Kerja Evaluasi',
        requiredSigners: ['programPic', 'direktur'],
        requiresSignedScan: true,
        requiresInitialPdfPair: false,
        requiresKadeptReview: true,
        requiresQrReview: true,
        requiresControlCopy: false,
        requiresSocialization: false,
        signatureSummary: '2 Tanda Tangan Manual (Ketua Program / PIC & DIREKTUR RS)',
        workflowSummary:
          'Upload Word → Review KADEPT/KADIV → Review QR → Cetak & 2 TTD Manual (Ketua Program/PIC + Direktur) → Upload Scan PDF → Rilis QR',
      };
  }
}

export const UNIT_CODES: Record<HospitalUnit, string> = {
  IGD: 'IGD',
  ICU: 'ICU',
  Farmasi: 'FAR',
  Keperawatan: 'KEP',
  'FMS/GA': 'FMS',
  'Rekam Medis': 'RM',
  Laboratorium: 'LAB',
  QR: 'QR',
};

export const MANUAL_SIGNATURE_STATUS_LABELS: Record<ManualSignatureStatus, string> = {
  belum_diproses: 'Belum Diproses',
  menunggu_ttd: 'Menunggu Tanda Tangan',
  sudah_ditandatangani: 'Sudah Ditandatangani',
};

export function createDefaultManualSignatures(
  unit: HospitalUnit,
  kanitName?: string,
  kadeptKadivName?: string,
  direkturName = 'dr. Deasy Sugesty, MARS',
  initialStatus: ManualSignatureStatus = 'belum_diproses',
  programPicName?: string
): ManualSignatureBundle {
  return {
    kanit: {
      roleLabel: 'Kepala Unit (KANIT)',
      signerName: kanitName || `Kepala Unit ${unit}`,
      signerTitle: `Kepala Unit ${unit}`,
      status: initialStatus,
    },
    kadeptKadiv: {
      roleLabel: 'Kepala Departemen / Divisi (KADEPT / KADIV)',
      signerName: kadeptKadivName || `Kadept / Kadiv Pembina ${unit}`,
      signerTitle: 'Kepala Departemen / Kepala Divisi',
      status: initialStatus,
    },
    programPic: {
      roleLabel: 'Ketua Program / PIC Penanggung Jawab',
      signerName: programPicName || kanitName || `Ketua Program Unit ${unit}`,
      signerTitle: `Ketua Program / PIC Unit ${unit}`,
      status: initialStatus,
    },
    direktur: {
      roleLabel: 'Direktur Rumah Sakit',
      signerName: direkturName,
      signerTitle: 'Direktur Mayapada Hospital Kuningan',
      status: initialStatus,
    },
  };
}

export function areAllManualSignaturesVerified(
  bundle?: ManualSignatureBundle,
  category: DocumentCategory = 'SPO'
): boolean {
  const policy = getDocumentWorkflowPolicy(category);
  if (policy.requiredSigners.length === 0) return true;
  if (!bundle) return false;
  return policy.requiredSigners.every(
    (key) => bundle[key]?.status === 'sudah_ditandatangani'
  );
}

export function diffInDays(targetIso: string, referenceDate: Date = new Date()): number {
  return diffInWibCalendarDays(targetIso, referenceDate);
}

export interface DocumentHealthAnalysis {
  status: DocumentHealthStatus;
  colorTone: 'green' | 'amber' | 'red' | 'blue';
  statusLabel: string;
  daysUntilExpiry: number;
  daysSinceLastReview: number;
  expiryWindow: ExpiryAlertWindow;
  annualReviewDue: boolean;
}

export function getWorkflowStageLabel(doc: Pick<HospitalDocument, 'stage' | 'workflowSubStatus'>): string {
  if (doc.stage === 'archived') return 'Obsolete / Arsip';
  if (doc.stage === 'evaluation') return 'Berlaku (Aktif)';
  if (doc.stage === 'draft') {
    if (doc.workflowSubStatus === 'revisi_qr') return 'Revisi QR';
    if (doc.workflowSubStatus === 'perlu_revisi') return 'PERLU REVISI – KADEPT/KADIV';
    return 'Draft Unit';
  }
  if (doc.stage === 'approver_review') return 'Menunggu Persetujuan';
  if (doc.stage === 'qr_review') return 'Review QR';
  if (doc.stage === 'ready_to_print') return 'Disetujui QR – Siap Dicetak';
  if (doc.stage === 'pending_verification') return 'Menunggu Verifikasi Dokumen Bertanda Tangan';
  return 'Dalam Proses';
}

export function analyzeDocumentHealth(
  doc: HospitalDocument,
  referenceDate: Date = new Date()
): DocumentHealthAnalysis {
  const hasValidExpiry = Boolean(
    doc.expiryDate && doc.expiryDate.trim() && !Number.isNaN(new Date(doc.expiryDate).getTime())
  );
  const daysUntilExpiry = hasValidExpiry ? diffInDays(doc.expiryDate, referenceDate) : 9999;
  const hasValidReview = Boolean(
    doc.lastReviewedAt && doc.lastReviewedAt.trim() && !Number.isNaN(new Date(doc.lastReviewedAt).getTime())
  );
  const daysSinceLastReview = hasValidReview
    ? Math.max(0, -diffInDays(doc.lastReviewedAt, referenceDate))
    : 0;

  if (doc.stage === 'archived') {
    return {
      status: 'obsolete',
      colorTone: 'red',
      statusLabel: 'Obsolete / Arsip',
      daysUntilExpiry,
      daysSinceLastReview,
      expiryWindow: null,
      annualReviewDue: false,
    };
  }

  if (doc.stage !== 'evaluation') {
    const label = getWorkflowStageLabel(doc);
    const isNeedsRevision =
      doc.workflowSubStatus === 'perlu_revisi' || doc.workflowSubStatus === 'revisi_qr';
    return {
      status: 'dalam_proses',
      colorTone: isNeedsRevision ? 'amber' : 'blue',
      statusLabel: label,
      daysUntilExpiry,
      daysSinceLastReview,
      expiryWindow: null,
      annualReviewDue: false,
    };
  }

  // Stage 6: evaluation (live / released documents)
  if (hasValidExpiry && daysUntilExpiry < 0) {
    return {
      status: 'expired',
      colorTone: 'red',
      statusLabel: 'Expired',
      daysUntilExpiry,
      daysSinceLastReview,
      expiryWindow: 'Expired',
      annualReviewDue: false,
    };
  }

  let expiryWindow: ExpiryAlertWindow = null;
  if (hasValidExpiry) {
    if (daysUntilExpiry <= 30) {
      expiryWindow = 'H-1 Bulan';
    } else if (daysUntilExpiry <= 90) {
      expiryWindow = 'H-3 Bulan';
    } else if (daysUntilExpiry <= 180) {
      expiryWindow = 'H-6 Bulan';
    }
  }

  const annualReviewDue = hasValidReview && daysSinceLastReview >= 365;

  if (expiryWindow !== null) {
    return {
      status: 'mendekati_expired',
      colorTone: 'amber',
      statusLabel: `Mendekati Expired (${expiryWindow})`,
      daysUntilExpiry,
      daysSinceLastReview,
      expiryWindow,
      annualReviewDue,
    };
  }

  if (annualReviewDue) {
    return {
      status: 'perlu_review',
      colorTone: 'amber',
      statusLabel: 'Wajib Review Tahunan',
      daysUntilExpiry,
      daysSinceLastReview,
      expiryWindow: null,
      annualReviewDue: true,
    };
  }

  return {
    status: 'berlaku',
    colorTone: 'green',
    statusLabel: hasValidExpiry ? 'Berlaku (Aktif)' : 'Berlaku (Masa Berlaku Belum Ditetapkan)',
    daysUntilExpiry,
    daysSinceLastReview,
    expiryWindow: null,
    annualReviewDue: false,
  };
}

/**
 * Extracts trailing/first numeric sequence from a document number like "014/SPO/IGD/MHKN/2026"
 */
export function extractSequenceFromDocNumber(docNumber: string): number | null {
  const match = docNumber.trim().match(/^(\d{1,5})\b/) ?? docNumber.match(/(\d{1,5})/);
  if (!match) return null;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Generates the next sequential document number for a category + unit.
 */
export function getNextDocumentNumber(
  documents: HospitalDocument[],
  category: DocumentCategory,
  unit: HospitalUnit,
  year: number = new Date().getFullYear(),
  manualOverride?: string
): { docNumber: string; sequenceNumber: number } {
  const catCode = CATEGORY_CODES[category];
  const unitCode = UNIT_CODES[unit];

  if (manualOverride && manualOverride.trim().length > 0) {
    const clean = manualOverride.trim();
    const extracted = extractSequenceFromDocNumber(clean) ?? 1;
    return {
      docNumber: clean,
      sequenceNumber: extracted,
    };
  }

  const matching = documents.filter((d) => d.category === category && d.unit === unit);
  let maxSeq = 0;
  for (const doc of matching) {
    const fromField = Number.isFinite(doc.sequenceNumber) ? doc.sequenceNumber : 0;
    const fromNumber = extractSequenceFromDocNumber(doc.docNumber) ?? 0;
    maxSeq = Math.max(maxSeq, fromField, fromNumber);
  }

  const nextSeq = maxSeq + 1;
  const padded = String(nextSeq).padStart(3, '0');
  return {
    docNumber: `${padded}/${catCode}/${unitCode}/MHKN/${year}`,
    sequenceNumber: nextSeq,
  };
}

export function incrementVersion(version: string): string {
  const match = version.match(/v?(\d+)(?:\.(\d+))?/i);
  if (!match) return 'v2.0';
  const major = Number.parseInt(match[1], 10);
  return `v${major + 1}.0`;
}

// ---------------------------------------------------------------------------
// Role-Based Access Control (RBAC) Rules — MHKN Regulation Governance
// ---------------------------------------------------------------------------

export function canAccessModule(user: UserAccount, module: MainModule): boolean {
  if (user.role === 'admin_qr') return true;
  if (
    module === 'accounts' ||
    module === 'timesheets' ||
    module === 'audit_log' ||
    module === 'sync_db'
  ) {
    return false;
  }
  return true;
}

export function isKanitUser(user: UserAccount | null | undefined): boolean {
  if (!user || !user.active || user.role !== 'user_unit') return false;
  return (
    user.positionLevel === 'kanit' ||
    user.title.toLowerCase().includes('kanit') ||
    user.title.toLowerCase().includes('kepala unit')
  );
}

/**
 * Approver (KADEPT / KADIV) can only approve/return regulations belonging to their managed units.
 */
export function getApproverManagedUnits(user: UserAccount | null | undefined): HospitalUnit[] {
  if (!user || user.role !== 'approver') return [];
  if (Array.isArray(user.managedUnits) && user.managedUnits.length > 0) {
    return user.managedUnits;
  }
  return [user.unit];
}

/**
 * Revisi Ketiga — Revisi 1:
 * Admin QR, Approver (KADEPT/KADIV), and User/KANIT all have access to Input Dokumen
 * scoped to their authorized units while keeping full review/approval workflow intact.
 */
export function canCreateRegulation(user: UserAccount | null | undefined): boolean {
  if (!user || !user.active) return false;
  if (user.role === 'admin_qr') return true;
  if (user.role === 'approver') return true;
  return isKanitUser(user);
}

export function getAllowedInputUnits(user: UserAccount | null | undefined): HospitalUnit[] {
  if (!user || !user.active) return [];
  if (user.role === 'admin_qr') return [...HOSPITAL_UNITS];
  if (user.role === 'approver') return getApproverManagedUnits(user);
  if (isKanitUser(user)) return [user.unit];
  return [];
}

export function canInputForUnit(
  user: UserAccount | null | undefined,
  unit: HospitalUnit
): boolean {
  return getAllowedInputUnits(user).includes(unit);
}

/** Revisi 2C: ONLY Admin QR may set or edit document expiry dates */
export function canManageExpiryDate(user: UserAccount | null | undefined): boolean {
  return Boolean(user && user.active && user.role === 'admin_qr');
}

/** ONLY Admin QR may assign or edit official document numbers */
export function canManageDocNumber(user: UserAccount | null | undefined): boolean {
  return Boolean(user && user.active && user.role === 'admin_qr');
}

/**
 * Synchronizes uploaded/downloaded Word & PDF file names strictly to the user-entered
 * document title while preserving the original file extension (.doc, .docx, .pdf).
 * Example: title="SPO Tumpah", originalFileName="SPO_Pengelolaan_Tumpahan.docx" -> "SPO_Tumpah.docx"
 */
export function buildTitleSyncedFileName(
  title: string,
  originalFileName?: string,
  fallbackExt: '.docx' | '.doc' | '.pdf' = '.pdf'
): string {
  const cleanOriginal = (originalFileName ?? '').trim();
  const extMatch = cleanOriginal.match(/(\.[a-z0-9]+)$/i);
  const ext = extMatch ? extMatch[1].toLowerCase() : fallbackExt;

  const normalizedStem = title
    .trim()
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 90);

  if (!normalizedStem) {
    return cleanOriginal || `Dokumen_MHKN${ext}`;
  }
  return `${normalizedStem}${ext}`;
}

/** Revisi 8: ONLY Admin QR may grant/preview/apply CC or UNCC stamps */
export function canManageCopyStamps(user: UserAccount | null | undefined): boolean {
  return Boolean(user && user.active && user.role === 'admin_qr');
}

export function canApproveForUnit(user: UserAccount | null | undefined, unit: HospitalUnit): boolean {
  if (!user || !user.active) return false;
  if (user.role !== 'approver') return false;
  return getApproverManagedUnits(user).includes(unit);
}

export function canEditUnit(user: UserAccount, unit: HospitalUnit): boolean {
  if (user.role === 'admin_qr') return true;
  if (isKanitUser(user)) return user.unit === unit;
  return false;
}

/**
 * Enforces visibility rules across all workflow stages:
 * - Released ('evaluation') and archived documents are visible across units.
 * - Stage 4 ('ready_to_print'): Admin QR, owner-unit KANIT, or Approver who created the document.
 * - Other pre-release stages: Admin QR, owner-unit KANIT, or Approver managing that unit.
 */
export function canViewDocument(user: UserAccount | null | undefined, doc: HospitalDocument): boolean {
  if (!user) return false;
  if (user.role === 'admin_qr') return true;

  // Released & Archived documents are accessible hospital-wide
  if (doc.stage === 'evaluation' || doc.stage === 'archived') {
    return true;
  }

  // Stage 4: Disetujui QR – Siap Dicetak -> Admin QR, owner-unit KANIT, or Approver managing unit / creator
  if (doc.stage === 'ready_to_print') {
    if (isKanitUser(user) && user.unit === doc.unit) return true;
    if (user.role === 'approver' && (doc.createdByUserId === user.id || canApproveForUnit(user, doc.unit))) return true;
    return false;
  }

  // Other pre-release stages (draft, approver_review, qr_review, pending_verification)
  if (isKanitUser(user) && user.unit === doc.unit) {
    return true;
  }

  if (user.role === 'approver' && canApproveForUnit(user, doc.unit)) {
    return doc.stage !== 'draft' || doc.createdByUserId === user.id;
  }

  return false;
}

export function canViewControlCopyAnalytics(user: UserAccount): boolean {
  return user.role === 'admin_qr';
}

export function canReviewQr(user: UserAccount): boolean {
  return user.role === 'admin_qr';
}

export function canApproveDocument(user: UserAccount): boolean {
  return user.role === 'approver' || user.role === 'admin_qr';
}

export function hasCompleteDraftFilePair(
  doc: Pick<HospitalDocument, 'wordFileName' | 'pdfFileName'> & { category?: DocumentCategory }
): boolean {
  const policy = getDocumentWorkflowPolicy(doc.category ?? 'SPO');
  if (policy.requiresInitialPdfPair) {
    return Boolean(doc.wordFileName?.trim()) && Boolean(doc.pdfFileName?.trim());
  }
  return Boolean(doc.wordFileName?.trim()) || Boolean(doc.pdfFileName?.trim());
}

export function hasCompleteSignedReleasePackage(
  doc: Pick<
    HospitalDocument,
    'category' | 'finalWordFileName' | 'wordFileName' | 'signedPdfFileName' | 'manualSignatures'
  >
): boolean {
  const policy = getDocumentWorkflowPolicy(doc.category);
  const hasWordFinal = Boolean((doc.finalWordFileName ?? doc.wordFileName)?.trim());
  if (!policy.requiresSignedScan) {
    return hasWordFinal;
  }
  const hasSignedPdf = Boolean(doc.signedPdfFileName?.trim());
  const requiredSigned = areAllManualSignaturesVerified(doc.manualSignatures, doc.category);
  return hasWordFinal && hasSignedPdf && requiredSigned;
}

/**
 * Checks whether a candidate official document number already exists on another document.
 * Draft placeholders (starting with DRAFT/) are ignored so multiple drafts can coexist.
 */
export function isDuplicateDocumentNumber(
  documents: Pick<HospitalDocument, 'id' | 'docNumber'>[],
  candidateNumber: string,
  excludeDocId?: string
): boolean {
  const normalized = candidateNumber.trim().toLowerCase();
  if (
    !normalized ||
    normalized.startsWith('draft/') ||
    normalized === PENDING_DOC_NUMBER_LABEL.toLowerCase()
  ) {
    return false;
  }
  return documents.some(
    (doc) => doc.id !== excludeDocId && doc.docNumber.trim().toLowerCase() === normalized
  );
}

/**
 * Validates that an uploaded Formulir Notulen filename strictly ends with .pdf
 */
export function isValidNotulenPdfFileName(fileName: string): boolean {
  return fileName.trim().toLowerCase().endsWith('.pdf');
}

/**
 * Enforces strict stage progression & role authority so no stage can be skipped
 * or altered by unauthorized accounts, while adapting to document-type policies.
 */
export function validateStageTransition(
  doc: HospitalDocument,
  targetStage: LifecycleStage,
  actor: UserAccount | null | undefined
): { ok: boolean; error?: string } {
  if (!actor || !actor.active) {
    return { ok: false, error: 'Akun pengguna tidak aktif atau belum terautentikasi.' };
  }

  const from = doc.stage;
  if (from === targetStage) {
    return { ok: true };
  }

  const policy = getDocumentWorkflowPolicy(doc.category);

  if (from === 'draft' && targetStage === 'approver_review') {
    if (!canInputForUnit(actor, doc.unit)) {
      return {
        ok: false,
        error: 'Anda tidak memiliki kewenangan mengajukan dokumen pada unit ini.',
      };
    }
    if (!hasCompleteDraftFilePair(doc)) {
      return {
        ok: false,
        error: policy.requiresInitialPdfPair
          ? 'Pasangan berkas Word (.docx) dan PDF (.pdf) wajib lengkap sebelum pengajuan SPO.'
          : 'Berkas Word (.doc/.docx) wajib diunggah sebelum pengajuan dokumen.',
      };
    }
    return { ok: true };
  }

  if (
    from === 'draft' &&
    targetStage === 'qr_review' &&
    (doc.workflowSubStatus === 'revisi_qr' || actor.role === 'approver')
  ) {
    if (!canInputForUnit(actor, doc.unit)) {
      return {
        ok: false,
        error: 'Anda tidak memiliki kewenangan mengajukan dokumen ke Review QR pada unit ini.',
      };
    }
    if (!hasCompleteDraftFilePair(doc)) {
      return {
        ok: false,
        error: policy.requiresInitialPdfPair
          ? 'Pasangan berkas Word (.docx) dan PDF (.pdf) wajib lengkap sebelum pengajuan ke QR.'
          : 'Berkas Word (.doc/.docx) wajib tersedia sebelum pengajuan ke QR.',
      };
    }
    return { ok: true };
  }

  if (from === 'approver_review' && (targetStage === 'qr_review' || targetStage === 'draft')) {
    if (!canApproveForUnit(actor, doc.unit) && !(actor.role === 'admin_qr' && doc.unit === 'QR')) {
      return {
        ok: false,
        error: 'Hanya Approver (KADEPT/KADIV) unit terkait yang berwenang memproses tahap ini.',
      };
    }
    return { ok: true };
  }

  if (
    from === 'qr_review' &&
    (targetStage === 'ready_to_print' ||
      (!policy.requiresSignedScan && targetStage === 'pending_verification') ||
      targetStage === 'draft')
  ) {
    if (actor.role !== 'admin_qr') {
      return { ok: false, error: 'Hanya Admin Departemen QR yang berwenang memproses Review QR.' };
    }
    return { ok: true };
  }

  if (from === 'ready_to_print' && targetStage === 'pending_verification') {
    if (!canInputForUnit(actor, doc.unit)) {
      return {
        ok: false,
        error: 'Hanya pemilik dokumen / KANIT unit terkait atau Admin QR yang dapat mengunggah berkas bertanda tangan manual.',
      };
    }
    return { ok: true };
  }

  if (from === 'pending_verification' && targetStage === 'evaluation') {
    if (actor.role !== 'admin_qr') {
      return { ok: false, error: 'Hanya Admin QR yang dapat memverifikasi dan merilis dokumen.' };
    }
    if (!hasCompleteSignedReleasePackage(doc)) {
      return {
        ok: false,
        error: policy.requiresSignedScan
          ? `Verifikasi tanda tangan manual (${policy.signatureSummary}), Scan PDF bertanda tangan, dan Word final wajib lengkap sebelum rilis.`
          : 'Berkas Word final wajib tersedia sebelum dokumen dirilis.',
      };
    }
    return { ok: true };
  }

  if (from === 'evaluation' && (targetStage === 'draft' || targetStage === 'archived')) {
    if (actor.role !== 'admin_qr' && !(isKanitUser(actor) && actor.unit === doc.unit)) {
      return {
        ok: false,
        error: 'Hanya Admin QR atau KANIT pemilik yang dapat melakukan evaluasi berkala/obsolete.',
      };
    }
    return { ok: true };
  }

  return {
    ok: false,
    error: `Transisi tahap dari "${from}" ke "${targetStage}" tidak diizinkan (tahap alur kerja tidak boleh dilewati).`,
  };
}

/**
 * Computes the 5 official final-stage release milestones with Date, PIC, and Status
 * adapted cleanly to the document's workflow policy.
 */
export function getReleaseMilestones(
  doc: HospitalDocument,
  linkedUmand?: UmandRecord
): ReleaseMilestoneItem[] {
  const policy = getDocumentWorkflowPolicy(doc.category);
  const reqCount = policy.requiredSigners.length;
  const requiredSigned = areAllManualSignaturesVerified(doc.manualSignatures, doc.category);
  const hasWordFinal = Boolean(doc.finalWordFileName || doc.wordFileName);
  const hasSignedPackage = policy.requiresSignedScan
    ? Boolean(doc.signedPdfFileName) && hasWordFinal
    : hasWordFinal;
  const signaturesDone = hasSignedPackage && requiredSigned;

  const qrVerifiedDone =
    signaturesDone &&
    (Boolean(doc.qrVerifiedAt) ||
      (reqCount > 0 && Boolean(doc.manualSignatures.direktur.verifiedAt)) ||
      (reqCount === 0 && Boolean(doc.qrReviewedAt)) ||
      doc.stage === 'evaluation');

  const ccDone =
    Boolean(doc.ccCompleted) ||
    (doc.stage === 'evaluation' && Boolean(doc.distributed));

  const copyLabel = doc.copyStampType === 'uncc' ? 'UNCC' : 'CC';

  const activeLinkedUmand = linkedUmand && !linkedUmand.cancelledAt ? linkedUmand : undefined;
  const umanDone =
    Boolean(activeLinkedUmand) ||
    Boolean(doc.socialized && doc.linkedUmandId) ||
    (doc.stage === 'evaluation' && Boolean(doc.socialized));

  const releasedDone = doc.stage === 'evaluation' && doc.workflowSubStatus === 'rilis';

  const signatureStatusLabel =
    reqCount === 0
      ? 'Tanpa TTD Manual (Sesuai Kebijakan)'
      : signaturesDone
      ? reqCount === 1
        ? 'Selesai (1/1 TTD Direktur)'
        : reqCount === 2
        ? 'Selesai (2/2 TTD Ketua Program & Direktur)'
        : 'Selesai (3/3 TTD Manual)'
      : hasSignedPackage
      ? reqCount === 1
        ? 'Menunggu Verifikasi TTD Direktur'
        : reqCount === 2
        ? 'Menunggu Verifikasi 2 TTD (Ketua Program/PIC & Direktur)'
        : 'Menunggu Verifikasi 3 TTD'
      : 'Belum Unggah Scan TTD';

  const items: ReleaseMilestoneItem[] = [
    {
      key: 'signatures',
      label: reqCount === 0 ? 'Persyaratan Tanda Tangan' : 'Tanda Tangan Lengkap',
      completed: signaturesDone,
      statusLabel: signatureStatusLabel,
      date:
        reqCount === 0
          ? doc.qrReviewedAt || doc.createdAt
          : doc.manualSignatures.direktur.verifiedAt || doc.signedPackageUploadedAt || '-',
      pic:
        reqCount === 0
          ? doc.qrReviewedBy || doc.createdBy
          : doc.signedPackageUploadedBy || doc.manualSignatures.kanit.signerName || doc.createdBy,
    },
    {
      key: 'qr_verified',
      label: 'Verifikasi QR Selesai',
      completed: qrVerifiedDone,
      statusLabel: qrVerifiedDone ? 'Terverifikasi QR' : 'Menunggu Verifikasi QR',
      date:
        doc.qrVerifiedAt ||
        doc.manualSignatures.direktur.verifiedAt ||
        doc.qrReviewedAt ||
        '-',
      pic:
        doc.qrVerifiedBy ||
        doc.manualSignatures.direktur.verifiedBy ||
        doc.qrReviewedBy ||
        doc.assignedReviewer,
    },
  ];

  // Tahap CC / UNCC HANYA berlaku untuk SPO dan Kebijakan
  if (policy.requiresControlCopy) {
    items.push({
      key: 'cc_done',
      label: 'Pemberian Copy (CC / UNCC)',
      completed: ccDone,
      statusLabel: ccDone ? `${copyLabel} Terpasang` : 'Belum Proses CC / UNCC',
      date: doc.ccAppliedAt || doc.distributedAt || '-',
      pic: doc.ccAppliedBy || (ccDone ? doc.assignedReviewer : '-'),
    });
  }

  // Tahap Sosialisasi (UMAN) HANYA berlaku untuk SPO
  if (policy.requiresSocialization) {
    items.push({
      key: 'uman_recorded',
      label: 'Sosialisasi (UMAN)',
      completed: umanDone,
      statusLabel: umanDone
        ? activeLinkedUmand?.inputMode === 'upload'
          ? 'Tercatat (Upload UMAN)'
          : 'Tercatat di Portal UMAN'
        : 'Belum Input/Upload UMAN',
      date: activeLinkedUmand?.eventDate || doc.socializedAt || '-',
      pic: activeLinkedUmand?.submittedBy || doc.socializedBy || '-',
    });
  }

  items.push({
    key: 'released',
    label: 'Dokumen Rilis',
    completed: releasedDone,
    statusLabel: releasedDone ? 'Rilis & Berlaku Aktif' : 'Belum Dirilis',
    date: doc.releasedAt || (releasedDone ? doc.distributedAt || doc.effectiveDate : '-'),
    pic: doc.releasedBy || (releasedDone ? doc.assignedReviewer : '-'),
  });

  return items;
}

/**
 * Hard release gate adapted strictly per document category:
 * - SPO: Required TTD + CC/UNCC + Sosialisasi UMAN -> Rilis
 * - Kebijakan: Required TTD + CC/UNCC -> Rilis (NO Sosialisasi UMAN)
 * - Pedoman, Panduan, Program Kerja, Laporan Evaluasi, SK: Required TTD -> Rilis (NO CC/UNCC, NO Sosialisasi UMAN)
 */
export function canFinalizeDocumentRelease(
  doc: HospitalDocument,
  linkedUmand?: UmandRecord
): { ok: boolean; missing: string[] } {
  const missing: string[] = [];
  const policy = getDocumentWorkflowPolicy(doc.category);
  const hasWordFinal = Boolean((doc.finalWordFileName || doc.wordFileName)?.trim());

  if (!hasWordFinal) {
    missing.push('Berkas Word final (.doc/.docx) belum tersedia.');
  }
  if (policy.requiresSignedScan) {
    if (!doc.signedPdfFileName?.trim()) {
      missing.push('Scan PDF bertanda tangan manual belum diunggah.');
    }
    if (!areAllManualSignaturesVerified(doc.manualSignatures, doc.category)) {
      missing.push(
        policy.requiredSigners.length === 1
          ? 'Tanda tangan manual DIREKTUR RS belum diverifikasi.'
          : policy.requiredSigners.length === 2
          ? 'Kedua tanda tangan manual (Ketua Program / PIC & DIREKTUR RS) belum seluruhnya terverifikasi.'
          : 'Ketiga tanda tangan manual (KANIT, KADEPT/KADIV, DIREKTUR) belum seluruhnya terverifikasi.'
      );
    }
  }
  if (policy.requiresControlCopy) {
    if (!doc.ccCompleted || !doc.postCcPdfFileName || !doc.postCcWordFileName) {
      missing.push('Proses pemberian stempel CC / UNCC resmi oleh Admin QR belum disimpan final.');
    }
  }
  if (policy.requiresSocialization) {
    const activeUmand = linkedUmand && !linkedUmand.cancelledAt ? linkedUmand : undefined;
    if (!activeUmand && !doc.linkedUmandId) {
      missing.push('Input UMAN / Upload UMAN belum tercatat dan terhubung ke Portal UMAN.');
    }
  }

  return { ok: missing.length === 0, missing };
}

export function applyEvaluationDecision(
  doc: HospitalDocument,
  decision: 'revision' | 'obsolete',
  actor: UserAccount,
  reason: string,
  nowIso: string = new Date().toISOString()
): HospitalDocument {
  if (decision === 'obsolete') {
    return {
      ...doc,
      stage: 'archived',
      workflowSubStatus: 'obsolete',
      obsoleteReason:
        reason.trim() || 'Digantikan atau tidak lagi sesuai standar operasional rumah sakit.',
      history: [
        ...doc.history,
        {
          stage: 'archived',
          actorName: actor.name,
          actorRole: actor.title,
          timestamp: nowIso,
          note: `Dokumen ditetapkan Obsolete / Arsip Usang. Alasan: ${reason.trim() || 'Evaluasi berkala.'}`,
        },
      ],
    };
  }

  const nextVersion = incrementVersion(doc.version);
  const newEffective = toWibDateKeyFromValue(nowIso) || getWibDateKey(new Date());
  const [effY, effM, effD] = newEffective.split('-').map(Number);
  const expiryDateObj = new Date(Date.UTC(effY + 3, (effM || 1) - 1, effD || 1));
  const newExpiry = actor.role === 'admin_qr' ? expiryDateObj.toISOString().slice(0, 10) : '';

  return {
    ...doc,
    version: nextVersion,
    stage: 'draft',
    workflowSubStatus: 'draft_unit',
    effectiveDate: newEffective,
    expiryDate: newExpiry,
    lastReviewedAt: newEffective,
    approverWorkflowApproved: false,
    approverWorkflowBy: undefined,
    approverWorkflowAt: undefined,
    signedPdfFileName: undefined,
    signedPdfBase64: undefined,
    finalWordFileName: undefined,
    finalWordBase64: undefined,
    manualSignatures: createDefaultManualSignatures(
      doc.unit,
      doc.manualSignatures?.kanit.signerName,
      doc.manualSignatures?.kadeptKadiv.signerName,
      doc.manualSignatures?.direktur.signerName,
      'belum_diproses'
    ),
    distributed: false,
    socialized: false,
    history: [
      ...doc.history,
      {
        stage: 'draft',
        actorName: actor.name,
        actorRole: actor.title,
        timestamp: nowIso,
        note: `Evaluasi Berkala: Revisi / Renewal naik ke ${nextVersion} (Draft Unit untuk diajukan ulang). Catatan: ${reason.trim() || 'Pembaruan berkala sesuai regulasi.'}`,
      },
    ],
  };
}

interface IncidentPlaybook {
  keywords: string[];
  summary: string;
  quickActions: string[];
}

const INCIDENT_PLAYBOOKS: IncidentPlaybook[] = [
  {
    keywords: ['jatuh', 'pasien jatuh', 'terpeleset', 'morse', 'fall', 'terjatuh'],
    summary:
      'Insiden Keselamatan Pasien (Risiko Jatuh) — Prioritaskan asesmen klinis segera, stabilisasi cedera, dan pelaporan IKP maksimal 2x24 jam ke Tim QR.',
    quickActions: [
      'Segera datangi pasien, jangan langsung memindahkan sebelum memastikan tidak ada cedera servikal/fraktur.',
      'Lakukan pemeriksaan tanda vital, GCS, dan evaluasi luka/nyeri bersama dokter jaga ruangan.',
      'Amankan lingkungan sekitar (pasang pagar tempat tidur, gelang kuning risiko jatuh, edukasi keluarga).',
      'Dokumentasikan kronologi pada rekam medis dan kirim laporan Insiden Keselamatan Pasien (IKP) ke Departemen QR <= 2x24 jam.',
    ],
  },
  {
    keywords: ['listrik', 'padam', 'mati lampu', 'genset', 'ups', 'blackout', 'daya'],
    summary:
      'Kedaruratan Utilitas (Listrik Padam) — Pastikan alat penunjang hidup (ventilator/ICU) beralih ke UPS/Genset dalam <= 10 detik dan koordinasi dengan FMS/GA.',
    quickActions: [
      'Periksa segera status baterai UPS pada ventilator, syringe pump, dan monitor pasien kritis (ICU/IGD/OK).',
      'Siapkan bag-valve-mask (Ambu Bag) dan oksigen cadangan di samping tempat tidur pasien ventilator.',
      'Hubungi posko FMS/GA untuk konfirmasi aktivasi Automatic Transfer Switch (ATS) Genset (target nyala <= 10 detik).',
      'Catat dampak utilitas dan laporkan pemulihan sistem melalui formulir insiden fasilitas FMS/GA.',
    ],
  },
  {
    keywords: ['jarum', 'tertusuk', 'needle', 'benda tajam', 'darah', 'pajanan', 'ppi'],
    summary:
      'Pajanan Okupasional (Tertusuk Jarum / Benda Tajam) — Lakukan pertolongan pertama tanpa memencet luka dan segera evaluasi Profilaksis Pasca Pajanan (PPP) di IGD dalam < 4 jam.',
    quickActions: [
      'Segera cuci area tusukan dengan air mengalir dan sabun antiseptik selama minimal 5 menit (JANGAN dipencet atau diisap).',
      'Identifikasi status sumber pajanan (pasien sumber) dan laporkan segera kepada Kepala Unit serta Tim PPI/K3RS.',
      'Rujuk petugas terpajan ke IGD untuk pemeriksaan laboratorium awal (HIV, HBsAg, Anti-HCV) dan evaluasi PPP < 4 jam.',
      'Lengkapi Formulir Laporan Pajanan Benda Tajam dan kirim ke Komite PPI & Departemen QR.',
    ],
  },
  {
    keywords: ['kebakaran', 'api', 'asap', 'code red', 'apar', 'evakuasi', 'hydrant'],
    summary:
      'Kedaruratan Bencana Internal (Code Red / Kebakaran) — Aktifkan protokol RACE (Rescue, Alarm, Confine, Extinguish) dan siapkan evakuasi horizontal pasien.',
    quickActions: [
      'Aktifkan Code Red melalui operator darurat/call point dan sebutkan lokasi lantai serta ruang sumber api.',
      'Selamatkan pasien terdekat (Rescue), tutup pintu/katup oksigen zona terdampak (Confine) untuk mencegah penjalaran asap.',
      'Padamkan api awal menggunakan APAR dengan teknik PASS (Pull, Aim, Squeeze, Sweep) jika aman dan terlatih.',
      'Koordinasikan evakuasi pasien ke titik kumpul aman dipimpin Koordinator Helm Merah/Kuning sesuai Panduan Penanggulangan Kebakaran.',
    ],
  },
  {
    keywords: ['obat', 'salah obat', 'high alert', 'lasa', 'reaksi obat', 'alergi', 'farmasi', 'dosis'],
    summary:
      'Insiden Keamanan Obat (Medication Error / High Alert) — Hentikan paparan obat segera, evaluasi kondisi klinis pasien, dan laporkan ke Farmasi serta Tim Keselamatan Pasien.',
    quickActions: [
      'Hentikan pemberian atau infus obat yang dicurigai segera dan pertahankan akses vena dengan cairan aman bila diperlukan.',
      'Lapor dokter penanggung jawab (DPJP) / dokter jaga untuk pemantauan tanda vital dan pemberian antidotum bila terindikasi.',
      'Amankan kemasan/label obat sebagai barang bukti investigasi dan lakukan verifikasi ulang 7 Benar bersama Apoteker.',
      'Buat laporan IKP / MESO (Monitoring Efek Samping Obat) ke Farmasi Klinis dan Departemen QR.',
    ],
  },
  {
    keywords: ['henti jantung', 'code blue', 'pingsan', 'tidak sadar', 'resusitasi', 'rjp', 'cpr'],
    summary:
      'Kegawatdaruratan Medis (Code Blue / Henti Jantung) — Aktifkan Tim Code Blue dan mulai Resusitasi Jantung Paru (RJP) berkualitas tinggi segera.',
    quickActions: [
      'Cek respons dan nadi karotis (< 10 detik); aktifkan sistem Code Blue dan minta troli emergensi + AED/defibrilator.',
      'Mulai kompresi dada berkualitas tinggi (100-120x/menit, kedalaman 5-6 cm, minimal interupsi).',
      'Buka jalan napas dan berikan ventilasi sesuai rasio 30:2 hingga Tim Code Blue tiba.',
      'Dokumentasikan waktu aktivasi, intervensi, obat emergensi, dan luaran pada Lembar Resusitasi Rekam Medis.',
    ],
  },
];

export function semanticIncidentSearch(
  query: string,
  documents: HospitalDocument[]
): SmartSearchResponse {
  const normalized = query.toLowerCase().trim();
  const tokens = normalized
    .split(/[\s,.;:/()-]+/)
    .filter((t) => t.length >= 2);

  const matchedPlaybook = INCIDENT_PLAYBOOKS.find((pb) =>
    pb.keywords.some((kw) => normalized.includes(kw) || tokens.some((t) => kw.includes(t) && t.length >= 3))
  );

  const activeDocs = documents.filter((d) => d.stage !== 'archived');

  const scored = activeDocs
    .map((doc) => {
      const spoText = doc.spoData
        ? `${doc.spoData.definition} ${doc.spoData.purpose} ${doc.spoData.policy} ${doc.spoData.procedure} ${doc.spoData.relatedUnits} ${doc.spoData.references}`
        : '';
      const haystack =
        `${doc.docNumber} ${doc.title} ${doc.description} ${doc.category} ${doc.unit} ${doc.tags.join(' ')} ${spoText}`.toLowerCase();
      let score = 0;
      const matchedTerms: string[] = [];

      if (doc.docNumber.toLowerCase().includes(normalized) && normalized.length >= 2) {
        score += 65;
        matchedTerms.push(doc.docNumber);
      }

      if (haystack.includes(normalized) && normalized.length >= 3) {
        score += 45;
        matchedTerms.push(normalized);
      }

      for (const token of tokens) {
        if (doc.docNumber.toLowerCase().includes(token)) {
          score += 24;
          matchedTerms.push(token);
        } else if (doc.tags.some((tag) => tag.toLowerCase().includes(token))) {
          score += 22;
          matchedTerms.push(token);
        } else if (doc.title.toLowerCase().includes(token)) {
          score += 18;
          matchedTerms.push(token);
        } else if (doc.description.toLowerCase().includes(token)) {
          score += 11;
          matchedTerms.push(token);
        } else if (spoText.toLowerCase().includes(token)) {
          score += 9;
          matchedTerms.push(token);
        }
      }

      if (matchedPlaybook) {
        for (const kw of matchedPlaybook.keywords) {
          if (haystack.includes(kw)) {
            score += 16;
          }
        }
      }

      const uniqueTerms = Array.from(new Set(matchedTerms)).slice(0, 3);
      return {
        doc,
        score: Math.min(99, score),
        reason:
          uniqueTerms.length > 0
            ? `Relevan langsung dengan kata kunci "${uniqueTerms.join(', ')}" pada ${doc.category} unit ${doc.unit}.`
            : `Terkait standar keselamatan & prosedur operasional unit ${doc.unit}.`,
      };
    })
    .filter((item) => item.score >= 12)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);

  if (matchedPlaybook) {
    return {
      mode: 'fallback',
      incidentSummary: matchedPlaybook.summary,
      quickActions: matchedPlaybook.quickActions,
      matches: scored.map((s) => ({
        documentId: s.doc.id,
        relevanceScore: s.score,
        reason: s.reason,
      })),
    };
  }

  return {
    mode: 'fallback',
    incidentSummary:
      scored.length > 0
        ? `Ditemukan ${scored.length} dokumen resmi rumah sakit yang relevan dengan skenario "${query}". Ikuti prosedur pada SPO/Kebijakan prioritas di bawah.`
        : `Belum ditemukan dokumen dengan kata kunci persis "${query}". Coba kata kunci insiden seperti "pasien jatuh", "listrik padam", "tertusuk jarum", atau "kebakaran".`,
    quickActions:
      scored.length > 0
        ? [
            'Pastikan keselamatan pasien, petugas, dan pengunjung di area kejadian terlebih dahulu.',
            `Buka dokumen rujukan utama (${scored[0].doc.docNumber}) untuk langkah operasional tervalidasi.`,
            'Koordinasikan eskalasi dengan Kepala Unit (Kanit/Kadept) dan laporkan kejadian ke Departemen QR bila termasuk insiden.',
          ]
        : [
            'Gunakan istilah klinis atau keselamatan umum (contoh: pasien jatuh, kebakaran, listrik padam, tertusuk jarum, salah obat).',
            'Hubungi Tim Quality & Risk (QR) jika membutuhkan rujukan regulasi khusus.',
          ],
    matches: scored.map((s) => ({
      documentId: s.doc.id,
      relevanceScore: s.score,
      reason: s.reason,
    })),
  };
}

export function generateTemplateDocumentHtml(
  category: DocumentCategory,
  docNumber: string,
  title: string,
  unit: HospitalUnit
): string {
  const safeTitle = title.trim() || `[JUDUL ${category.toUpperCase()} UNIT ${unit}]`;
  const today = new Date().toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  });

  const sectionsByCategory: Record<DocumentCategory, string[]> = {
    SPO: ['1. Definisi', '2. Tujuan', '3. Kebijakan', '4. Prosedur', '5. Unit Terkait', '6. Referensi', '7. Dokumen Terkait'],
    Kebijakan: ['1. Latar Belakang', '2. Dasar Hukum & Regulasi', '3. Pernyataan Kebijakan', '4. Ruang Lingkup', '5. Pengawasan & Evaluasi'],
    Pedoman: ['1. Pendahuluan', '2. Standar Ketenagaan & Fasilitas', '3. Tata Laksana Pelayanan', '4. Keselamatan Pasien & Pengendalian Mutu', '5. Penutup'],
    Panduan: ['1. Definisi', '2. Ruang Lingkup', '3. Tata Laksana & Alur Praktis', '4. Dokumentasi & Pelaporan'],
    SK: ['Menimbang', 'Mengingat', 'MEMUTUSKAN / Menetapkan', 'Lampiran & Tanggal Berlaku'],
    'Program Kerja': ['1. Pendahuluan & Latar Belakang', '2. Tujuan Umum & Khusus', '3. Kegiatan Pokok & Rincian Kegiatan', '4. Jadwal & Sasaran', '5. Evaluasi & Pelaporan'],
    'Laporan Evaluasi': ['1. Ringkasan Eksekutif', '2. Capaian Indikator & Realisasi', '3. Analisis Kendala', '4. Rencana Tindak Lanjut (RTL)'],
  };

  const sectionHtml = sectionsByCategory[category]
    .map(
      (sec) =>
        `<h3>${sec}</h3><p style="color:#475569;text-align:justify;">[Lengkapi uraian ${sec} sesuai standar Departemen Quality &amp; Risk Mayapada Hospital Kuningan (MHKN)...]</p>`
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="id">
<head><meta charset="utf-8"><title>Template ${category} - ${docNumber}</title></head>
<body style="font-family: 'Times New Roman', serif; font-size: 12pt; color: #0f172a; line-height: 1.15;">
  <table border="1" cellspacing="0" cellpadding="8" width="100%" style="border-collapse: collapse; border-color: #334155;">
    <tr>
      <td width="28%" align="center"><strong style="color:#0065A4;">MAYAPADA HOSPITAL KUNINGAN</strong><br/><span style="color:#00A63E;font-size:10pt;">Experience Better Care</span><br/>Departemen Quality &amp; Risk</td>
      <td width="44%" align="center"><strong>${category.toUpperCase()}</strong><br/>${safeTitle}</td>
      <td width="28%"><strong>No. Dokumen:</strong><br/>${docNumber}<br/><strong>Unit:</strong> ${unit}<br/><strong>Tgl:</strong> ${today}</td>
    </tr>
  </table>
  <br/>
  ${sectionHtml}
  <br/>
  <table border="1" cellspacing="0" cellpadding="10" width="100%" style="border-collapse: collapse; border-color: #334155;">
    <tr>
      <td width="33%" align="center">Disiapkan Oleh,<br/><br/><br/>(Kepala Unit / KANIT ${unit})</td>
      <td width="33%" align="center">Disetujui Oleh,<br/><br/><br/>(KADEPT / KADIV)</td>
      <td width="34%" align="center">Ditetapkan Oleh,<br/><br/><br/>(Direktur Mayapada Hospital Kuningan)</td>
    </tr>
  </table>
</body>
</html>`;
}

export interface MonthlyUsagePoint {
  monthKey: string;
  monthLabel: string;
  views: number;
  downloads: number;
  updates: number;
  total: number;
}

export interface DepartmentActivityPoint {
  unit: HospitalUnit;
  shortUnit: string;
  views: number;
  downloads: number;
  approvals: number;
  edits: number;
  totalActivity: number;
  activeDocs: number;
}

const MONTH_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const SHORT_UNIT_MAP: Record<HospitalUnit, string> = {
  IGD: 'IGD',
  ICU: 'ICU',
  Farmasi: 'Farmasi',
  Keperawatan: 'Keperawatan',
  'FMS/GA': 'FMS/GA',
  'Rekam Medis': 'Rek. Medis',
  Laboratorium: 'Lab',
  QR: 'QR',
};

export function buildMonthlyUsageTrends(
  documents: HospitalDocument[],
  auditLogs: DocumentAuditEntry[],
  unitFilter: HospitalUnit | 'ALL' = 'ALL',
  referenceDate: Date = new Date()
): MonthlyUsagePoint[] {
  const filteredDocs =
    unitFilter === 'ALL' ? documents : documents.filter((d) => d.unit === unitFilter);
  const filteredLogs =
    unitFilter === 'ALL' ? auditLogs : auditLogs.filter((l) => l.docUnit === unitFilter);

  const unitScale =
    unitFilter === 'ALL' ? 1 : Math.max(0.14, filteredDocs.length / Math.max(1, documents.length));
  const points: MonthlyUsagePoint[] = [];

  const refWib = getWibParts(referenceDate);
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(refWib.year, refWib.month - 1 - i, 1));
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const monthKey = `${yyyy}-${mm}`;
    const monthLabel = `${MONTH_SHORT_ID[d.getUTCMonth()]} ${String(yyyy).slice(-2)}`;

    const wave = Math.sin((11 - i) * 0.55) * 14 + (11 - i) * 2.4;
    const baseViews = Math.round((72 + wave) * unitScale);
    const baseDownloads = Math.round((24 + wave * 0.45) * unitScale);
    const baseUpdates = Math.max(1, Math.round((8 + (i % 3) * 2) * unitScale));

    let liveViews = 0;
    let liveDownloads = 0;
    let liveUpdates = 0;

    for (const log of filteredLogs) {
      const logWibDate = toWibDateKeyFromValue(log.timestamp);
      if (!logWibDate.startsWith(monthKey)) continue;
      if (log.action === 'view' || log.action === 'preview') liveViews++;
      else if (log.action === 'download') liveDownloads++;
      else liveUpdates++;
    }

    const views = baseViews + liveViews;
    const downloads = baseDownloads + liveDownloads;
    const updates = baseUpdates + liveUpdates;

    points.push({
      monthKey,
      monthLabel,
      views,
      downloads,
      updates,
      total: views + downloads + updates,
    });
  }

  return points;
}

export function buildDepartmentActivity12m(
  documents: HospitalDocument[],
  auditLogs: DocumentAuditEntry[]
): DepartmentActivityPoint[] {
  return HOSPITAL_UNITS.map((unit) => {
    const unitDocs = documents.filter((d) => d.unit === unit);
    const activeDocs = unitDocs.filter((d) => d.stage !== 'archived').length;
    const visitorSum = unitDocs.reduce((acc, d) => acc + d.visitorsCount, 0);
    const docDownloadSum = unitDocs.reduce(
      (acc, d) => acc + d.accessLogs.filter((l) => l.action === 'download').length,
      0
    );

    const unitLogs = auditLogs.filter((l) => l.docUnit === unit);
    const logViews = unitLogs.filter((l) => l.action === 'view' || l.action === 'preview').length;
    const logDownloads = unitLogs.filter((l) => l.action === 'download').length;
    const logApprovals = unitLogs.filter(
      (l) => l.action === 'approval' || l.action === 'review' || l.action === 'release'
    ).length;
    const logEdits = unitLogs.filter(
      (l) => l.action === 'create' || l.action === 'edit' || l.action === 'status_change'
    ).length;

    const views = visitorSum + logViews;
    const downloads = Math.max(docDownloadSum, Math.round(visitorSum * 0.28)) + logDownloads;
    const approvals =
      unitDocs.filter((d) => areAllManualSignaturesVerified(d.manualSignatures, d.category)).length * 2 +
      logApprovals;
    const edits = unitDocs.length * 2 + logEdits;

    return {
      unit,
      shortUnit: SHORT_UNIT_MAP[unit],
      views,
      downloads,
      approvals,
      edits,
      totalActivity: views + downloads + approvals + edits,
      activeDocs,
    };
  });
}

export function filterAuditLogs(
  logs: DocumentAuditEntry[],
  filters: {
    action?: AuditActionType | 'ALL';
    unit?: HospitalUnit | 'ALL';
    query?: string;
    dateFrom?: string;
    dateTo?: string;
  }
): DocumentAuditEntry[] {
  const q = (filters.query ?? '').trim().toLowerCase();
  const dateFrom = (filters.dateFrom ?? '').trim();
  const dateTo = (filters.dateTo ?? '').trim();
  return logs.filter((entry) => {
    if (filters.action && filters.action !== 'ALL' && entry.action !== filters.action) {
      return false;
    }
    if (filters.unit && filters.unit !== 'ALL' && entry.docUnit !== filters.unit) {
      return false;
    }
    if (dateFrom || dateTo) {
      const entryDate = toWibDateKeyFromValue(entry.timestamp);
      if (dateFrom && entryDate < dateFrom) return false;
      if (dateTo && entryDate > dateTo) return false;
    }
    if (q) {
      const hay =
        `${entry.docNumber} ${entry.docTitle} ${entry.docUnit} ${entry.actorName} ${entry.actorRole} ${entry.details} ${entry.actionLabel}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function addDaysIso(baseIso: string, days: number): string {
  const cleanDate = toWibDateKeyFromValue(baseIso) || getWibDateKey(new Date());
  const [year, month, day] = cleanDate.split('-').map(Number);
  if (!year || !month || !day) {
    const fallback = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    return getWibDateKey(fallback);
  }
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return shifted.toISOString().slice(0, 10);
}

function isWorkflowEventRelevantToRole(
  evt: WorkflowEventNotification,
  user: UserAccount
): boolean {
  if (!isUnitInRoleScope(user, evt.unit)) return false;
  if (user.role === 'admin_qr') {
    return (
      evt.eventType === 'entered_qr_review' ||
      evt.eventType === 'qr_reviewed' ||
      evt.eventType === 'signed_uploaded' ||
      evt.eventType === 'cc_completed' ||
      evt.eventType === 'uman_recorded' ||
      evt.eventType === 'document_released'
    );
  }
  if (user.role === 'approver') {
    return (
      evt.eventType === 'submitted_to_approver' ||
      evt.eventType === 'approver_decided' ||
      evt.eventType === 'qr_reviewed' ||
      evt.eventType === 'ready_to_print' ||
      evt.eventType === 'document_released'
    );
  }
  return (
    evt.eventType === 'approver_decided' ||
    evt.eventType === 'qr_reviewed' ||
    evt.eventType === 'ready_to_print' ||
    evt.eventType === 'document_released'
  );
}

/**
 * Generates actionable notifications for all 6 regulation workflow stages + expiry/annual review.
 * When `user` is provided, strictly scopes every notification to the user's role & unit authority.
 */
export function buildPortalNotifications(
  documents: HospitalDocument[],
  referenceDate: Date = new Date(),
  workflowEvents: WorkflowEventNotification[] = [],
  user?: UserAccount | null
): PortalNotification[] {
  if (user && !user.active) return [];

  const alerts: PortalNotification[] = [];
  const visibleDocIds = new Set(documents.map((d) => d.id));

  for (const evt of workflowEvents) {
    if (!visibleDocIds.has(evt.docId)) continue;
    if (user && !isWorkflowEventRelevantToRole(evt, user)) continue;
    alerts.push({
      id: evt.id,
      docId: evt.docId,
      docNumber: evt.docNumber,
      docTitle: evt.docTitle,
      unit: evt.unit,
      category: 'workflow',
      severity: evt.severity,
      badgeLabel: evt.badgeLabel,
      title: evt.title,
      description: `${evt.description} (Oleh: ${evt.actorName})`,
      deadlineDate: evt.createdAt,
      daysRemaining: 0,
      targetAction: evt.targetAction,
      eventType: evt.eventType,
      createdAt: evt.createdAt,
      isEventLog: true,
    });
  }

  for (const doc of documents) {
    if (doc.stage === 'archived') continue;
    if (user && !isUnitInRoleScope(user, doc.unit)) continue;

    // Stage 1 returned for revision
    if (
      doc.stage === 'draft' &&
      (doc.workflowSubStatus === 'perlu_revisi' || doc.workflowSubStatus === 'revisi_qr')
    ) {
      const lastTs = doc.reviewFeedback?.date ?? doc.createdAt;
      const deadlineDate = addDaysIso(lastTs, 5);
      const daysRemaining = diffInDays(deadlineDate, referenceDate);
      const badgeLabel =
        user?.role === 'user_unit'
          ? doc.workflowSubStatus === 'revisi_qr'
            ? 'Perlu revisi (QR)'
            : 'Perlu revisi'
          : user?.role === 'admin_qr'
          ? doc.workflowSubStatus === 'revisi_qr'
            ? 'Dikembalikan QR'
            : 'Dikembalikan Approver'
          : doc.workflowSubStatus === 'revisi_qr'
          ? 'Revisi QR'
          : 'Perlu Revisi Approver';
      alerts.push({
        id: `notif-revision-${doc.id}`,
        docId: doc.id,
        docNumber: doc.docNumber,
        docTitle: doc.title,
        unit: doc.unit,
        category: 'approval',
        severity: 'warning',
        badgeLabel,
        title:
          user?.role === 'user_unit'
            ? `Perlu revisi: ${doc.title}`
            : `Perbaikan Diperlukan: ${doc.title}`,
        description:
          doc.reviewFeedback?.note ||
          `Dikembalikan ke KANIT Unit ${doc.unit} untuk perbaikan sebelum diajukan kembali.`,
        deadlineDate,
        daysRemaining,
        targetAction: 'approval_queue',
      });
      continue;
    }

    // Stage 2: Waiting Approver (KADEPT / KADIV) — only relevant to Approver (or unscoped caller)
    if (doc.stage === 'approver_review') {
      if (user && user.role !== 'approver') continue;
      const lastTs = doc.history[doc.history.length - 1]?.timestamp ?? doc.createdAt;
      const deadlineDate = addDaysIso(lastTs, 5);
      const daysRemaining = diffInDays(deadlineDate, referenceDate);
      const roleTitle = user?.positionLevel === 'kadiv' ? 'Kadiv' : 'Kadept';
      alerts.push({
        id: `notif-approver-${doc.id}`,
        docId: doc.id,
        docNumber: doc.docNumber,
        docTitle: doc.title,
        unit: doc.unit,
        category: 'approval',
        severity: daysRemaining <= 1 ? 'critical' : 'warning',
        badgeLabel:
          daysRemaining < 0
            ? `Terlambat Approval (${Math.abs(daysRemaining)} hari)`
            : user?.role === 'approver'
            ? `Perlu persetujuan Anda · H-${Math.max(0, daysRemaining)}`
            : `Menunggu Persetujuan · H-${Math.max(0, daysRemaining)}`,
        title:
          user?.role === 'approver'
            ? `Perlu persetujuan Anda (${roleTitle}): ${doc.title}`
            : `Menunggu Persetujuan KADEPT/KADIV: ${doc.title}`,
        description: `Dokumen ${doc.category} Unit ${doc.unit} menunggu persetujuan alur kerja dari ${doc.assignedApproverUnit}.`,
        deadlineDate,
        daysRemaining,
        targetAction: 'approval_queue',
      });
      continue;
    }

    // Stage 3: QR Review — only relevant to Admin QR (or unscoped caller)
    if (doc.stage === 'qr_review') {
      if (user && user.role !== 'admin_qr') continue;
      const lastTs = doc.history[doc.history.length - 1]?.timestamp ?? doc.createdAt;
      const deadlineDate = addDaysIso(lastTs, 5);
      const daysRemaining = diffInDays(deadlineDate, referenceDate);
      alerts.push({
        id: `notif-qr-review-${doc.id}`,
        docId: doc.id,
        docNumber: doc.docNumber,
        docTitle: doc.title,
        unit: doc.unit,
        category: 'approval',
        severity: daysRemaining <= 1 ? 'critical' : 'warning',
        badgeLabel:
          daysRemaining < 0
            ? `SLA Review QR Terlewati (${Math.abs(daysRemaining)} hari)`
            : `Review QR · H-${Math.max(0, daysRemaining)}`,
        title: `Perlu review QR: ${doc.title}`,
        description: `Dokumen ${doc.category} Unit ${doc.unit} menunggu pemeriksaan dan penomoran Departemen QR.`,
        deadlineDate,
        daysRemaining,
        targetAction: 'approval_queue',
      });
      continue;
    }

    // Stage 4: Disetujui QR – Siap Dicetak (follow-up by unit owner KANIT / Approver in scope, NOT Admin QR)
    if (doc.stage === 'ready_to_print') {
      if (user && user.role === 'admin_qr') continue;
      const lastTs = doc.qrReviewedAt ?? doc.history[doc.history.length - 1]?.timestamp ?? doc.createdAt;
      const deadlineDate = addDaysIso(lastTs, 7);
      const daysRemaining = diffInDays(deadlineDate, referenceDate);
      alerts.push({
        id: `notif-ready-print-${doc.id}`,
        docId: doc.id,
        docNumber: doc.docNumber,
        docTitle: doc.title,
        unit: doc.unit,
        category: 'approval',
        severity: 'info',
        badgeLabel: 'Disetujui QR – Siap Dicetak',
        title: `Perlu tindak lanjut (Cetak & TTD): ${doc.title}`,
        description: `Review QR selesai! Unduh Word & PDF, cetak untuk TTD manual, lalu unggah hasil scan PDF bertanda tangan.`,
        deadlineDate,
        daysRemaining,
        targetAction: 'approval_queue',
      });
      continue;
    }

    // Stage 5: Menunggu Verifikasi Dokumen Bertanda Tangan — only Admin QR (or unscoped caller)
    if (doc.stage === 'pending_verification') {
      if (user && user.role !== 'admin_qr') continue;
      const lastTs =
        doc.signedPackageUploadedAt ?? doc.history[doc.history.length - 1]?.timestamp ?? doc.createdAt;
      const deadlineDate = addDaysIso(lastTs, 3);
      const daysRemaining = diffInDays(deadlineDate, referenceDate);
      alerts.push({
        id: `notif-verify-${doc.id}`,
        docId: doc.id,
        docNumber: doc.docNumber,
        docTitle: doc.title,
        unit: doc.unit,
        category: 'approval',
        severity: daysRemaining <= 1 ? 'critical' : 'warning',
        badgeLabel: 'Verifikasi TTD & Rilis',
        title: `Menunggu Verifikasi TTD & Rilis: ${doc.title}`,
        description: `Scan PDF bertanda tangan manual & Word final telah diunggah Unit ${doc.unit}. Verifikasi untuk rilis resmi.`,
        deadlineDate,
        daysRemaining,
        targetAction: 'approval_queue',
      });
      continue;
    }

    // Stage 6: Document Expiration & Periodic Annual Review Alerts
    if (doc.stage === 'evaluation') {
      const health = analyzeDocumentHealth(doc, referenceDate);
      if (health.expiryWindow !== null) {
        const isCritical = health.expiryWindow === 'Expired' || health.expiryWindow === 'H-1 Bulan';
        alerts.push({
          id: `notif-expiry-${doc.id}`,
          docId: doc.id,
          docNumber: doc.docNumber,
          docTitle: doc.title,
          unit: doc.unit,
          category: 'expiry',
          severity: isCritical ? 'critical' : 'warning',
          badgeLabel:
            health.expiryWindow === 'Expired'
              ? `Expired (${Math.abs(health.daysUntilExpiry)} hari lalu)`
              : `Mendekati Expired · ${health.expiryWindow}`,
          title: doc.title,
          description:
            health.expiryWindow === 'Expired'
              ? `Masa berlaku berakhir pada ${formatWibDateOnly(doc.expiryDate)}. Segera lakukan Revisi / Renewal atau arsipkan sebagai Obsolete.`
              : `Masa berlaku berakhir dalam ${health.daysUntilExpiry} hari (${formatWibDateOnly(doc.expiryDate)}). Jadwalkan evaluasi bersama Unit ${doc.unit}.`,
          deadlineDate: doc.expiryDate,
          daysRemaining: health.daysUntilExpiry,
          targetAction: 'document_detail',
        });
      } else if (health.annualReviewDue) {
        alerts.push({
          id: `notif-annual-${doc.id}`,
          docId: doc.id,
          docNumber: doc.docNumber,
          docTitle: doc.title,
          unit: doc.unit,
          category: 'expiry',
          severity: 'warning',
          badgeLabel: 'Wajib Review Tahunan',
          title: doc.title,
          description: `Terakhir ditinjau ${formatWibDateOnly(doc.lastReviewedAt)} (${health.daysSinceLastReview} hari lalu). Wajib evaluasi berkala minimal 1 tahun sekali.`,
          deadlineDate: doc.expiryDate,
          daysRemaining: Math.min(health.daysUntilExpiry, 14),
          targetAction: 'document_detail',
        });
      }
    }
  }

  const severityRank: Record<PortalNotification['severity'], number> = {
    critical: 0,
    warning: 1,
    info: 2,
  };

  return alerts.sort((a, b) => {
    if (a.isEventLog && !b.isEventLog) return -1;
    if (!a.isEventLog && b.isEventLog) return 1;
    if (a.isEventLog && b.isEventLog) {
      return compareTimestampsDesc(a.createdAt, b.createdAt);
    }
    const rankDiff = severityRank[a.severity] - severityRank[b.severity];
    if (rankDiff !== 0) return rankDiff;
    return a.daysRemaining - b.daysRemaining;
  });
}

export interface GlobalProjectSearchHit {
  id: string;
  subType: 'akreditasi' | 'umand' | 'training';
  subTypeLabel: string;
  title: string;
  subtitle: string;
  meta: string;
}

export interface GlobalSearchResults {
  documents: HospitalDocument[];
  projects: GlobalProjectSearchHit[];
  users: UserAccount[];
}

export function searchGlobalEntities(params: {
  query: string;
  documents: HospitalDocument[];
  accreditation: AccreditationItem[];
  umands: UmandRecord[];
  trainings: QrTraining[];
  users: UserAccount[];
}): GlobalSearchResults {
  const q = params.query.trim().toLowerCase();

  const documents = (
    q
      ? params.documents.filter((doc) => {
          const hay =
            `${doc.title} ${doc.docNumber} ${doc.category} ${doc.unit} ${doc.description} ${doc.tags.join(' ')} ${doc.version}`.toLowerCase();
          return hay.includes(q);
        })
      : params.documents
  ).slice(0, q ? 8 : 4);

  const projectHits: GlobalProjectSearchHit[] = [];

  for (const acc of params.accreditation) {
    const hay =
      `${acc.standardCode} ${acc.pokja} ${acc.requirementTitle} ${acc.ownerUnit} ${acc.requiredCategory} ${acc.notes ?? ''}`.toLowerCase();
    if (!q || hay.includes(q)) {
      projectHits.push({
        id: acc.id,
        subType: 'akreditasi',
        subTypeLabel: 'Akreditasi',
        title: `${acc.standardCode} — ${acc.requirementTitle}`,
        subtitle: `${acc.pokja} · Unit ${acc.ownerUnit}`,
        meta: acc.linkedDocId ? 'Terpenuhi' : 'Belum Tertaut',
      });
    }
  }

  for (const umand of params.umands) {
    const hay =
      `${umand.eventTitle} ${umand.unit} ${umand.location} ${umand.notulenSummary} ${umand.submittedBy}`.toLowerCase();
    if (!q || hay.includes(q)) {
      projectHits.push({
        id: umand.id,
        subType: 'umand',
        subTypeLabel: 'Portal UMAN',
        title: umand.eventTitle,
        subtitle: `Unit ${umand.unit} · ${umand.location}`,
        meta: `${umand.eventDate} · ${umand.participantCount} peserta`,
      });
    }
  }

  for (const trn of params.trainings) {
    const hay =
      `${trn.title} ${trn.trainer} ${trn.targetUnits.join(' ')} ${trn.notes} ${trn.status}`.toLowerCase();
    if (!q || hay.includes(q)) {
      projectHits.push({
        id: trn.id,
        subType: 'training',
        subTypeLabel: 'Training QR',
        title: trn.title,
        subtitle: `${trn.trainer} · ${trn.targetUnits.join(', ')}`,
        meta: `${trn.date} · ${trn.status}`,
      });
    }
  }

  const users = (
    q
      ? params.users.filter((u) => {
          const hay = `${u.name} ${u.email} ${u.title} ${u.unit} ${u.role}`.toLowerCase();
          return hay.includes(q);
        })
      : params.users.filter((u) => u.active)
  ).slice(0, q ? 8 : 3);

  return {
    documents,
    projects: projectHits.slice(0, q ? 8 : 3),
    users,
  };
}

/**
 * Generates the official unique controlled-document deep-link URL embedded inside portal access QR codes.
 */
export function buildControlledDocumentUrl(
  doc: Pick<HospitalDocument, 'id' | 'docNumber' | 'unit' | 'version'>,
  baseOrigin?: string
): string {
  const origin =
    baseOrigin ??
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://dashboardqr-beta.vercel.app');
  const params = new URLSearchParams({
    doc: doc.id,
    ref: doc.docNumber,
    unit: doc.unit,
    v: doc.version,
  });
  return `${origin.replace(/\/$/, '')}/?${params.toString()}`;
}

export function migrateLegacyStage(rawStage: string): LifecycleStage {
  if (
    rawStage === 'draft' ||
    rawStage === 'approver_review' ||
    rawStage === 'qr_review' ||
    rawStage === 'ready_to_print' ||
    rawStage === 'pending_verification' ||
    rawStage === 'evaluation' ||
    rawStage === 'archived'
  ) {
    return rawStage;
  }
  if (rawStage === 'review') return 'qr_review';
  if (rawStage === 'approval') return 'approver_review';
  if (rawStage === 'release') return 'pending_verification';
  return 'evaluation';
}

export interface RoleLeftNotificationItem {
  id: string;
  docId: string;
  docNumber: string;
  docTitle: string;
  docCategory: DocumentCategory;
  docCategoryLabel: string;
  unit: HospitalUnit;
  kind: 'review' | 'expiry';
  severity: 'critical' | 'warning' | 'info';
  soundType: 'biasa' | 'penting';
  isUrgentExpiry: boolean;
  stageLabel: string;
  statusLabel: string;
  remainingLabel: string;
  timestamp: string;
  daysRemaining: number;
  targetSubTab: 'files' | 'revisions' | 'approvals';
}

export interface LoginNotificationSummary {
  totalCount: number;
  reviewCount: number;
  expiredCount: number;
  nearExpiryCount: number;
  annualReviewCount: number;
  expiryTotalCount: number;
  soundType: 'biasa' | 'penting';
  headline: string;
  message: string;
}

function isUnitInRoleScope(user: UserAccount, unit: HospitalUnit): boolean {
  if (user.role === 'admin_qr') return true;
  if (user.role === 'approver') {
    const scope =
      user.managedUnits && user.managedUnits.length > 0 ? user.managedUnits : [user.unit];
    return scope.includes(unit);
  }
  return user.unit === unit;
}

/**
 * Builds role-relevant left-panel notifications strictly for:
 * 1) Documents needing review / approval / revision / follow-up by the signed-in role
 * 2) Documents nearing or past expiry (plus annual review due) in the role's unit scope
 */
export function buildRoleLeftNotifications(
  documents: HospitalDocument[],
  user: UserAccount | null | undefined,
  referenceDate: Date = new Date()
): RoleLeftNotificationItem[] {
  if (!user || !user.active) return [];

  const items: RoleLeftNotificationItem[] = [];

  for (const doc of documents) {
    if (doc.stage === 'archived') continue;
    const inScope = isUnitInRoleScope(user, doc.unit);
    if (!inScope) continue;

    const categoryLabel = getRegulationFolderLabel(doc.category);
    const lastTs = doc.history[doc.history.length - 1]?.timestamp ?? doc.createdAt;

    // 1. Role-relevant review / approval / revision / follow-up items
    if (user.role === 'admin_qr') {
      if (doc.stage === 'qr_review') {
        const deadlineDate = addDaysIso(lastTs, 5);
        const daysRemaining = diffInDays(deadlineDate, referenceDate);
        items.push({
          id: `left-qr-${doc.id}`,
          docId: doc.id,
          docNumber: doc.docNumber,
          docTitle: doc.title,
          docCategory: doc.category,
          docCategoryLabel: categoryLabel,
          unit: doc.unit,
          kind: 'review',
          severity: daysRemaining <= 1 ? 'critical' : 'warning',
          soundType: 'biasa',
          isUrgentExpiry: false,
          stageLabel: 'Tahap 3 · Review QR',
          statusLabel: 'Perlu review QR',
          remainingLabel:
            daysRemaining < 0
              ? `Terlambat ${Math.abs(daysRemaining)} hari`
              : daysRemaining === 0
              ? 'Jatuh tempo hari ini'
              : `Sisa ${daysRemaining} hari`,
          timestamp: lastTs,
          daysRemaining,
          targetSubTab: 'approvals',
        });
      } else if (doc.stage === 'pending_verification') {
        const verifyTs = doc.signedPackageUploadedAt ?? lastTs;
        const deadlineDate = addDaysIso(verifyTs, 3);
        const daysRemaining = diffInDays(deadlineDate, referenceDate);
        items.push({
          id: `left-verify-${doc.id}`,
          docId: doc.id,
          docNumber: doc.docNumber,
          docTitle: doc.title,
          docCategory: doc.category,
          docCategoryLabel: categoryLabel,
          unit: doc.unit,
          kind: 'review',
          severity: daysRemaining <= 1 ? 'critical' : 'warning',
          soundType: 'biasa',
          isUrgentExpiry: false,
          stageLabel: 'Tahap 5 · Verifikasi TTD & Rilis',
          statusLabel: 'Verifikasi TTD & Rilis QR',
          remainingLabel:
            daysRemaining < 0
              ? `Terlambat ${Math.abs(daysRemaining)} hari`
              : daysRemaining === 0
              ? 'Jatuh tempo hari ini'
              : `Sisa ${daysRemaining} hari`,
          timestamp: verifyTs,
          daysRemaining,
          targetSubTab: 'approvals',
        });
      } else if (
        doc.stage === 'draft' &&
        (doc.workflowSubStatus === 'revisi_qr' || doc.workflowSubStatus === 'perlu_revisi')
      ) {
        const revTs = doc.reviewFeedback?.date ?? lastTs;
        const deadlineDate = addDaysIso(revTs, 5);
        const daysRemaining = diffInDays(deadlineDate, referenceDate);
        items.push({
          id: `left-qr-ret-${doc.id}`,
          docId: doc.id,
          docNumber: doc.docNumber,
          docTitle: doc.title,
          docCategory: doc.category,
          docCategoryLabel: categoryLabel,
          unit: doc.unit,
          kind: 'review',
          severity: 'info',
          soundType: 'biasa',
          isUrgentExpiry: false,
          stageLabel: 'Tahap 1 · Dokumen Dikembalikan',
          statusLabel:
            doc.workflowSubStatus === 'revisi_qr'
              ? 'Dikembalikan (Revisi QR)'
              : 'Dikembalikan (Revisi Unit)',
          remainingLabel:
            daysRemaining < 0
              ? `Lewat ${Math.abs(daysRemaining)} hari`
              : `Sisa ${daysRemaining} hari`,
          timestamp: revTs,
          daysRemaining,
          targetSubTab: 'revisions',
        });
      }
    } else if (user.role === 'approver') {
      const approverLevelLabel =
        user.positionLevel === 'kadiv' ? 'Persetujuan Kadiv' : 'Persetujuan Kadept';
      if (doc.stage === 'approver_review') {
        const deadlineDate = addDaysIso(lastTs, 5);
        const daysRemaining = diffInDays(deadlineDate, referenceDate);
        items.push({
          id: `left-approver-${doc.id}`,
          docId: doc.id,
          docNumber: doc.docNumber,
          docTitle: doc.title,
          docCategory: doc.category,
          docCategoryLabel: categoryLabel,
          unit: doc.unit,
          kind: 'review',
          severity: daysRemaining <= 1 ? 'critical' : 'warning',
          soundType: 'biasa',
          isUrgentExpiry: false,
          stageLabel: `Tahap 2 · ${approverLevelLabel}`,
          statusLabel: 'Perlu persetujuan Anda',
          remainingLabel:
            daysRemaining < 0
              ? `Terlambat ${Math.abs(daysRemaining)} hari`
              : daysRemaining === 0
              ? 'Jatuh tempo hari ini'
              : `Sisa ${daysRemaining} hari`,
          timestamp: lastTs,
          daysRemaining,
          targetSubTab: 'approvals',
        });
      } else if (
        doc.stage === 'draft' &&
        (doc.workflowSubStatus === 'perlu_revisi' || doc.workflowSubStatus === 'revisi_qr')
      ) {
        const revTs = doc.reviewFeedback?.date ?? doc.createdAt;
        const deadlineDate = addDaysIso(revTs, 5);
        const daysRemaining = diffInDays(deadlineDate, referenceDate);
        items.push({
          id: `left-rev-${doc.id}`,
          docId: doc.id,
          docNumber: doc.docNumber,
          docTitle: doc.title,
          docCategory: doc.category,
          docCategoryLabel: categoryLabel,
          unit: doc.unit,
          kind: 'review',
          severity: 'warning',
          soundType: 'biasa',
          isUrgentExpiry: false,
          stageLabel: 'Tahap 1 · Perlu Revisi',
          statusLabel: doc.workflowSubStatus === 'revisi_qr' ? 'Perlu revisi (dari QR)' : 'Perlu revisi',
          remainingLabel:
            daysRemaining < 0
              ? `Lewat ${Math.abs(daysRemaining)} hari`
              : `Sisa ${daysRemaining} hari`,
          timestamp: revTs,
          daysRemaining,
          targetSubTab: 'revisions',
        });
      } else if (doc.stage === 'ready_to_print') {
        const readyTs = doc.qrReviewedAt ?? lastTs;
        const deadlineDate = addDaysIso(readyTs, 7);
        const daysRemaining = diffInDays(deadlineDate, referenceDate);
        items.push({
          id: `left-print-${doc.id}`,
          docId: doc.id,
          docNumber: doc.docNumber,
          docTitle: doc.title,
          docCategory: doc.category,
          docCategoryLabel: categoryLabel,
          unit: doc.unit,
          kind: 'review',
          severity: 'info',
          soundType: 'biasa',
          isUrgentExpiry: false,
          stageLabel: 'Tahap 4 · Siap Dicetak & TTD',
          statusLabel: 'Siap Dicetak & TTD Manual',
          remainingLabel:
            daysRemaining < 0
              ? `Lewat ${Math.abs(daysRemaining)} hari`
              : `Sisa ${daysRemaining} hari`,
          timestamp: readyTs,
          daysRemaining,
          targetSubTab: 'approvals',
        });
      }
    } else if (user.role === 'user_unit') {
      if (
        doc.stage === 'draft' &&
        (doc.workflowSubStatus === 'perlu_revisi' || doc.workflowSubStatus === 'revisi_qr')
      ) {
        const revTs = doc.reviewFeedback?.date ?? doc.createdAt;
        const deadlineDate = addDaysIso(revTs, 5);
        const daysRemaining = diffInDays(deadlineDate, referenceDate);
        items.push({
          id: `left-rev-${doc.id}`,
          docId: doc.id,
          docNumber: doc.docNumber,
          docTitle: doc.title,
          docCategory: doc.category,
          docCategoryLabel: categoryLabel,
          unit: doc.unit,
          kind: 'review',
          severity: daysRemaining <= 1 ? 'critical' : 'warning',
          soundType: 'biasa',
          isUrgentExpiry: false,
          stageLabel: 'Tahap 1 · Revisi Dokumen',
          statusLabel: doc.workflowSubStatus === 'revisi_qr' ? 'Perlu revisi (dari QR)' : 'Perlu revisi',
          remainingLabel:
            daysRemaining < 0
              ? `Terlambat ${Math.abs(daysRemaining)} hari`
              : daysRemaining === 0
              ? 'Jatuh tempo hari ini'
              : `Sisa ${daysRemaining} hari`,
          timestamp: revTs,
          daysRemaining,
          targetSubTab: 'revisions',
        });
      } else if (doc.stage === 'ready_to_print') {
        const readyTs = doc.qrReviewedAt ?? lastTs;
        const deadlineDate = addDaysIso(readyTs, 7);
        const daysRemaining = diffInDays(deadlineDate, referenceDate);
        items.push({
          id: `left-print-${doc.id}`,
          docId: doc.id,
          docNumber: doc.docNumber,
          docTitle: doc.title,
          docCategory: doc.category,
          docCategoryLabel: categoryLabel,
          unit: doc.unit,
          kind: 'review',
          severity: 'info',
          soundType: 'biasa',
          isUrgentExpiry: false,
          stageLabel: 'Tahap 4 · Siap Dicetak & TTD',
          statusLabel: 'Perlu tindak lanjut (Cetak & TTD)',
          remainingLabel:
            daysRemaining < 0
              ? `Lewat ${Math.abs(daysRemaining)} hari`
              : `Sisa ${daysRemaining} hari`,
          timestamp: readyTs,
          daysRemaining,
          targetSubTab: 'approvals',
        });
      }
    }

    // 2. Expiry & Annual Review notifications for released documents in scope
    if (doc.stage === 'evaluation') {
      const health = analyzeDocumentHealth(doc, referenceDate);
      if (health.expiryWindow === 'Expired') {
        items.push({
          id: `left-exp-${doc.id}`,
          docId: doc.id,
          docNumber: doc.docNumber,
          docTitle: doc.title,
          docCategory: doc.category,
          docCategoryLabel: categoryLabel,
          unit: doc.unit,
          kind: 'expiry',
          severity: 'critical',
          soundType: 'penting',
          isUrgentExpiry: true,
          stageLabel: 'Masa Berlaku Berakhir',
          statusLabel: 'Kedaluwarsa (Expired)',
          remainingLabel: `Lewat ${Math.abs(health.daysUntilExpiry)} hari (${formatWibDateOnly(doc.expiryDate)})`,
          timestamp: doc.expiryDate || lastTs,
          daysRemaining: health.daysUntilExpiry,
          targetSubTab: 'files',
        });
      } else if (health.expiryWindow !== null) {
        const isH1 = health.expiryWindow === 'H-1 Bulan';
        items.push({
          id: `left-near-${doc.id}`,
          docId: doc.id,
          docNumber: doc.docNumber,
          docTitle: doc.title,
          docCategory: doc.category,
          docCategoryLabel: categoryLabel,
          unit: doc.unit,
          kind: 'expiry',
          severity: isH1 ? 'critical' : 'warning',
          soundType: isH1 ? 'penting' : 'biasa',
          isUrgentExpiry: isH1,
          stageLabel: `Masa Berlaku · ${health.expiryWindow}`,
          statusLabel: `Mendekati Expired · ${health.expiryWindow}`,
          remainingLabel: `Sisa ${health.daysUntilExpiry} hari (${formatWibDateOnly(doc.expiryDate)})`,
          timestamp: doc.expiryDate || lastTs,
          daysRemaining: health.daysUntilExpiry,
          targetSubTab: 'files',
        });
      } else if (health.annualReviewDue) {
        items.push({
          id: `left-annual-${doc.id}`,
          docId: doc.id,
          docNumber: doc.docNumber,
          docTitle: doc.title,
          docCategory: doc.category,
          docCategoryLabel: categoryLabel,
          unit: doc.unit,
          kind: 'expiry',
          severity: 'warning',
          soundType: 'biasa',
          isUrgentExpiry: false,
          stageLabel: 'Evaluasi Berkala 1 Tahun',
          statusLabel: 'Wajib Review Tahunan',
          remainingLabel: `${health.daysSinceLastReview} hari sejak review terakhir`,
          timestamp: doc.lastReviewedAt || lastTs,
          daysRemaining: Math.min(health.daysUntilExpiry, 14),
          targetSubTab: 'files',
        });
      }
    }
  }

  const severityRank: Record<RoleLeftNotificationItem['severity'], number> = {
    critical: 0,
    warning: 1,
    info: 2,
  };

  return items.sort((a, b) => {
    const sevDiff = severityRank[a.severity] - severityRank[b.severity];
    if (sevDiff !== 0) return sevDiff;
    return a.daysRemaining - b.daysRemaining;
  });
}

/**
 * Builds the concise login summary toast text and sound urgency for the signed-in user.
 */
export function buildLoginNotificationSummary(
  items: RoleLeftNotificationItem[],
  user?: UserAccount | null
): LoginNotificationSummary {
  const reviewCount = items.filter((n) => n.kind === 'review').length;
  const expiredCount = items.filter(
    (n) => n.kind === 'expiry' && n.id.startsWith('left-exp-')
  ).length;
  const nearExpiryCount = items.filter(
    (n) => n.kind === 'expiry' && n.id.startsWith('left-near-')
  ).length;
  const annualReviewCount = items.filter(
    (n) => n.kind === 'expiry' && n.id.startsWith('left-annual-')
  ).length;
  const expiryTotalCount = expiredCount + nearExpiryCount + annualReviewCount;
  const hasUrgent = items.some((n) => n.soundType === 'penting');

  const reviewPhrase =
    user?.role === 'approver'
      ? `${reviewCount} dokumen perlu persetujuan Anda`
      : user?.role === 'user_unit'
      ? `${reviewCount} dokumen perlu tindak lanjut/revisi`
      : `${reviewCount} dokumen perlu review`;

  const parts: string[] = [];
  if (reviewCount > 0) parts.push(reviewPhrase);
  if (expiredCount > 0) parts.push(`${expiredCount} expired`);
  if (nearExpiryCount > 0) parts.push(`${nearExpiryCount} mendekati expired`);
  if (annualReviewCount > 0) parts.push(`${annualReviewCount} wajib review tahunan`);

  let message = 'Tidak ada dokumen yang perlu ditindaklanjuti saat ini.';
  if (parts.length === 1) {
    message = `Anda memiliki ${parts[0]}.`;
  } else if (parts.length === 2) {
    message = `Anda memiliki ${parts[0]} dan ${parts[1]}.`;
  } else if (parts.length > 2) {
    message = `Anda memiliki ${parts.slice(0, -1).join(', ')}, dan ${parts[parts.length - 1]}.`;
  }

  return {
    totalCount: items.length,
    reviewCount,
    expiredCount,
    nearExpiryCount,
    annualReviewCount,
    expiryTotalCount,
    soundType: hasUrgent ? 'penting' : 'biasa',
    headline:
      hasUrgent
        ? 'Perhatian Dokumen Prioritas'
        : 'Ringkasan Tindak Lanjut Dokumen',
    message,
  };
}

export const UNKNOWN_VISIT_UNIT_LABEL = 'Tidak tercatat' as const;

export interface DocumentVisitUserBreakdown {
  userName: string;
  visitCount: number;
  lastVisitedAt: string;
}

export interface DocumentVisitUnitBreakdown {
  unit: string;
  visitCount: number;
  lastVisitedAt: string;
  users: DocumentVisitUserBreakdown[];
}

export interface DocumentVisitRow {
  docId: string;
  docTitle: string;
  docNumber: string;
  category: DocumentCategory;
  categoryLabel: string;
  unit: HospitalUnit;
  visitCount: number;
  lastVisitedAt: string;
  accessingUnits: DocumentVisitUnitBreakdown[];
  primaryAccessingUnit: string;
  lastAccessedBy: string;
  distinctUserCount: number;
  legacyUnattributedCount: number;
}

interface RawVisitEvent {
  unit: string;
  userName: string;
  timestamp: string;
}

function normalizeVisitUnit(raw?: string | null): string {
  const trimmed = (raw ?? '').trim();
  return trimmed ? trimmed : UNKNOWN_VISIT_UNIT_LABEL;
}

function normalizeVisitUserName(raw?: string | null): string {
  const trimmed = (raw ?? '').trim();
  return trimmed ? trimmed : UNKNOWN_VISIT_UNIT_LABEL;
}

/**
 * Aggregates visited/opened documents from real document access logs & audit logs
 * into a clean list sorted by most recent visit descending, including per-unit
 * accessing breakdown, user names, optional search, accessing-unit filter, & WIB date filtering.
 * Legacy visit counts without recorded unit metadata are preserved as "Tidak tercatat".
 */
export function buildDocumentVisitList(
  documents: HospitalDocument[],
  auditLogs: DocumentAuditEntry[],
  filters?: {
    query?: string;
    dateFrom?: string;
    dateTo?: string;
    unit?: string;
  }
): DocumentVisitRow[] {
  const q = (filters?.query ?? '').trim().toLowerCase();
  const dateFrom = (filters?.dateFrom ?? '').trim();
  const dateTo = (filters?.dateTo ?? '').trim();
  const unitFilter = (filters?.unit ?? 'ALL').trim();
  const isUnitFilterActive = unitFilter !== '' && unitFilter !== 'ALL';
  const isDateFilterActive = Boolean(dateFrom || dateTo);

  const docById = new Map<string, HospitalDocument>();
  for (const d of documents) {
    docById.set(d.id, d);
  }

  // Track deduplicated visit events & baseline counts per document
  const visitMap = new Map<
    string,
    {
      docId: string;
      docTitle: string;
      docNumber: string;
      category: DocumentCategory;
      unit: HospitalUnit;
      eventMap: Map<string, RawVisitEvent>;
      fallbackTimestamp: string;
      baselineCount: number;
    }
  >();

  const addVisitEvent = (
    eventMap: Map<string, RawVisitEvent>,
    ev: RawVisitEvent,
    fallbackId: string
  ) => {
    const key = ev.timestamp
      ? `${ev.timestamp}|${ev.userName.toLowerCase()}`
      : `noid|${fallbackId}`;
    const existing = eventMap.get(key);
    if (!existing) {
      eventMap.set(key, ev);
      return;
    }
    // Prefer recorded unit/user over 'Tidak tercatat' when merging accessLogs + auditLogs
    if (
      existing.unit === UNKNOWN_VISIT_UNIT_LABEL &&
      ev.unit !== UNKNOWN_VISIT_UNIT_LABEL
    ) {
      existing.unit = ev.unit;
    }
    if (
      existing.userName === UNKNOWN_VISIT_UNIT_LABEL &&
      ev.userName !== UNKNOWN_VISIT_UNIT_LABEL
    ) {
      existing.userName = ev.userName;
    }
  };

  for (const doc of documents) {
    const viewAccessLogs = doc.accessLogs.filter((l) => l.action === 'view');
    if (doc.visitorsCount > 0 || viewAccessLogs.length > 0) {
      const eventMap = new Map<string, RawVisitEvent>();
      for (const log of viewAccessLogs) {
        addVisitEvent(
          eventMap,
          {
            unit: normalizeVisitUnit(log.userUnit),
            userName: normalizeVisitUserName(log.userName),
            timestamp: log.timestamp || '',
          },
          log.id
        );
      }
      visitMap.set(doc.id, {
        docId: doc.id,
        docTitle: doc.title,
        docNumber: doc.docNumber,
        category: doc.category,
        unit: doc.unit,
        eventMap,
        fallbackTimestamp: doc.lastReviewedAt || doc.effectiveDate || doc.createdAt || '',
        baselineCount: doc.visitorsCount,
      });
    }
  }

  for (const entry of auditLogs) {
    if (entry.action !== 'view' && entry.action !== 'preview') continue;
    const key = entry.docId || entry.docNumber;
    const matchedDoc = docById.get(entry.docId);
    let rec = visitMap.get(key);
    if (!rec) {
      rec = {
        docId: key,
        docTitle: matchedDoc?.title ?? entry.docTitle,
        docNumber: matchedDoc?.docNumber ?? entry.docNumber,
        category: matchedDoc?.category ?? 'SPO',
        unit: matchedDoc?.unit ?? entry.docUnit,
        eventMap: new Map<string, RawVisitEvent>(),
        fallbackTimestamp:
          matchedDoc?.lastReviewedAt || matchedDoc?.effectiveDate || matchedDoc?.createdAt || '',
        baselineCount: matchedDoc?.visitorsCount ?? 0,
      };
      visitMap.set(key, rec);
    }
    addVisitEvent(
      rec.eventMap,
      {
        unit: normalizeVisitUnit(entry.actorUnit),
        userName: normalizeVisitUserName(entry.actorName),
        timestamp: entry.timestamp || '',
      },
      entry.id
    );
  }

  const rows: DocumentVisitRow[] = [];
  for (const rec of visitMap.values()) {
    const allEvents = Array.from(rec.eventMap.values());
    const categoryLabel = getRegulationFolderLabel(rec.category);

    // Case 1: Pure legacy visits (visitorsCount > 0 with zero detailed visit logs)
    if (allEvents.length === 0) {
      if (rec.baselineCount <= 0) continue;
      if (isDateFilterActive) {
        if (!rec.fallbackTimestamp) continue;
        const d = toWibDateKeyFromValue(rec.fallbackTimestamp);
        if (dateFrom && d < dateFrom) continue;
        if (dateTo && d > dateTo) continue;
      }
      if (isUnitFilterActive && unitFilter !== UNKNOWN_VISIT_UNIT_LABEL) {
        continue;
      }

      if (q) {
        const hay =
          `${rec.docTitle} ${rec.docNumber} ${categoryLabel} ${rec.category} ${rec.unit} ${UNKNOWN_VISIT_UNIT_LABEL}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }

      rows.push({
        docId: rec.docId,
        docTitle: rec.docTitle,
        docNumber: rec.docNumber,
        category: rec.category,
        categoryLabel,
        unit: rec.unit,
        visitCount: rec.baselineCount,
        lastVisitedAt: rec.fallbackTimestamp,
        accessingUnits: [
          {
            unit: UNKNOWN_VISIT_UNIT_LABEL,
            visitCount: rec.baselineCount,
            lastVisitedAt: rec.fallbackTimestamp,
            users: [],
          },
        ],
        primaryAccessingUnit: UNKNOWN_VISIT_UNIT_LABEL,
        lastAccessedBy: UNKNOWN_VISIT_UNIT_LABEL,
        distinctUserCount: 0,
        legacyUnattributedCount: rec.baselineCount,
      });
      continue;
    }

    // Case 2: Has detailed visit logs (possibly alongside older baselineCount)
    const dateFilteredEvents = isDateFilterActive
      ? allEvents.filter((ev) => {
          if (!ev.timestamp) return false;
          const d = toWibDateKeyFromValue(ev.timestamp);
          if (dateFrom && d < dateFrom) return false;
          if (dateTo && d > dateTo) return false;
          return true;
        })
      : allEvents;

    const unitFilteredEvents = isUnitFilterActive
      ? dateFilteredEvents.filter((ev) => ev.unit === unitFilter)
      : dateFilteredEvents;

    // If explicitly filtering by "Tidak tercatat" with no date filter and the doc has
    // older unattributed legacy visits beyond its detailed logs, preserve those honestly.
    const rawLegacyDelta = Math.max(0, rec.baselineCount - allEvents.length);
    if (unitFilteredEvents.length === 0) {
      if (
        isUnitFilterActive &&
        unitFilter === UNKNOWN_VISIT_UNIT_LABEL &&
        !isDateFilterActive &&
        rawLegacyDelta > 0
      ) {
        if (q) {
          const hay =
            `${rec.docTitle} ${rec.docNumber} ${categoryLabel} ${rec.category} ${rec.unit} ${UNKNOWN_VISIT_UNIT_LABEL}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }
        rows.push({
          docId: rec.docId,
          docTitle: rec.docTitle,
          docNumber: rec.docNumber,
          category: rec.category,
          categoryLabel,
          unit: rec.unit,
          visitCount: rawLegacyDelta,
          lastVisitedAt: rec.fallbackTimestamp,
          accessingUnits: [
            {
              unit: UNKNOWN_VISIT_UNIT_LABEL,
              visitCount: rawLegacyDelta,
              lastVisitedAt: rec.fallbackTimestamp,
              users: [],
            },
          ],
          primaryAccessingUnit: UNKNOWN_VISIT_UNIT_LABEL,
          lastAccessedBy: UNKNOWN_VISIT_UNIT_LABEL,
          distinctUserCount: 0,
          legacyUnattributedCount: rawLegacyDelta,
        });
      }
      continue;
    }

    const sortedEvents = [...unitFilteredEvents].sort((a, b) =>
      compareTimestampsDesc(a.timestamp, b.timestamp)
    );

    const unitGroupMap = new Map<
      string,
      {
        unit: string;
        visitCount: number;
        lastVisitedAt: string;
        users: Map<string, DocumentVisitUserBreakdown>;
      }
    >();
    const distinctUsers = new Set<string>();

    for (const ev of sortedEvents) {
      if (ev.userName !== UNKNOWN_VISIT_UNIT_LABEL) {
        distinctUsers.add(ev.userName);
      }
      let ug = unitGroupMap.get(ev.unit);
      if (!ug) {
        ug = {
          unit: ev.unit,
          visitCount: 0,
          lastVisitedAt: ev.timestamp,
          users: new Map<string, DocumentVisitUserBreakdown>(),
        };
        unitGroupMap.set(ev.unit, ug);
      }
      ug.visitCount += 1;
      if (compareTimestampsDesc(ev.timestamp, ug.lastVisitedAt) < 0) {
        ug.lastVisitedAt = ev.timestamp;
      }

      const existingUser = ug.users.get(ev.userName);
      if (!existingUser) {
        ug.users.set(ev.userName, {
          userName: ev.userName,
          visitCount: 1,
          lastVisitedAt: ev.timestamp,
        });
      } else {
        existingUser.visitCount += 1;
        if (compareTimestampsDesc(ev.timestamp, existingUser.lastVisitedAt) < 0) {
          existingUser.lastVisitedAt = ev.timestamp;
        }
      }
    }

    const accessingUnits: DocumentVisitUnitBreakdown[] = Array.from(unitGroupMap.values())
      .map((ug) => ({
        unit: ug.unit,
        visitCount: ug.visitCount,
        lastVisitedAt: ug.lastVisitedAt,
        users: Array.from(ug.users.values()).sort((a, b) => {
          const tDiff = compareTimestampsDesc(a.lastVisitedAt, b.lastVisitedAt);
          if (tDiff !== 0) return tDiff;
          return b.visitCount - a.visitCount;
        }),
      }))
      .sort((a, b) => {
        const tDiff = compareTimestampsDesc(a.lastVisitedAt, b.lastVisitedAt);
        if (tDiff !== 0) return tDiff;
        return b.visitCount - a.visitCount;
      });

    const lastVisitedAt = sortedEvents[0]?.timestamp || rec.fallbackTimestamp || '';
    const lastAccessedBy = sortedEvents[0]?.userName || UNKNOWN_VISIT_UNIT_LABEL;
    const primaryAccessingUnit = accessingUnits[0]?.unit || UNKNOWN_VISIT_UNIT_LABEL;
    const hasActiveFilter = isDateFilterActive || isUnitFilterActive;
    const visitCount = hasActiveFilter
      ? sortedEvents.length
      : Math.max(rec.baselineCount, sortedEvents.length);
    const legacyUnattributedCount = hasActiveFilter ? 0 : rawLegacyDelta;

    if (visitCount <= 0) continue;

    if (q) {
      const unitNames = accessingUnits.map((u) => u.unit).join(' ');
      const userNames = accessingUnits
        .flatMap((u) => u.users.map((usr) => usr.userName))
        .join(' ');
      const hay =
        `${rec.docTitle} ${rec.docNumber} ${categoryLabel} ${rec.category} ${rec.unit} ${unitNames} ${userNames}`.toLowerCase();
      if (!hay.includes(q)) continue;
    }

    rows.push({
      docId: rec.docId,
      docTitle: rec.docTitle,
      docNumber: rec.docNumber,
      category: rec.category,
      categoryLabel,
      unit: rec.unit,
      visitCount,
      lastVisitedAt,
      accessingUnits,
      primaryAccessingUnit,
      lastAccessedBy,
      distinctUserCount: distinctUsers.size,
      legacyUnattributedCount,
    });
  }

  return rows.sort((a, b) => {
    const timeDiff = compareTimestampsDesc(a.lastVisitedAt, b.lastVisitedAt);
    if (timeDiff !== 0) return timeDiff;
    return b.visitCount - a.visitCount;
  });
}

export interface UnitBreakdownChartRow {
  unit: HospitalUnit;
  Aktif: number;
  Perhatian: number;
  Proses: number;
  total: number;
}

/**
 * Computes stacked document counts per unit using the exact existing health definitions
 * and sorts units from highest total document count to lowest.
 */
export function buildUnitBreakdownChartData(
  documents: HospitalDocument[],
  referenceDate: Date = new Date()
): UnitBreakdownChartRow[] {
  const analyzed = documents
    .filter((doc) => doc.stage !== 'archived')
    .map((doc) => ({
      doc,
      health: analyzeDocumentHealth(doc, referenceDate),
    }));

  const rows: UnitBreakdownChartRow[] = HOSPITAL_UNITS.map((unit) => {
    const unitDocs = analyzed.filter((a) => a.doc.unit === unit);
    const Aktif = unitDocs.filter((a) => a.health.status === 'berlaku').length;
    const Perhatian = unitDocs.filter(
      (a) =>
        a.health.status === 'mendekati_expired' ||
        a.health.status === 'perlu_review' ||
        a.health.status === 'expired'
    ).length;
    const Proses = unitDocs.filter((a) => a.health.status === 'dalam_proses').length;
    return {
      unit,
      Aktif,
      Perhatian,
      Proses,
      total: unitDocs.length,
    };
  });

  return rows.sort((a, b) => {
    if (b.total !== a.total) return b.total - a.total;
    if (b.Perhatian !== a.Perhatian) return b.Perhatian - a.Perhatian;
    return a.unit.localeCompare(b.unit, 'id');
  });
}
