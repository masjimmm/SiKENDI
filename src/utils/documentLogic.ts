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
  PortalNotification,
  QrTraining,
  ReleaseMilestoneItem,
  SmartSearchResponse,
  UmandRecord,
  UserAccount,
  WorkflowEventNotification,
} from '../types/qr';
import { HOSPITAL_UNITS } from '../types/qr';

const MS_PER_DAY = 1000 * 60 * 60 * 24;

export const CATEGORY_CODES: Record<DocumentCategory, string> = {
  Kebijakan: 'KEB',
  Pedoman: 'PED',
  Panduan: 'PAN',
  SPO: 'SPO',
  SK: 'SK',
  'Program Kerja': 'PRK',
  'Laporan Evaluasi': 'LEV',
};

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
  direkturName = 'dr. Sari Kusumawardani, Sp.PD, MARS',
  initialStatus: ManualSignatureStatus = 'belum_diproses'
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
    direktur: {
      roleLabel: 'Direktur Rumah Sakit',
      signerName: direkturName,
      signerTitle: 'Direktur Mayapada Hospital Kuningan',
      status: initialStatus,
    },
  };
}

export function areAllManualSignaturesVerified(bundle?: ManualSignatureBundle): boolean {
  if (!bundle) return false;
  return (
    bundle.kanit.status === 'sudah_ditandatangani' &&
    bundle.kadeptKadiv.status === 'sudah_ditandatangani' &&
    bundle.direktur.status === 'sudah_ditandatangani'
  );
}

export function diffInDays(targetIso: string, referenceDate: Date = new Date()): number {
  const target = new Date(targetIso);
  const ref = new Date(referenceDate);
  target.setHours(0, 0, 0, 0);
  ref.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - ref.getTime()) / MS_PER_DAY);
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
    if (doc.workflowSubStatus === 'perlu_revisi') return 'Perlu Revisi';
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
  const daysUntilExpiry = diffInDays(doc.expiryDate, referenceDate);
  const daysSinceLastReview = Math.max(0, -diffInDays(doc.lastReviewedAt, referenceDate));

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
  if (daysUntilExpiry < 0) {
    return {
      status: 'expired',
      colorTone: 'red',
      statusLabel: 'Expired',
      daysUntilExpiry,
      daysSinceLastReview,
      expiryWindow: 'Expired',
      annualReviewDue: true,
    };
  }

  let expiryWindow: ExpiryAlertWindow = null;
  if (daysUntilExpiry <= 30) {
    expiryWindow = 'H-1 Bulan';
  } else if (daysUntilExpiry <= 90) {
    expiryWindow = 'H-3 Bulan';
  } else if (daysUntilExpiry <= 180) {
    expiryWindow = 'H-6 Bulan';
  }

  const annualReviewDue = daysSinceLastReview >= 365;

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
    statusLabel: 'Berlaku (Aktif)',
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

/**
 * ONLY User accounts with jabatan KANIT may create/submit new regulations for their unit.
 * Admin QR reviews, monitors, controls, and verifies — Admin QR does NOT create unit regulations.
 */
export function canCreateRegulation(user: UserAccount | null | undefined): boolean {
  if (!user || !user.active) return false;
  if (user.role !== 'user_unit') return false;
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

export function canApproveForUnit(user: UserAccount | null | undefined, unit: HospitalUnit): boolean {
  if (!user || !user.active) return false;
  if (user.role !== 'approver') return false;
  return getApproverManagedUnits(user).includes(unit);
}

export function canEditUnit(user: UserAccount, unit: HospitalUnit): boolean {
  if (user.role === 'admin_qr') return true;
  if (canCreateRegulation(user)) return user.unit === unit;
  return false;
}

/**
 * Enforces visibility rules across all 6 workflow stages:
 * - Released ('evaluation') and archived documents are visible across units (read-only for other units).
 * - In-progress & reviewed ('ready_to_print' / "Disetujui QR – Siap Dicetak") documents:
 *   - Admin QR: can view all.
 *   - Owner-unit KANIT: can view their own unit's in-progress & ready_to_print documents.
 *   - Approver (KADEPT/KADIV): can view in-progress documents in their managedUnits (except ready_to_print if strictly owner/QR, wait: Approver can monitor managed units during approver_review/qr_review/pending_verification, while 'ready_to_print' is strictly Admin QR + owner-unit KANIT per requirement 5!).
 *   - Other units' Users / non-KANIT staff: CANNOT view unpublished/in-progress/ready_to_print documents.
 */
export function canViewDocument(user: UserAccount | null | undefined, doc: HospitalDocument): boolean {
  if (!user) return false;
  if (user.role === 'admin_qr') return true;

  // Released & Archived documents are accessible hospital-wide
  if (doc.stage === 'evaluation' || doc.stage === 'archived') {
    return true;
  }

  // Stage 4: Disetujui QR – Siap Dicetak -> Strictly Admin QR & owner-unit KANIT only
  if (doc.stage === 'ready_to_print') {
    return canCreateRegulation(user) && user.unit === doc.unit;
  }

  // Other pre-release stages (draft, approver_review, qr_review, pending_verification)
  if (canCreateRegulation(user) && user.unit === doc.unit) {
    return true;
  }

  if (user.role === 'approver' && canApproveForUnit(user, doc.unit)) {
    return doc.stage !== 'draft';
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

export function hasCompleteDraftFilePair(doc: Pick<HospitalDocument, 'wordFileName' | 'pdfFileName'>): boolean {
  return Boolean(doc.wordFileName?.trim()) && Boolean(doc.pdfFileName?.trim());
}

export function hasCompleteSignedReleasePackage(
  doc: Pick<
    HospitalDocument,
    'finalWordFileName' | 'wordFileName' | 'signedPdfFileName' | 'manualSignatures'
  >
): boolean {
  const hasWordFinal = Boolean((doc.finalWordFileName ?? doc.wordFileName)?.trim());
  const hasSignedPdf = Boolean(doc.signedPdfFileName?.trim());
  const allThreeSigned = areAllManualSignaturesVerified(doc.manualSignatures);
  return hasWordFinal && hasSignedPdf && allThreeSigned;
}

/**
 * Enforces strict stage progression & role authority so no stage can be skipped
 * or altered by unauthorized accounts.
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

  if (from === 'draft' && targetStage === 'approver_review') {
    if (!canCreateRegulation(actor) || actor.unit !== doc.unit) {
      return {
        ok: false,
        error: 'Hanya KANIT unit pemilik yang dapat mengajukan dokumen dari Draft ke Approver.',
      };
    }
    if (!hasCompleteDraftFilePair(doc)) {
      return {
        ok: false,
        error: 'Pasangan berkas Word (.docx) dan PDF (.pdf) wajib lengkap sebelum pengajuan.',
      };
    }
    return { ok: true };
  }

  if (from === 'approver_review' && (targetStage === 'qr_review' || targetStage === 'draft')) {
    if (!canApproveForUnit(actor, doc.unit)) {
      return {
        ok: false,
        error: 'Hanya Approver (KADEPT/KADIV) unit terkait yang berwenang memproses tahap ini.',
      };
    }
    return { ok: true };
  }

  if (from === 'qr_review' && (targetStage === 'ready_to_print' || targetStage === 'draft')) {
    if (actor.role !== 'admin_qr') {
      return { ok: false, error: 'Hanya Admin Departemen QR yang berwenang memproses Review QR.' };
    }
    return { ok: true };
  }

  if (from === 'ready_to_print' && targetStage === 'pending_verification') {
    if (!canCreateRegulation(actor) || actor.unit !== doc.unit) {
      return {
        ok: false,
        error: 'Hanya KANIT unit pemilik yang dapat mengunggah dokumen hasil tanda tangan manual.',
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
        error: 'Verifikasi 3 tanda tangan manual, Scan PDF bertanda tangan, dan Word final wajib lengkap sebelum rilis.',
      };
    }
    return { ok: true };
  }

  if (from === 'evaluation' && (targetStage === 'draft' || targetStage === 'archived')) {
    if (actor.role !== 'admin_qr' && !(canCreateRegulation(actor) && actor.unit === doc.unit)) {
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
 * Computes the 5 official final-stage release milestones with Date, PIC, and Status:
 * 1. Tanda Tangan Lengkap
 * 2. Verifikasi QR Selesai
 * 3. CC Selesai
 * 4. UMAN Tercatat
 * 5. Dokumen Rilis
 */
export function getReleaseMilestones(
  doc: HospitalDocument,
  linkedUmand?: UmandRecord
): ReleaseMilestoneItem[] {
  const allThreeSigned = areAllManualSignaturesVerified(doc.manualSignatures);
  const hasSignedPackage = Boolean(doc.signedPdfFileName) && Boolean(doc.finalWordFileName || doc.wordFileName);
  const signaturesDone = hasSignedPackage && allThreeSigned;

  const qrVerifiedDone =
    signaturesDone &&
    (Boolean(doc.qrVerifiedAt) ||
      Boolean(doc.manualSignatures.direktur.verifiedAt) ||
      doc.stage === 'evaluation');

  const ccDone =
    Boolean(doc.ccCompleted) ||
    (doc.stage === 'evaluation' && Boolean(doc.distributed && doc.controlCopyStampCode));

  const activeLinkedUmand = linkedUmand && !linkedUmand.cancelledAt ? linkedUmand : undefined;
  const umanDone =
    Boolean(activeLinkedUmand) ||
    Boolean(doc.socialized && doc.linkedUmandId) ||
    (doc.stage === 'evaluation' && Boolean(doc.socialized));

  const releasedDone = doc.stage === 'evaluation' && doc.workflowSubStatus === 'rilis';

  return [
    {
      key: 'signatures',
      label: 'Tanda Tangan Lengkap',
      completed: signaturesDone,
      statusLabel: signaturesDone
        ? 'Selesai (3/3 TTD Manual)'
        : hasSignedPackage
        ? 'Menunggu Verifikasi 3 TTD'
        : 'Belum Unggah Scan TTD',
      date:
        doc.manualSignatures.direktur.verifiedAt ||
        doc.signedPackageUploadedAt ||
        '-',
      pic:
        doc.signedPackageUploadedBy ||
        doc.manualSignatures.kanit.signerName ||
        doc.createdBy,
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
    {
      key: 'cc_done',
      label: 'CC Selesai',
      completed: ccDone,
      statusLabel: ccDone
        ? `CC Terpasang (${doc.controlCopyStampCode || 'Resmi'})`
        : 'Belum Proses CC',
      date: doc.ccAppliedAt || doc.distributedAt || '-',
      pic: doc.ccAppliedBy || (ccDone ? doc.assignedReviewer : '-'),
    },
    {
      key: 'uman_recorded',
      label: 'UMAN Tercatat',
      completed: umanDone,
      statusLabel: umanDone
        ? activeLinkedUmand?.inputMode === 'upload'
          ? 'Tercatat (Upload UMAN)'
          : 'Tercatat di Portal UMAN'
        : 'Belum Input/Upload UMAN',
      date: activeLinkedUmand?.eventDate || doc.socializedAt || '-',
      pic: activeLinkedUmand?.submittedBy || doc.socializedBy || '-',
    },
    {
      key: 'released',
      label: 'Dokumen Rilis',
      completed: releasedDone,
      statusLabel: releasedDone ? 'Rilis & Berlaku Aktif' : 'Belum Dirilis',
      date: doc.releasedAt || (releasedDone ? doc.distributedAt || doc.effectiveDate : '-'),
      pic: doc.releasedBy || (releasedDone ? doc.assignedReviewer : '-'),
    },
  ];
}

/**
 * Hard release gate:
 * Installing CC alone does NOT release the document.
 * ALL 4 prior milestones (3 verified manual signatures + QR verification + CC completed on Word & PDF + UMAN recorded)
 * must be satisfied before Admin QR can release the document.
 */
export function canFinalizeDocumentRelease(
  doc: HospitalDocument,
  linkedUmand?: UmandRecord
): { ok: boolean; missing: string[] } {
  const missing: string[] = [];

  if (!doc.signedPdfFileName?.trim() || !(doc.finalWordFileName || doc.wordFileName)?.trim()) {
    missing.push('Scan PDF bertanda tangan manual & berkas Word final (.docx) belum lengkap.');
  }
  if (!areAllManualSignaturesVerified(doc.manualSignatures)) {
    missing.push('Ketiga tanda tangan manual (KANIT, KADEPT/KADIV, DIREKTUR) belum seluruhnya terverifikasi.');
  }
  if (!doc.ccCompleted || !doc.postCcPdfFileName || !doc.postCcWordFileName) {
    missing.push('Proses CC resmi pada berkas Word (.docx) dan PDF (.pdf) belum diselesaikan.');
  }
  const activeUmand = linkedUmand && !linkedUmand.cancelledAt ? linkedUmand : undefined;
  if (!activeUmand && !doc.linkedUmandId) {
    missing.push('Input UMAN / Upload UMAN belum tercatat dan terhubung ke Portal UMAN.');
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
  const newEffective = nowIso.slice(0, 10);
  const expiryDateObj = new Date(nowIso);
  expiryDateObj.setFullYear(expiryDateObj.getFullYear() + 3);
  const newExpiry = expiryDateObj.toISOString().slice(0, 10);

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

  for (let i = 11; i >= 0; i--) {
    const d = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - i, 1);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const monthKey = `${yyyy}-${mm}`;
    const monthLabel = `${MONTH_SHORT_ID[d.getMonth()]} ${String(yyyy).slice(-2)}`;

    const wave = Math.sin((11 - i) * 0.55) * 14 + (11 - i) * 2.4;
    const baseViews = Math.round((72 + wave) * unitScale);
    const baseDownloads = Math.round((24 + wave * 0.45) * unitScale);
    const baseUpdates = Math.max(1, Math.round((8 + (i % 3) * 2) * unitScale));

    let liveViews = 0;
    let liveDownloads = 0;
    let liveUpdates = 0;

    for (const log of filteredLogs) {
      if (!log.timestamp.startsWith(monthKey)) continue;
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
      unitDocs.filter((d) => areAllManualSignaturesVerified(d.manualSignatures)).length * 2 +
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
  }
): DocumentAuditEntry[] {
  const q = (filters.query ?? '').trim().toLowerCase();
  return logs.filter((entry) => {
    if (filters.action && filters.action !== 'ALL' && entry.action !== filters.action) {
      return false;
    }
    if (filters.unit && filters.unit !== 'ALL' && entry.docUnit !== filters.unit) {
      return false;
    }
    if (q) {
      const hay =
        `${entry.docNumber} ${entry.docTitle} ${entry.actorName} ${entry.actorRole} ${entry.details} ${entry.actionLabel}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function addDaysIso(baseIso: string, days: number): string {
  const cleanDate = baseIso.slice(0, 10);
  const parsed = new Date(`${cleanDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    const fallback = new Date();
    fallback.setDate(fallback.getDate() + days);
    return fallback.toISOString().slice(0, 10);
  }
  parsed.setDate(parsed.getDate() + days);
  return parsed.toISOString().slice(0, 10);
}

/**
 * Generates actionable notifications for all 6 regulation workflow stages + expiry/annual review,
 * scoped cleanly to the currently visible documents.
 */
export function buildPortalNotifications(
  documents: HospitalDocument[],
  referenceDate: Date = new Date(),
  workflowEvents: WorkflowEventNotification[] = []
): PortalNotification[] {
  const alerts: PortalNotification[] = [];
  const visibleDocIds = new Set(documents.map((d) => d.id));

  for (const evt of workflowEvents) {
    if (!visibleDocIds.has(evt.docId)) continue;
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

    // Stage 1 returned to KANIT for revision
    if (
      doc.stage === 'draft' &&
      (doc.workflowSubStatus === 'perlu_revisi' || doc.workflowSubStatus === 'revisi_qr')
    ) {
      const lastTs = doc.reviewFeedback?.date ?? doc.createdAt;
      const deadlineDate = addDaysIso(lastTs, 5);
      const daysRemaining = diffInDays(deadlineDate, referenceDate);
      alerts.push({
        id: `notif-revision-${doc.id}`,
        docId: doc.id,
        docNumber: doc.docNumber,
        docTitle: doc.title,
        unit: doc.unit,
        category: 'approval',
        severity: 'warning',
        badgeLabel: doc.workflowSubStatus === 'revisi_qr' ? 'Revisi QR' : 'Perlu Revisi Approver',
        title: `Perbaikan Diperlukan: ${doc.title}`,
        description:
          doc.reviewFeedback?.note ||
          `Dikembalikan ke KANIT Unit ${doc.unit} untuk perbaikan sebelum diajukan kembali.`,
        deadlineDate,
        daysRemaining,
        targetAction: 'approval_queue',
      });
      continue;
    }

    // Stage 2: Waiting Approver (KADEPT / KADIV)
    if (doc.stage === 'approver_review') {
      const lastTs = doc.history[doc.history.length - 1]?.timestamp ?? doc.createdAt;
      const deadlineDate = addDaysIso(lastTs, 5);
      const daysRemaining = diffInDays(deadlineDate, referenceDate);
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
            : `Menunggu Persetujuan · H-${Math.max(0, daysRemaining)}`,
        title: `Menunggu Persetujuan KADEPT/KADIV: ${doc.title}`,
        description: `Dokumen ${doc.category} Unit ${doc.unit} menunggu persetujuan alur kerja dari ${doc.assignedApproverUnit}.`,
        deadlineDate,
        daysRemaining,
        targetAction: 'approval_queue',
      });
      continue;
    }

    // Stage 3: QR Review
    if (doc.stage === 'qr_review') {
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
        title: `Menunggu Review Departemen QR: ${doc.title}`,
        description: `Dokumen ${doc.category} Unit ${doc.unit} telah disetujui KADEPT/KADIV dan menunggu review QR.`,
        deadlineDate,
        daysRemaining,
        targetAction: 'approval_queue',
      });
      continue;
    }

    // Stage 4: Disetujui QR – Siap Dicetak (auto-returned to owner KANIT)
    if (doc.stage === 'ready_to_print') {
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
        title: `Siap Dicetak & TTD Manual: ${doc.title}`,
        description: `Review QR selesai! Unduh Word & PDF, cetak untuk TTD manual (KANIT, KADEPT/KADIV, DIREKTUR), lalu unggah hasil scan PDF bertanda tangan.`,
        deadlineDate,
        daysRemaining,
        targetAction: 'approval_queue',
      });
      continue;
    }

    // Stage 5: Menunggu Verifikasi Dokumen Bertanda Tangan
    if (doc.stage === 'pending_verification') {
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
        badgeLabel: 'Verifikasi TTD Manual',
        title: `Menunggu Verifikasi Dokumen Bertanda Tangan: ${doc.title}`,
        description: `Scan PDF bertanda tangan manual (KANIT, KADEPT/KADIV, DIREKTUR) & Word final telah diunggah Unit ${doc.unit}. Verifikasi untuk rilis resmi.`,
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
              ? `Masa berlaku berakhir pada ${doc.expiryDate}. Segera lakukan Revisi / Renewal atau arsipkan sebagai Obsolete.`
              : `Masa berlaku berakhir dalam ${health.daysUntilExpiry} hari (${doc.expiryDate}). Jadwalkan evaluasi bersama Unit ${doc.unit}.`,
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
          description: `Terakhir ditinjau ${doc.lastReviewedAt} (${health.daysSinceLastReview} hari lalu). Wajib evaluasi berkala minimal 1 tahun sekali.`,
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
      return (b.createdAt ?? '').localeCompare(a.createdAt ?? '');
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
