import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type {
  AccreditationItem,
  AuditActionType,
  DocumentAuditEntry,
  DocumentCategory,
  DocumentSubTab,
  EmailReminderLog,
  HospitalDocument,
  HospitalUnit,
  LifecycleStage,
  MainModule,
  ManualSignatureStatus,
  NotificationSeverity,
  ProjectSubTab,
  QrTraining,
  ReviewCommentEntry,
  SpoDocumentData,
  SpoRevisionRow,
  SyncConfig,
  SyncLogEntry,
  ToastMessage,
  UmandRecord,
  UserAccount,
  UserPositionLevel,
  UserRole,
  WorkflowEventNotification,
  WorkflowEventType,
} from '../types/qr';
import {
  createSeedAccreditation,
  createSeedAuditLogs,
  createSeedDocuments,
  createSeedReminders,
  createSeedTrainings,
  createSeedUmands,
  createSeedUsers,
} from '../data/seedData';
import {
  analyzeDocumentHealth,
  applyEvaluationDecision,
  areAllManualSignaturesVerified,
  canAccessModule,
  canApproveForUnit,
  canCreateRegulation,
  canFinalizeDocumentRelease,
  canViewDocument,
  createDefaultManualSignatures,
  extractSequenceFromDocNumber,
  getNextDocumentNumber,
  migrateLegacyStage,
  validateStageTransition,
} from '../utils/documentLogic';
import {
  type LoadedOfficialCcAsset,
  applyUcStampToPdfBytes,
  base64ToUint8Array,
  loadOfficialCcAsset,
  loadOfficialUcAsset,
  processOfficialCcForDocument,
  readImageDimensionsFromBytes,
  uint8ArrayToBase64,
} from '../utils/ccStampService';
import {
  buildDocFileVaultKey,
  clearOfficialCcAssetFromVault,
  getVaultFile,
  putVaultFile,
  saveOfficialCcAsset,
} from '../utils/fileVault';
import {
  hashUserPassword,
  sealUserAccountCredentials,
  verifyUserPassword,
} from '../utils/authCrypto';
import {
  blobToBase64DataUrl,
  generateSpoDocxBlob,
  generateSpoPdfDataUri,
  sanitizeFileSlug,
  triggerFileDownloadFromDataUrl,
} from '../utils/spoGenerator';

const STORAGE_KEY = 'mhkn_qr_portal_state_v3';
const LEGACY_STORAGE_KEYS = ['mhkn_qr_portal_state_v2', 'meddoc_qr_portal_state_v1'];

export type DocBinarySlot =
  | 'draft_word'
  | 'draft_pdf'
  | 'signed_pdf'
  | 'final_word'
  | 'pre_cc_word'
  | 'pre_cc_pdf'
  | 'post_cc_word'
  | 'post_cc_pdf';

interface PersistedState {
  users: UserAccount[];
  documents: HospitalDocument[];
  umands: UmandRecord[];
  accreditation: AccreditationItem[];
  trainings: QrTraining[];
  reminders: EmailReminderLog[];
  auditLogs: DocumentAuditEntry[];
  syncConfig: SyncConfig;
  syncLogs: SyncLogEntry[];
  workflowNotifications: WorkflowEventNotification[];
  dismissedNotificationIds: string[];
  readNotificationIds: string[];
  activeUserId: string | null;
}

export interface FilesFilterPreset {
  unit?: HospitalUnit | 'ALL';
  category?: DocumentCategory | 'ALL';
  statusFilter?: 'ALL' | 'berlaku' | 'warning' | 'expired_obsolete' | 'annual_review';
}

export interface CreateDocumentInput {
  inputType: 'baru' | 'migrasi';
  category: DocumentCategory;
  unit: HospitalUnit;
  title: string;
  description: string;
  tags: string[];
  manualDocNumber?: string;
  externalLink?: string;
  effectiveDate: string;
  expiryDate: string;
  wordFileName?: string;
  wordFileBase64?: string;
  pdfFileName?: string;
  pdfFileBase64?: string;
  assignedApproverUnit: string;
  saveAsDraft?: boolean;
  spoData?: SpoDocumentData;
}

export interface SaveDocumentUmandInput {
  mode: 'input' | 'upload';
  eventTitle: string;
  eventDate: string;
  location: string;
  participantCount: number;
  undanganFile: string;
  materiFile: string;
  absensiFile: string;
  notulenSummary: string;
  dokumentasiFile?: string;
  uploadedBundleFile?: string;
}

interface AppStoreValue {
  users: UserAccount[];
  documents: HospitalDocument[];
  visibleDocuments: HospitalDocument[];
  umands: UmandRecord[];
  accreditation: AccreditationItem[];
  trainings: QrTraining[];
  reminders: EmailReminderLog[];
  auditLogs: DocumentAuditEntry[];
  syncConfig: SyncConfig;
  syncLogs: SyncLogEntry[];
  workflowNotifications: WorkflowEventNotification[];
  officialCcAsset: LoadedOfficialCcAsset | null;
  officialUcAsset: LoadedOfficialCcAsset | null;
  currentUser: UserAccount | null;

  activeModule: MainModule;
  docSubTab: DocumentSubTab;
  projectSubTab: ProjectSubTab;
  filesPreset: FilesFilterPreset;
  focusedDocId: string | null;

  dismissedNotificationIds: string[];
  readNotificationIds: string[];

  toasts: ToastMessage[];
  addToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;

  setActiveModule: (module: MainModule) => void;
  setDocSubTab: (tab: DocumentSubTab) => void;
  setProjectSubTab: (tab: ProjectSubTab) => void;
  setFilesPreset: (preset: FilesFilterPreset) => void;
  jumpToDocuments: (subTab: DocumentSubTab, preset?: FilesFilterPreset) => void;
  jumpToProject: (subTab: ProjectSubTab) => void;
  openDocumentById: (docId: string) => void;
  clearFocusedDoc: () => void;

  dismissNotification: (id: string) => void;
  clearNotifications: (ids: string[]) => void;
  restoreNotifications: () => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: (ids: string[]) => void;

  loginWithCredentials: (
    email: string,
    password: string,
    selectedRole: UserRole
  ) => { ok: boolean; error?: string };
  logout: () => void;

  createDocument: (input: CreateDocumentInput) => { ok: boolean; doc?: HospitalDocument; error?: string };

  updateDocument: (
    docId: string,
    updates: {
      title: string;
      description: string;
      expiryDate: string;
    }
  ) => void;

  /** Revisi 2 & 3: Admin QR only — assign/update official SPO number, revision number, and revision history */
  updateOfficialSpoMeta: (
    docId: string,
    payload: {
      docNumber: string;
      revisionNumber?: string;
      revisionHistory?: SpoRevisionRow[];
    }
  ) => Promise<{ ok: boolean; error?: string }>;

  /** Revisi 5: Authorized Approver (KADEPT/KADIV) edits document content/files & adds review comment during approver_review */
  approverUpdateDocument: (
    docId: string,
    payload: {
      title?: string;
      description?: string;
      spoPatch?: Partial<
        Pick<
          SpoDocumentData,
          'definition' | 'purpose' | 'policy' | 'procedure' | 'relatedUnits' | 'references' | 'relatedDocuments'
        >
      >;
      wordFileName?: string;
      wordFileBase64?: string;
      pdfFileName?: string;
      pdfFileBase64?: string;
      comment: string;
    }
  ) => Promise<{ ok: boolean; error?: string }>;

  /** Stage 1 -> Stage 2: KANIT submits draft (or revised draft) to Approver (KADEPT/KADIV) */
  submitDraftToApprover: (
    docId: string,
    updatedFiles?: {
      wordFileName?: string;
      wordFileBase64?: string;
      pdfFileName?: string;
      pdfFileBase64?: string;
      note?: string;
    }
  ) => void;

  /** Stage 2 -> Stage 3 or back to Stage 1: Approver (KADEPT/KADIV) workflow approval */
  submitApproverDecision: (docId: string, approved: boolean, note: string) => void;

  /** Stage 3 -> Stage 4 (ready_to_print) or back to Stage 1 (revisi_qr): Admin QR review */
  submitQrReview: (docId: string, approved: boolean, note: string) => void;

  /** Stage 4 -> Stage 5: Owner-unit KANIT uploads wet-signed PDF scan (+ optional replacement Word) */
  uploadSignedPackage: (
    docId: string,
    payload: {
      signedPdfFileName: string;
      signedPdfBase64?: string;
      finalWordFileName?: string;
      finalWordBase64?: string;
      note?: string;
    }
  ) => void;

  /** Stage 5 -> Stage 6: Admin QR verifies 3 manual signatures from signed PDF scan & releases */
  updateManualSignatureStatus: (
    docId: string,
    signerKey: 'kanit' | 'kadeptKadiv' | 'direktur',
    status: ManualSignatureStatus
  ) => void;

  verifyAndReleaseDocument: (
    docId: string,
    payload: {
      ccUnits: HospitalUnit[];
      controlCopyStampCode: string;
      linkedUmandId?: string;
    }
  ) => { ok: boolean; error?: string };

  uploadOfficialCcAsset: (file: File) => Promise<{ ok: boolean; error?: string }>;
  removeOfficialCcAsset: () => Promise<void>;
  applyControlCopyStamp: (
    docId: string,
    payload: {
      controlCopyStampCode: string;
      ccUnits: HospitalUnit[];
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  downloadUncontrolledCopyPdf: (docId: string) => Promise<{ ok: boolean; error?: string }>;
  resolveDocBinary: (docId: string, slot: DocBinarySlot) => Promise<string | null>;

  recordDocumentAccess: (docId: string, action: 'view' | 'preview' | 'download') => void;
  runPeriodicEvaluation: (docId: string, decision: 'revision' | 'obsolete', reason: string) => void;
  markAnnualReviewVerified: (docId: string, note: string) => void;

  createUmand: (input: Omit<UmandRecord, 'id' | 'submittedBy' | 'createdAt'>) => UmandRecord;
  saveDocumentUmand: (
    docId: string,
    input: SaveDocumentUmandInput
  ) => { ok: boolean; record?: UmandRecord; deduplicated?: boolean; error?: string };
  updateUmandRecord: (
    umandId: string,
    patch: Partial<
      Pick<
        UmandRecord,
        | 'eventTitle'
        | 'eventDate'
        | 'location'
        | 'participantCount'
        | 'undanganFile'
        | 'materiFile'
        | 'absensiFile'
        | 'notulenSummary'
        | 'dokumentasiFile'
      >
    >
  ) => { ok: boolean; error?: string };
  cancelDocumentUmand: (
    docId: string,
    umandId: string,
    reason: string
  ) => { ok: boolean; error?: string };

  linkAccreditationDocument: (accId: string, docId: string | undefined, notes?: string) => void;
  createTraining: (input: Omit<QrTraining, 'id'>) => void;
  updateTraining: (trainingId: string, patch: Partial<Omit<QrTraining, 'id'>>) => void;
  toggleTrainingStatus: (trainingId: string) => void;
  deleteTraining: (trainingId: string) => void;
  createUserAccount: (input: Omit<UserAccount, 'id' | 'createdAt' | 'active'>) => { ok: boolean; error?: string };
  updateUserAccount: (
    userId: string,
    patch: {
      name: string;
      email: string;
      role: UserRole;
      positionLevel: UserPositionLevel;
      title: string;
      unit: HospitalUnit;
      managedUnits?: HospitalUnit[];
    }
  ) => { ok: boolean; error?: string };
  resetUserPassword: (userId: string, newPassword: string) => { ok: boolean; error?: string };
  deleteUserAccount: (userId: string) => { ok: boolean; error?: string };
  toggleUserActive: (userId: string) => void;
  sendReminderEmail: (input: {
    docId: string;
    recipientEmail: string;
    alertType: string;
    subject: string;
  }) => void;

  updateSyncConfig: (partial: Partial<SyncConfig>) => void;
  syncWithGoogleAppsScript: (
    direction: 'test' | 'push' | 'pull',
    retryOfId?: string
  ) => Promise<{ ok: boolean; message: string }>;
  retryFailedSync: (logId?: string) => Promise<{ ok: boolean; message: string }>;
  resetDemoData: () => void;
}

const AppStoreContext = createContext<AppStoreValue | null>(null);

const DEFAULT_SYNC_CONFIG: SyncConfig = {
  webAppUrl: '',
  spreadsheetName: 'DB_QR_Portal_Mayapada_Hospital_Kuningan',
  driveFolderName: 'Arsip_Dokumen_QR_Portal_MHKN',
  autoSyncOnChange: false,
  lastSyncStatus: 'idle',
};

function normalizeDocument(doc: HospitalDocument): HospitalDocument {
  const stage: LifecycleStage = migrateLegacyStage(doc.stage);
  const manualSignatures =
    doc.manualSignatures ??
    createDefaultManualSignatures(
      doc.unit,
      doc.createdBy,
      doc.assignedApproverUnit,
      'dr. Sari Kusumawardani, Sp.PD, MARS',
      stage === 'evaluation' || stage === 'archived'
        ? 'sudah_ditandatangani'
        : stage === 'ready_to_print' || stage === 'pending_verification'
        ? 'menunggu_ttd'
        : 'belum_diproses'
    );

  const workflowSubStatus =
    doc.workflowSubStatus ??
    (stage === 'archived'
      ? 'obsolete'
      : stage === 'evaluation'
      ? 'rilis'
      : stage === 'pending_verification'
      ? 'menunggu_verifikasi_ttd'
      : stage === 'ready_to_print'
      ? 'disetujui_qr_siap_cetak'
      : stage === 'qr_review'
      ? 'review_qr'
      : stage === 'approver_review'
      ? 'menunggu_persetujuan'
      : 'draft_unit');

  const isReleased = stage === 'evaluation' || stage === 'archived';

  return {
    ...doc,
    stage,
    workflowSubStatus,
    manualSignatures,
    ccCompleted: doc.ccCompleted ?? (isReleased && Boolean(doc.controlCopyStampCode)),
    ccAppliedAt: doc.ccAppliedAt ?? (isReleased ? doc.distributedAt : undefined),
    wordFileName:
      doc.wordFileName ??
      (doc.fileName.toLowerCase().endsWith('.docx')
        ? doc.fileName
        : doc.fileName.replace(/\.pdf$/i, '.docx')),
    pdfFileName:
      doc.pdfFileName ??
      (doc.fileName.toLowerCase().endsWith('.pdf')
        ? doc.fileName
        : doc.fileName.replace(/\.docx?$/i, '.pdf')),
    fileRevisions: Array.isArray(doc.fileRevisions) ? doc.fileRevisions : [],
  };
}

function loadInitialState(): PersistedState {
  try {
    const rawCurrent = window.localStorage.getItem(STORAGE_KEY);
    if (rawCurrent) {
      const parsed = JSON.parse(rawCurrent) as Partial<PersistedState>;
      if (Array.isArray(parsed.users) && Array.isArray(parsed.documents)) {
        return {
          users: parsed.users.map((u) => sealUserAccountCredentials(u)),
          documents: parsed.documents.map(normalizeDocument),
          umands: Array.isArray(parsed.umands) ? parsed.umands : createSeedUmands(),
          accreditation: Array.isArray(parsed.accreditation)
            ? parsed.accreditation
            : createSeedAccreditation(),
          trainings: Array.isArray(parsed.trainings) ? parsed.trainings : createSeedTrainings(),
          reminders: Array.isArray(parsed.reminders) ? parsed.reminders : createSeedReminders(),
          auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : createSeedAuditLogs(),
          syncConfig: parsed.syncConfig ?? DEFAULT_SYNC_CONFIG,
          syncLogs: Array.isArray(parsed.syncLogs) ? parsed.syncLogs : [],
          workflowNotifications: Array.isArray(parsed.workflowNotifications)
            ? parsed.workflowNotifications
            : [],
          dismissedNotificationIds: Array.isArray(parsed.dismissedNotificationIds)
            ? parsed.dismissedNotificationIds
            : [],
          readNotificationIds: Array.isArray(parsed.readNotificationIds)
            ? parsed.readNotificationIds
            : [],
          activeUserId: parsed.activeUserId ?? null,
        };
      }
    }
    for (const oldKey of LEGACY_STORAGE_KEYS) {
      if (window.localStorage.getItem(oldKey)) {
        window.localStorage.removeItem(oldKey);
      }
    }
  } catch {
    // Fallback cleanly to fresh seed state
  }

  return {
    users: createSeedUsers().map((u) => sealUserAccountCredentials(u)),
    documents: createSeedDocuments().map(normalizeDocument),
    umands: createSeedUmands(),
    accreditation: createSeedAccreditation(),
    trainings: createSeedTrainings(),
    reminders: createSeedReminders(),
    auditLogs: createSeedAuditLogs(),
    syncConfig: DEFAULT_SYNC_CONFIG,
    syncLogs: [],
    workflowNotifications: [],
    dismissedNotificationIds: [],
    readNotificationIds: [],
    activeUserId: null,
  };
}

const AUDIT_ACTION_LABELS: Record<AuditActionType, string> = {
  view: 'Melihat Dokumen',
  preview: 'Pratinjau PDF',
  download: 'Unduh Salinan',
  create: 'Input Dokumen',
  edit: 'Edit Dokumen',
  review: 'Review QR',
  approval: 'Persetujuan Approver',
  release: 'Verifikasi & Rilis',
  status_change: 'Perubahan Status',
};

function makeAuditEntry(params: {
  doc: Pick<HospitalDocument, 'id' | 'docNumber' | 'title' | 'unit'>;
  actor: Pick<UserAccount, 'id' | 'name' | 'title' | 'unit'>;
  action: AuditActionType;
  details: string;
  previousStatus?: string;
  newStatus?: string;
  timestamp?: string;
}): DocumentAuditEntry {
  return {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    docId: params.doc.id,
    docNumber: params.doc.docNumber,
    docTitle: params.doc.title,
    docUnit: params.doc.unit,
    action: params.action,
    actionLabel: AUDIT_ACTION_LABELS[params.action],
    actorId: params.actor.id,
    actorName: params.actor.name,
    actorRole: params.actor.title,
    actorUnit: params.actor.unit,
    timestamp: params.timestamp ?? new Date().toISOString().slice(0, 16).replace('T', ' '),
    details: params.details,
    previousStatus: params.previousStatus,
    newStatus: params.newStatus,
  };
}

function makeWorkflowEvent(params: {
  eventType: WorkflowEventType;
  doc: Pick<HospitalDocument, 'id' | 'docNumber' | 'title' | 'unit'>;
  actorName: string;
  badgeLabel: string;
  title: string;
  description: string;
  severity: NotificationSeverity;
  targetAction: 'document_detail' | 'approval_queue';
  timestamp?: string;
}): WorkflowEventNotification {
  return {
    id: `wf-${params.eventType}-${params.doc.id}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    eventType: params.eventType,
    docId: params.doc.id,
    docNumber: params.doc.docNumber,
    docTitle: params.doc.title,
    unit: params.doc.unit,
    actorName: params.actorName,
    badgeLabel: params.badgeLabel,
    title: params.title,
    description: params.description,
    severity: params.severity,
    targetAction: params.targetAction,
    createdAt: params.timestamp ?? new Date().toISOString().slice(0, 16).replace('T', ' '),
  };
}

/** Strips large inline base64 strings (>180 KB) before writing localStorage; binaries live in IndexedDB vault. */
function stripLargeBase64ForStorage(state: PersistedState): PersistedState {
  const MAX_INLINE_LEN = 180_000;
  const trim = (val?: string) => (val && val.length > MAX_INLINE_LEN ? undefined : val);
  return {
    ...state,
    documents: state.documents.map((doc) => ({
      ...doc,
      uploadedPdfBase64: trim(doc.uploadedPdfBase64),
      wordFileBase64: trim(doc.wordFileBase64),
      pdfFileBase64: trim(doc.pdfFileBase64),
      signedPdfBase64: trim(doc.signedPdfBase64),
      finalWordBase64: trim(doc.finalWordBase64),
      postCcWordBase64: trim(doc.postCcWordBase64),
      postCcPdfBase64: trim(doc.postCcPdfBase64),
    })),
  };
}

export const AppStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<PersistedState>(() => loadInitialState());
  const [officialCcAsset, setOfficialCcAsset] = useState<LoadedOfficialCcAsset | null>(null);
  const [officialUcAsset, setOfficialUcAsset] = useState<LoadedOfficialCcAsset | null>(null);

  const [activeModule, setActiveModuleState] = useState<MainModule>('dashboard');
  const [docSubTab, setDocSubTab] = useState<DocumentSubTab>('files');
  const [projectSubTab, setProjectSubTab] = useState<ProjectSubTab>('akreditasi');
  const [filesPreset, setFilesPreset] = useState<FilesFilterPreset>({});
  const [focusedDocId, setFocusedDocId] = useState<string | null>(null);
  const [pendingDeepLinkDocId, setPendingDeepLinkDocId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    return params.get('doc');
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    let active = true;
    void Promise.all([loadOfficialCcAsset(), loadOfficialUcAsset()]).then(([ccAsset, ucAsset]) => {
      if (active) {
        setOfficialCcAsset(ccAsset);
        setOfficialUcAsset(ucAsset);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    try {
      const safeState = stripLargeBase64ForStorage(state);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(safeState));
    } catch {
      // Ignore storage quota overflow (large binaries remain persisted in IndexedDB vault)
    }
  }, [state]);

  const currentUser = useMemo(
    () => state.users.find((u) => u.id === state.activeUserId) ?? null,
    [state.users, state.activeUserId]
  );

  const visibleDocuments = useMemo(() => {
    if (!currentUser) return [];
    return state.documents.filter((doc) => canViewDocument(currentUser, doc));
  }, [state.documents, currentUser]);

  useEffect(() => {
    if (!currentUser || !pendingDeepLinkDocId) return;
    const target = visibleDocuments.find((d) => d.id === pendingDeepLinkDocId);
    if (target) {
      setActiveModuleState('documents');
      setDocSubTab('files');
      setFilesPreset({
        unit: target.unit,
        category: 'ALL',
        statusFilter: 'ALL',
      });
      setFocusedDocId(target.id);
    }
    setPendingDeepLinkDocId(null);
  }, [currentUser, pendingDeepLinkDocId, visibleDocuments]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-1), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  const setActiveModule = useCallback(
    (module: MainModule) => {
      if (currentUser && !canAccessModule(currentUser, module)) {
        addToast({
          type: 'warning',
          title: 'Akses Terbatas',
          description: 'Menu ini khusus untuk Admin Departemen QR.',
        });
        return;
      }
      setActiveModuleState(module);
    },
    [currentUser, addToast]
  );

  const jumpToDocuments = useCallback(
    (subTab: DocumentSubTab, preset?: FilesFilterPreset) => {
      setActiveModuleState('documents');
      setDocSubTab(subTab);
      if (preset) {
        setFilesPreset(preset);
      }
    },
    []
  );

  const jumpToProject = useCallback((subTab: ProjectSubTab) => {
    setActiveModuleState('project');
    setProjectSubTab(subTab);
  }, []);

  const clearFocusedDoc = useCallback(() => {
    setFocusedDocId(null);
  }, []);

  const dismissNotification = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      dismissedNotificationIds: prev.dismissedNotificationIds.includes(id)
        ? prev.dismissedNotificationIds
        : [...prev.dismissedNotificationIds, id],
    }));
  }, []);

  const clearNotifications = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return;
      setState((prev) => ({
        ...prev,
        dismissedNotificationIds: Array.from(new Set([...prev.dismissedNotificationIds, ...ids])),
      }));
      addToast({
        type: 'info',
        title: `${ids.length} Peringatan Dibersihkan`,
        description: 'Anda dapat memulihkan peringatan kapan saja dari panel notifikasi.',
      });
    },
    [addToast]
  );

  const restoreNotifications = useCallback(() => {
    setState((prev) => ({
      ...prev,
      dismissedNotificationIds: [],
      readNotificationIds: [],
    }));
    addToast({
      type: 'info',
      title: 'Semua Peringatan Dipulihkan',
      description: 'Daftar peringatan kedaluwarsa dan persetujuan aktif ditampilkan kembali.',
    });
  }, [addToast]);

  const markNotificationRead = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      readNotificationIds: prev.readNotificationIds.includes(id)
        ? prev.readNotificationIds
        : [...prev.readNotificationIds, id],
    }));
  }, []);

  const markAllNotificationsRead = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    setState((prev) => ({
      ...prev,
      readNotificationIds: Array.from(new Set([...prev.readNotificationIds, ...ids])),
    }));
  }, []);

  const loginWithCredentials = useCallback(
    (email: string, password: string, selectedRole: UserRole) => {
      const normalizedEmail = email.trim().toLowerCase();
      const found = state.users.find((u) => u.email.toLowerCase() === normalizedEmail);
      if (!found) {
        return {
          ok: false,
          error: 'Akun email tidak terdaftar. Hubungi Admin QR untuk pembuatan akun resmi.',
        };
      }
      if (!found.active) {
        return { ok: false, error: 'Akun Anda sedang dinonaktifkan oleh Admin QR.' };
      }
      if (!verifyUserPassword(password, found)) {
        return { ok: false, error: 'Kata sandi salah. Silakan periksa kembali.' };
      }
      if (found.role !== selectedRole) {
        const expectedLabel =
          selectedRole === 'admin_qr'
            ? 'Admin QR'
            : selectedRole === 'approver'
            ? 'Approver'
            : 'User';
        const actualLabel =
          found.role === 'admin_qr'
            ? 'Admin QR'
            : found.role === 'approver'
            ? 'Approver'
            : 'User';
        return {
          ok: false,
          error: `Akun ini terdaftar pada peran "${actualLabel}", bukan "${expectedLabel}". Silakan pilih tab peran yang sesuai.`,
        };
      }
      setState((prev) => ({ ...prev, activeUserId: found.id }));
      setActiveModuleState('dashboard');
      addToast({
        type: 'success',
        title: `Selamat datang, ${found.name}`,
        description: `Masuk sebagai ${found.title} (Unit ${found.unit})`,
      });
      return { ok: true };
    },
    [state.users, addToast]
  );

  const logout = useCallback(() => {
    setState((prev) => ({ ...prev, activeUserId: null }));
    setActiveModuleState('dashboard');
    addToast({
      type: 'info',
      title: 'Berhasil keluar',
      description: 'Sesi Anda telah diakhiri dengan aman.',
    });
  }, [addToast]);

  const createDocument: AppStoreValue['createDocument'] = useCallback(
    (input) => {
      if (!currentUser || !canCreateRegulation(currentUser)) {
        const error =
          'Hanya akun User dengan jabatan Kepala Unit (KANIT) yang berwenang membuat dan mengajukan dokumen regulasi unit.';
        addToast({ type: 'warning', title: 'Akses Ditolak', description: error });
        return { ok: false, error };
      }

      if (input.unit !== currentUser.unit) {
        const error = `KANIT hanya dapat membuat regulasi untuk unitnya sendiri (${currentUser.unit}).`;
        addToast({ type: 'warning', title: 'Unit Tidak Sesuai', description: error });
        return { ok: false, error };
      }

      const hasWord = Boolean(input.wordFileName?.trim());
      const hasPdf = Boolean(input.pdfFileName?.trim());
      if (!input.saveAsDraft && (!hasWord || !hasPdf)) {
        const error =
          'Dokumen regulasi wajib menyertakan berkas Word (.docx) dan PDF (.pdf) secara bersamaan sebelum diajukan.';
        addToast({ type: 'warning', title: 'Berkas Belum Lengkap', description: error });
        return { ok: false, error };
      }

      const nowIso = new Date().toISOString();
      const nowLabel = nowIso.slice(0, 16).replace('T', ' ');
      const year = new Date(input.effectiveDate || nowIso).getFullYear();
      const { docNumber, sequenceNumber } = getNextDocumentNumber(
        state.documents,
        input.category,
        input.unit,
        year,
        input.manualDocNumber
      );

      const isDraft = Boolean(input.saveAsDraft);
      const initialStage: LifecycleStage = isDraft ? 'draft' : 'approver_review';
      const initialSubStatus = isDraft ? 'draft_unit' : 'menunggu_persetujuan';

      const approverAccount = state.users.find(
        (u) => u.role === 'approver' && u.active && canApproveForUnit(u, input.unit)
      );
      const approverName =
        input.spoData?.approvedBy.name ||
        input.assignedApproverUnit ||
        approverAccount?.name ||
        `Kadept / Kadiv Pembina ${input.unit}`;

      const newDoc: HospitalDocument = {
        id: `doc-${Date.now()}`,
        docNumber,
        sequenceNumber,
        title: input.title.trim(),
        category: input.category,
        unit: input.unit,
        version: 'v1.0',
        inputType: input.inputType,
        description: input.description.trim(),
        tags: input.tags.filter(Boolean),
        fileName: input.pdfFileName || input.wordFileName || `${docNumber}.pdf`,
        fileType: input.pdfFileName ? 'PDF' : 'DOCX',
        wordFileName: input.wordFileName,
        wordFileBase64: input.wordFileBase64,
        pdfFileName: input.pdfFileName,
        pdfFileBase64: input.pdfFileBase64,
        uploadedPdfBase64: input.pdfFileBase64,
        externalLink: input.externalLink?.trim() || undefined,
        fileRevisions: [
          {
            id: `frev-${Date.now()}`,
            version: 'v1.0',
            stageLabel: isDraft ? 'Draft Unit' : 'Pengajuan ke Approver',
            wordFileName: input.wordFileName,
            pdfFileName: input.pdfFileName,
            uploadedBy: currentUser.name,
            uploadedAt: nowLabel,
            note: isDraft
              ? 'Draft awal tersimpan oleh KANIT.'
              : 'Pasangan file Word & PDF diajukan oleh KANIT ke KADEPT/KADIV.',
          },
        ],
        createdAt: nowIso.slice(0, 10),
        effectiveDate: input.effectiveDate,
        expiryDate: input.expiryDate,
        lastReviewedAt: input.effectiveDate,
        createdBy: currentUser.name,
        createdByUserId: currentUser.id,
        stage: initialStage,
        workflowSubStatus: initialSubStatus,
        assignedReviewer: 'dr. Hendra Wijaya, MARS',
        assignedApproverUnit: approverName,
        manualSignatures: createDefaultManualSignatures(
          input.unit,
          input.spoData?.preparedBy.name || currentUser.name,
          approverName,
          input.spoData?.establishedBy.name || 'dr. Sari Kusumawardani, Sp.PD, MARS',
          'belum_diproses'
        ),
        spoData: input.spoData ? { ...input.spoData, docNumber } : undefined,
        distributed: false,
        ccUnits: [input.unit, 'QR'],
        socialized: false,
        visitorsCount: 1,
        accessLogs: [],
        history: [
          {
            stage: initialStage,
            actorName: currentUser.name,
            actorRole: currentUser.title,
            timestamp: nowLabel,
            note: isDraft
              ? `Draft dokumen ${docNumber} disimpan oleh KANIT ${input.unit}.`
              : `Dokumen ${docNumber} (Word + PDF) diajukan oleh KANIT ${input.unit} ke Approver (${approverName}).`,
          },
        ],
      };

      const auditEntry = makeAuditEntry({
        doc: newDoc,
        actor: currentUser,
        action: 'create',
        timestamp: nowLabel,
        previousStatus: 'Baru',
        newStatus: isDraft ? 'Draft Unit' : 'Menunggu Persetujuan',
        details: isDraft
          ? `Draft regulasi ${docNumber} disimpan pada Unit ${input.unit}.`
          : `Dokumen regulasi ${docNumber} diajukan ke KADEPT/KADIV (${approverName}) dengan berkas Word & PDF lengkap.`,
      });

      // Persist binary files in IndexedDB vault so they survive page reload
      if (input.wordFileBase64 && input.wordFileName) {
        void putVaultFile({
          key: buildDocFileVaultKey(newDoc.id, 'draft_word'),
          fileName: input.wordFileName,
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          dataUrl: input.wordFileBase64,
          updatedAt: nowLabel,
        });
      }
      if (input.pdfFileBase64 && input.pdfFileName) {
        const pdfUrl = input.pdfFileBase64.startsWith('data:')
          ? input.pdfFileBase64
          : `data:application/pdf;base64,${input.pdfFileBase64}`;
        void putVaultFile({
          key: buildDocFileVaultKey(newDoc.id, 'draft_pdf'),
          fileName: input.pdfFileName,
          mimeType: 'application/pdf',
          dataUrl: pdfUrl,
          updatedAt: nowLabel,
        });
      }

      const newNotif = !isDraft
        ? makeWorkflowEvent({
            eventType: 'submitted_to_approver',
            doc: newDoc,
            actorName: currentUser.name,
            badgeLabel: 'Diajukan ke Approver',
            title: `Dokumen Diajukan ke Approver: ${newDoc.title}`,
            description: `KANIT Unit ${newDoc.unit} mengajukan ${newDoc.docNumber} ke ${approverName} untuk persetujuan alur kerja.`,
            severity: 'info',
            targetAction: 'approval_queue',
            timestamp: nowLabel,
          })
        : null;

      setState((prev) => ({
        ...prev,
        documents: [newDoc, ...prev.documents],
        auditLogs: [auditEntry, ...prev.auditLogs].slice(0, 300),
        workflowNotifications: newNotif
          ? [newNotif, ...prev.workflowNotifications].slice(0, 80)
          : prev.workflowNotifications,
      }));

      addToast({
        type: 'success',
        title: isDraft ? 'Draft Dokumen Disimpan' : 'Diajukan ke Approver (KADEPT/KADIV)',
        description: `${newDoc.docNumber} — ${newDoc.title}`,
      });

      return { ok: true, doc: newDoc };
    },
    [state.documents, state.users, currentUser, addToast]
  );

  const updateDocument: AppStoreValue['updateDocument'] = useCallback(
    (docId, updates) => {
      if (!currentUser) return;
      const nowLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');
      setState((prev) => {
        const target = prev.documents.find((d) => d.id === docId);
        if (!target) return prev;
        const cleanTitle = updates.title.trim() || target.title;
        const cleanDesc = updates.description.trim() || target.description;
        const cleanExpiry = updates.expiryDate || target.expiryDate;

        const updatedDoc: HospitalDocument = {
          ...target,
          title: cleanTitle,
          description: cleanDesc,
          expiryDate: cleanExpiry,
          history: [
            ...target.history,
            {
              stage: target.stage,
              actorName: currentUser.name,
              actorRole: currentUser.title,
              timestamp: nowLabel,
              note: `Metadata dokumen diperbarui (Judul / Deskripsi / Masa Berlaku hingga ${cleanExpiry}).`,
            },
          ],
        };

        const auditEntry = makeAuditEntry({
          doc: updatedDoc,
          actor: currentUser,
          action: 'edit',
          timestamp: nowLabel,
          details: `Pembaruan informasi dokumen (${updatedDoc.docNumber}): masa berlaku ${cleanExpiry}.`,
        });

        return {
          ...prev,
          documents: prev.documents.map((d) => (d.id === docId ? updatedDoc : d)),
          auditLogs: [auditEntry, ...prev.auditLogs].slice(0, 300),
        };
      });

      addToast({
        type: 'success',
        title: 'Informasi Dokumen Diperbarui',
        description: 'Perubahan tersimpan dan tercatat otomatis pada Document Audit Log.',
      });
    },
    [currentUser, addToast]
  );

  const submitDraftToApprover: AppStoreValue['submitDraftToApprover'] = useCallback(
    (docId, updatedFiles) => {
      if (!currentUser || !canCreateRegulation(currentUser)) {
        addToast({
          type: 'warning',
          title: 'Akses Ditolak',
          description: 'Hanya KANIT unit pemilik yang dapat mengajukan draft ke Approver.',
        });
        return;
      }

      const target = state.documents.find((d) => d.id === docId);
      if (!target || target.unit !== currentUser.unit) return;

      const nextWord = updatedFiles?.wordFileName || target.wordFileName;
      const nextPdf = updatedFiles?.pdfFileName || target.pdfFileName;
      if (!nextWord || !nextPdf) {
        addToast({
          type: 'warning',
          title: 'Pasangan Berkas Wajib Lengkap',
          description: 'Lengkapi berkas Word (.docx) dan PDF (.pdf) sebelum mengajukan ke KADEPT/KADIV.',
        });
        return;
      }

      const guard = validateStageTransition(
        { ...target, wordFileName: nextWord, pdfFileName: nextPdf },
        'approver_review',
        currentUser
      );
      if (!guard.ok) {
        addToast({ type: 'warning', title: 'Transisi Ditolak', description: guard.error });
        return;
      }

      const nowLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');
      if (updatedFiles?.wordFileBase64 && nextWord) {
        void putVaultFile({
          key: buildDocFileVaultKey(docId, 'draft_word'),
          fileName: nextWord,
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          dataUrl: updatedFiles.wordFileBase64,
          updatedAt: nowLabel,
        });
      }
      if (updatedFiles?.pdfFileBase64 && nextPdf) {
        const pdfUrl = updatedFiles.pdfFileBase64.startsWith('data:')
          ? updatedFiles.pdfFileBase64
          : `data:application/pdf;base64,${updatedFiles.pdfFileBase64}`;
        void putVaultFile({
          key: buildDocFileVaultKey(docId, 'draft_pdf'),
          fileName: nextPdf,
          mimeType: 'application/pdf',
          dataUrl: pdfUrl,
          updatedAt: nowLabel,
        });
      }

      setState((prev) => {
        const doc = prev.documents.find((d) => d.id === docId);
        if (!doc) return prev;
        const prevLabel = analyzeDocumentHealth(doc).statusLabel;

        const nextRevisions =
          updatedFiles?.wordFileName || updatedFiles?.pdfFileName
            ? [
                ...doc.fileRevisions,
                {
                  id: `frev-${Date.now()}`,
                  version: doc.version,
                  stageLabel: 'Revisi & Pengajuan Ulang KANIT',
                  wordFileName: nextWord,
                  pdfFileName: nextPdf,
                  uploadedBy: currentUser.name,
                  uploadedAt: nowLabel,
                  note: updatedFiles.note || 'Berkas diperbarui dan diajukan ke Approver.',
                },
              ]
            : doc.fileRevisions;

        const auditEntry = makeAuditEntry({
          doc,
          actor: currentUser,
          action: 'status_change',
          timestamp: nowLabel,
          previousStatus: prevLabel,
          newStatus: 'Menunggu Persetujuan',
          details:
            updatedFiles?.note?.trim() ||
            `KANIT ${doc.unit} mengajukan dokumen ${doc.docNumber} ke KADEPT/KADIV untuk persetujuan alur kerja.`,
        });

        const wfNotif = makeWorkflowEvent({
          eventType: 'submitted_to_approver',
          doc,
          actorName: currentUser.name,
          badgeLabel: 'Diajukan ke Approver',
          title: `Dokumen Diajukan ke Approver: ${doc.title}`,
          description: `KANIT Unit ${doc.unit} mengajukan dokumen ${doc.docNumber} ke ${doc.assignedApproverUnit}.`,
          severity: 'info',
          targetAction: 'approval_queue',
          timestamp: nowLabel,
        });

        return {
          ...prev,
          documents: prev.documents.map((d) =>
            d.id === docId
              ? {
                  ...d,
                  stage: 'approver_review',
                  workflowSubStatus: 'menunggu_persetujuan',
                  wordFileName: nextWord,
                  wordFileBase64: updatedFiles?.wordFileBase64 ?? d.wordFileBase64,
                  pdfFileName: nextPdf,
                  pdfFileBase64: updatedFiles?.pdfFileBase64 ?? d.pdfFileBase64,
                  uploadedPdfBase64: updatedFiles?.pdfFileBase64 ?? d.uploadedPdfBase64,
                  fileName: nextPdf,
                  fileRevisions: nextRevisions,
                  reviewFeedback: undefined,
                  history: [
                    ...d.history,
                    {
                      stage: 'approver_review',
                      actorName: currentUser.name,
                      actorRole: currentUser.title,
                      timestamp: nowLabel,
                      note:
                        updatedFiles?.note?.trim() ||
                        'Diajukan oleh KANIT ke Approver (KADEPT/KADIV) dengan berkas Word & PDF lengkap.',
                    },
                  ],
                }
              : d
          ),
          auditLogs: [auditEntry, ...prev.auditLogs].slice(0, 300),
          workflowNotifications: [wfNotif, ...prev.workflowNotifications].slice(0, 80),
        };
      });

      addToast({
        type: 'success',
        title: 'Diajukan ke KADEPT / KADIV',
        description: 'Dokumen masuk antrean Menunggu Persetujuan Approver unit terkait.',
      });
    },
    [currentUser, state.documents, addToast]
  );

  const submitApproverDecision: AppStoreValue['submitApproverDecision'] = useCallback(
    (docId, approved, note) => {
      if (!currentUser || currentUser.role !== 'approver') {
        addToast({
          type: 'warning',
          title: 'Akses Ditolak',
          description: 'Hanya akun Approver (KADEPT / KADIV) yang dapat memproses persetujuan tahap ini.',
        });
        return;
      }

      const targetDoc = state.documents.find((d) => d.id === docId);
      if (!targetDoc || !canApproveForUnit(currentUser, targetDoc.unit)) {
        addToast({
          type: 'warning',
          title: 'Unit Di Luar Wewenang',
          description: 'Approver hanya dapat menyetujui dokumen pada unit yang menjadi wewenangnya.',
        });
        return;
      }

      const guard = validateStageTransition(
        targetDoc,
        approved ? 'qr_review' : 'draft',
        currentUser
      );
      if (!guard.ok) {
        addToast({ type: 'warning', title: 'Transisi Ditolak', description: guard.error });
        return;
      }

      const nowLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');
      setState((prev) => {
        const doc = prev.documents.find((d) => d.id === docId);
        if (!doc) return prev;

        const auditEntry = makeAuditEntry({
          doc,
          actor: currentUser,
          action: 'approval',
          timestamp: nowLabel,
          previousStatus: 'Menunggu Persetujuan',
          newStatus: approved ? 'Review QR' : 'Perlu Revisi',
          details: approved
            ? `Persetujuan alur kerja KADEPT/KADIV selesai (bukan tanda tangan resmi). Diteruskan ke Departemen QR. Catatan: ${note.trim() || '-'}`
            : `Dikembalikan ke KANIT ${doc.unit} (Perlu Revisi): ${note.trim() || 'Mohon lengkapi substansi prosedur.'}`,
        });

        const approverNotif = makeWorkflowEvent({
          eventType: 'approver_decided',
          doc,
          actorName: currentUser.name,
          badgeLabel: approved ? 'Disetujui Approver' : 'Revisi dari Approver',
          title: approved
            ? `Approver Menyetujui: ${doc.title}`
            : `Approver Mengembalikan Revisi: ${doc.title}`,
          description: approved
            ? `Persetujuan alur kerja KADEPT/KADIV selesai. ${note.trim() || 'Diteruskan ke Departemen QR.'}`
            : `Catatan revisi: ${note.trim() || 'Mohon perbaiki substansi dokumen.'}`,
          severity: approved ? 'info' : 'warning',
          targetAction: 'approval_queue',
          timestamp: nowLabel,
        });

        const enteredQrNotif = approved
          ? makeWorkflowEvent({
              eventType: 'entered_qr_review',
              doc,
              actorName: currentUser.name,
              badgeLabel: 'Masuk Review QR',
              title: `Dokumen Masuk ke Departemen QR: ${doc.title}`,
              description: `Dokumen ${doc.docNumber} (Unit ${doc.unit}) siap ditinjau oleh Admin Departemen QR.`,
              severity: 'info',
              targetAction: 'approval_queue',
              timestamp: nowLabel,
            })
          : null;

        return {
          ...prev,
          documents: prev.documents.map((d) => {
            if (d.id !== docId) return d;
            const commentEntry: ReviewCommentEntry = {
              id: `rc-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              stage: 'approver_review',
              authorId: currentUser.id,
              authorName: currentUser.name,
              authorRole: currentUser.title,
              decision: approved ? 'approved' : 'revision_requested',
              comment:
                note.trim() ||
                (approved
                  ? 'Disetujui oleh Approver (KADEPT/KADIV) dan diteruskan ke Review Departemen QR.'
                  : 'Dikembalikan ke KANIT untuk perbaikan substansi.'),
              timestamp: nowLabel,
            };

            if (approved) {
              return {
                ...d,
                stage: 'qr_review',
                workflowSubStatus: 'review_qr',
                approverWorkflowApproved: true,
                approverWorkflowBy: currentUser.name,
                approverWorkflowAt: nowLabel,
                reviewFeedback: undefined,
                reviewComments: [commentEntry, ...(d.reviewComments ?? [])],
                history: [
                  ...d.history,
                  {
                    stage: 'qr_review',
                    actorName: currentUser.name,
                    actorRole: currentUser.title,
                    timestamp: nowLabel,
                    note: `Disetujui Approver (alur kerja) — diteruskan ke Review Departemen QR. ${note.trim() ? `Catatan: ${note.trim()}` : ''}`,
                  },
                ],
              };
            }
            return {
              ...d,
              stage: 'draft',
              workflowSubStatus: 'perlu_revisi',
              approverWorkflowApproved: false,
              reviewFeedback: {
                returnedBy: 'approver',
                reviewerName: currentUser.name,
                reviewerRole: currentUser.title,
                date: nowLabel,
                targetVersion: d.version,
                note: note.trim() || 'Perlu revisi substansi sebelum diteruskan ke Departemen QR.',
              },
              reviewComments: [commentEntry, ...(d.reviewComments ?? [])],
              history: [
                ...d.history,
                {
                  stage: 'draft',
                  actorName: currentUser.name,
                  actorRole: currentUser.title,
                  timestamp: nowLabel,
                  note: `Dikembalikan ke KANIT (Perlu Revisi): ${note.trim() || 'Perlu perbaikan substansi.'}`,
                },
              ],
            };
          }),
          auditLogs: [auditEntry, ...prev.auditLogs].slice(0, 300),
          workflowNotifications: [
            ...(enteredQrNotif ? [enteredQrNotif] : []),
            approverNotif,
            ...prev.workflowNotifications,
          ].slice(0, 80),
        };
      });

      addToast({
        type: approved ? 'success' : 'warning',
        title: approved ? 'Disetujui & Diteruskan ke Departemen QR' : 'Dikembalikan ke KANIT (Perlu Revisi)',
        description: approved
          ? 'Persetujuan alur kerja KADEPT/KADIV tercatat. Dokumen masuk tahap Review QR.'
          : 'Catatan revisi telah dikirim ke KANIT unit pemilik.',
      });
    },
    [currentUser, state.documents, addToast]
  );

  const approverUpdateDocument: AppStoreValue['approverUpdateDocument'] = useCallback(
    async (docId, payload) => {
      if (!currentUser || (currentUser.role !== 'approver' && currentUser.role !== 'admin_qr')) {
        return { ok: false, error: 'Hanya Approver (KADEPT/KADIV) unit terkait atau Admin QR yang dapat mengedit pada tahap review.' };
      }
      const target = state.documents.find((d) => d.id === docId);
      if (!target) return { ok: false, error: 'Dokumen tidak ditemukan.' };
      if (currentUser.role === 'approver' && !canApproveForUnit(currentUser, target.unit)) {
        return { ok: false, error: `Anda tidak memiliki kewenangan pada Unit ${target.unit}.` };
      }

      const nowLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');
      let nextSpoData = target.spoData;
      let nextWordName = payload.wordFileName || target.wordFileName;
      let nextWordBase64 = payload.wordFileBase64 ?? target.wordFileBase64;
      let nextPdfName = payload.pdfFileName || target.pdfFileName;
      let nextPdfBase64 = payload.pdfFileBase64 ?? target.pdfFileBase64;

      if (target.spoData && payload.spoPatch) {
        nextSpoData = {
          ...target.spoData,
          title: payload.title?.trim() || target.spoData.title,
          ...payload.spoPatch,
        };
        try {
          const [docxBlob, pdfDataUri] = await Promise.all([
            generateSpoDocxBlob(nextSpoData),
            generateSpoPdfDataUri(nextSpoData),
          ]);
          const docxDataUrl = await blobToBase64DataUrl(docxBlob);
          const pdfRaw = pdfDataUri.includes(',') ? pdfDataUri.split(',')[1] : pdfDataUri;
          const slug = sanitizeFileSlug(target.docNumber, nextSpoData.title);
          nextWordName = `${slug}_rev_approver.docx`;
          nextWordBase64 = docxDataUrl;
          nextPdfName = `${slug}_rev_approver.pdf`;
          nextPdfBase64 = pdfRaw;
        } catch {
          // Keep existing binaries if regeneration fails
        }
      }

      if (nextWordBase64 && nextWordName) {
        await putVaultFile({
          key: buildDocFileVaultKey(docId, 'draft_word'),
          fileName: nextWordName,
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          dataUrl: nextWordBase64,
          updatedAt: nowLabel,
        });
      }
      if (nextPdfBase64 && nextPdfName) {
        const pdfUrl = nextPdfBase64.startsWith('data:')
          ? nextPdfBase64
          : `data:application/pdf;base64,${nextPdfBase64}`;
        await putVaultFile({
          key: buildDocFileVaultKey(docId, 'draft_pdf'),
          fileName: nextPdfName,
          mimeType: 'application/pdf',
          dataUrl: pdfUrl,
          updatedAt: nowLabel,
        });
      }

      setState((prev) => {
        const doc = prev.documents.find((d) => d.id === docId);
        if (!doc) return prev;
        const noteText =
          payload.comment.trim() ||
          `Approver (${currentUser.name}) melakukan penyuntingan & koreksi dokumen sebelum persetujuan.`;
        const commentEntry: ReviewCommentEntry = {
          id: `rc-edit-${Date.now()}`,
          stage: doc.stage,
          authorId: currentUser.id,
          authorName: currentUser.name,
          authorRole: currentUser.title,
          decision: 'edited',
          comment: noteText,
          timestamp: nowLabel,
        };
        const auditEntry = makeAuditEntry({
          doc,
          actor: currentUser,
          action: 'edit',
          timestamp: nowLabel,
          previousStatus: 'Menunggu Persetujuan',
          newStatus: 'Diperbarui Approver',
          details: `Approver (${currentUser.name}) menyunting dokumen & menambahkan catatan review: ${noteText}`,
        });

        return {
          ...prev,
          documents: prev.documents.map((d) =>
            d.id === docId
              ? {
                  ...d,
                  title: payload.title?.trim() || d.title,
                  description: payload.description?.trim() || d.description,
                  spoData: nextSpoData ?? d.spoData,
                  wordFileName: nextWordName,
                  wordFileBase64: nextWordBase64,
                  pdfFileName: nextPdfName,
                  pdfFileBase64: nextPdfBase64,
                  uploadedPdfBase64: nextPdfBase64 ?? d.uploadedPdfBase64,
                  approverEditedAt: nowLabel,
                  approverEditedBy: currentUser.name,
                  reviewComments: [commentEntry, ...(d.reviewComments ?? [])],
                  fileRevisions: [
                    ...d.fileRevisions,
                    {
                      id: `frev-app-${Date.now()}`,
                      version: d.version,
                      stageLabel: 'Koreksi / Edit oleh Approver (KADEPT/KADIV)',
                      wordFileName: nextWordName,
                      pdfFileName: nextPdfName,
                      uploadedBy: currentUser.name,
                      uploadedAt: nowLabel,
                      note: noteText,
                    },
                  ],
                  history: [
                    ...d.history,
                    {
                      stage: d.stage,
                      actorName: currentUser.name,
                      actorRole: currentUser.title,
                      timestamp: nowLabel,
                      note: `Penyuntingan Approver: ${noteText}`,
                    },
                  ],
                }
              : d
          ),
          auditLogs: [auditEntry, ...prev.auditLogs].slice(0, 300),
        };
      });

      addToast({
        type: 'success',
        title: 'Koreksi Approver Tersimpan',
        description: 'Perubahan dokumen dan catatan review telah disimpan serta dicatat di Audit Log.',
      });
      return { ok: true };
    },
    [currentUser, state.documents, addToast]
  );

  const updateOfficialSpoMeta: AppStoreValue['updateOfficialSpoMeta'] = useCallback(
    async (docId, payload) => {
      if (!currentUser || currentUser.role !== 'admin_qr') {
        return {
          ok: false,
          error: 'Hanya Admin Departemen QR yang berwenang menetapkan Nomor Dokumen, Nomor Revisi, dan Riwayat Perubahan resmi.',
        };
      }
      const cleanNumber = payload.docNumber.trim();
      if (!cleanNumber) {
        return { ok: false, error: 'Nomor Dokumen resmi tidak boleh kosong.' };
      }

      const target = state.documents.find((d) => d.id === docId);
      if (!target) return { ok: false, error: 'Dokumen tidak ditemukan.' };

      const nowLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');
      const extractedSeq = extractSequenceFromDocNumber(cleanNumber) ?? target.sequenceNumber;
      const nextRevNum =
        payload.revisionNumber?.trim() || target.spoData?.revisionNumber || '00';
      const nextRevHistory = payload.revisionHistory ?? target.spoData?.revisionHistory ?? [];

      let nextSpoData: SpoDocumentData | undefined = target.spoData
        ? {
            ...target.spoData,
            docNumber: cleanNumber,
            revisionNumber: nextRevNum,
            revisionHistory: nextRevHistory.map((row) => ({
              ...row,
              docNumber: row.docNumber.trim() || cleanNumber,
            })),
          }
        : undefined;

      let nextWordName = target.wordFileName;
      let nextWordBase64 = target.wordFileBase64;
      let nextPdfName = target.pdfFileName;
      let nextPdfBase64 = target.pdfFileBase64;

      if (nextSpoData) {
        try {
          const [docxBlob, pdfDataUri] = await Promise.all([
            generateSpoDocxBlob(nextSpoData),
            generateSpoPdfDataUri(nextSpoData),
          ]);
          const docxDataUrl = await blobToBase64DataUrl(docxBlob);
          const pdfRaw = pdfDataUri.includes(',') ? pdfDataUri.split(',')[1] : pdfDataUri;
          const slug = sanitizeFileSlug(cleanNumber, nextSpoData.title);
          nextWordName = `${slug}.docx`;
          nextWordBase64 = docxDataUrl;
          nextPdfName = `${slug}.pdf`;
          nextPdfBase64 = pdfRaw;

          await putVaultFile({
            key: buildDocFileVaultKey(docId, 'draft_word'),
            fileName: nextWordName,
            mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            dataUrl: docxDataUrl,
            updatedAt: nowLabel,
          });
          await putVaultFile({
            key: buildDocFileVaultKey(docId, 'draft_pdf'),
            fileName: nextPdfName,
            mimeType: 'application/pdf',
            dataUrl: pdfDataUri,
            updatedAt: nowLabel,
          });
        } catch {
          // Keep metadata updated even if binary rebuild skips
        }
      }

      setState((prev) => {
        const doc = prev.documents.find((d) => d.id === docId);
        if (!doc) return prev;
        const auditEntry = makeAuditEntry({
          doc: { ...doc, docNumber: cleanNumber },
          actor: currentUser,
          action: 'edit',
          timestamp: nowLabel,
          previousStatus: doc.docNumber,
          newStatus: cleanNumber,
          details: `Admin QR menetapkan Nomor Dokumen resmi "${cleanNumber}", Nomor Revisi "${nextRevNum}", dan memperbarui Tabel Riwayat Perubahan (${nextRevHistory.length} baris).`,
        });

        return {
          ...prev,
          documents: prev.documents.map((d) =>
            d.id === docId
              ? {
                  ...d,
                  docNumber: cleanNumber,
                  sequenceNumber: extractedSeq,
                  spoData: nextSpoData,
                  wordFileName: nextWordName,
                  wordFileBase64: nextWordBase64,
                  pdfFileName: nextPdfName,
                  pdfFileBase64: nextPdfBase64,
                  uploadedPdfBase64: d.signedPdfBase64 ? d.uploadedPdfBase64 : nextPdfBase64 ?? d.uploadedPdfBase64,
                  history: [
                    ...d.history,
                    {
                      stage: d.stage,
                      actorName: currentUser.name,
                      actorRole: currentUser.title,
                      timestamp: nowLabel,
                      note: `Admin QR memperbarui Nomor Dokumen menjadi ${cleanNumber} (Rev. ${nextRevNum}) & Riwayat Perubahan.`,
                    },
                  ],
                }
              : d
          ),
          auditLogs: [auditEntry, ...prev.auditLogs].slice(0, 300),
        };
      });

      addToast({
        type: 'success',
        title: 'Penomoran & Riwayat Perubahan Diperbarui',
        description: `Nomor resmi ${cleanNumber} (Revisi ${nextRevNum}) telah disimpan & berkas SPO disinkronkan.`,
      });
      return { ok: true };
    },
    [currentUser, state.documents, addToast]
  );

  const submitQrReview: AppStoreValue['submitQrReview'] = useCallback(
    (docId, approved, note) => {
      if (!currentUser || currentUser.role !== 'admin_qr') {
        addToast({
          type: 'warning',
          title: 'Khusus Admin QR',
          description: 'Hanya Departemen Quality & Risk (Admin QR) yang dapat memproses Review QR.',
        });
        return;
      }

      const targetCheck = state.documents.find((d) => d.id === docId);
      if (!targetCheck) return;
      const guard = validateStageTransition(
        targetCheck,
        approved ? 'ready_to_print' : 'draft',
        currentUser
      );
      if (!guard.ok) {
        addToast({ type: 'warning', title: 'Transisi Ditolak', description: guard.error });
        return;
      }

      const nowLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');
      setState((prev) => {
        const target = prev.documents.find((d) => d.id === docId);
        if (!target) return prev;

        const auditEntry = makeAuditEntry({
          doc: target,
          actor: currentUser,
          action: 'review',
          timestamp: nowLabel,
          previousStatus: 'Review QR',
          newStatus: approved ? 'Disetujui QR – Siap Dicetak' : 'Revisi QR',
          details: approved
            ? `Review QR selesai. Status ditetapkan "Disetujui QR – Siap Dicetak" dan dikembalikan otomatis ke KANIT Unit ${target.unit} untuk pencetakan & tanda tangan manual. ${note.trim() ? `Catatan: ${note.trim()}` : ''}`
            : `Dikembalikan ke KANIT Unit ${target.unit} (Revisi QR): ${note.trim() || 'Perlu penyesuaian format & standar MHKN.'}`,
        });

        const qrDecisionNotif = makeWorkflowEvent({
          eventType: 'qr_reviewed',
          doc: target,
          actorName: currentUser.name,
          badgeLabel: approved ? 'Disetujui Review QR' : 'Dikembalikan Revisi QR',
          title: approved
            ? `QR Menyetujui Dokumen: ${target.title}`
            : `QR Mengembalikan untuk Revisi: ${target.title}`,
          description: approved
            ? `Review Departemen QR lolos untuk ${target.docNumber}. ${note.trim() || ''}`
            : `Catatan revisi QR: ${note.trim() || 'Perlu perbaikan format & standar MHKN.'}`,
          severity: approved ? 'info' : 'warning',
          targetAction: 'approval_queue',
          timestamp: nowLabel,
        });

        const readyToPrintNotif = approved
          ? makeWorkflowEvent({
              eventType: 'ready_to_print',
              doc: target,
              actorName: currentUser.name,
              badgeLabel: 'Siap Dicetak (TTD Manual)',
              title: `Dokumen Siap Dicetak: ${target.title}`,
              description: `KANIT Unit ${target.unit} dapat mengunduh Word & PDF, mencetak untuk TTD manual (KANIT, KADEPT/KADIV, DIREKTUR), lalu mengunggah hasil scan PDF.`,
              severity: 'info',
              targetAction: 'approval_queue',
              timestamp: nowLabel,
            })
          : null;

        return {
          ...prev,
          documents: prev.documents.map((doc) => {
            if (doc.id !== docId) return doc;
            const qrCommentEntry: ReviewCommentEntry = {
              id: `rc-qr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              stage: 'qr_review',
              authorId: currentUser.id,
              authorName: currentUser.name,
              authorRole: currentUser.title,
              decision: approved ? 'approved' : 'revision_requested',
              comment:
                note.trim() ||
                (approved
                  ? 'Lolos Review QR — siap dicetak dan ditandatangani manual (KANIT, KADEPT/KADIV, DIREKTUR).'
                  : 'Perlu penyesuaian format & standar pengendalian dokumen QR.'),
              timestamp: nowLabel,
            };
            if (approved) {
              return {
                ...doc,
                stage: 'ready_to_print',
                workflowSubStatus: 'disetujui_qr_siap_cetak',
                qrReviewedBy: currentUser.name,
                qrReviewedAt: nowLabel,
                qrReviewNote:
                  note.trim() ||
                  'Dokumen lolos Review QR. Silakan unduh Word & PDF, cetak untuk tanda tangan manual (KANIT, KADEPT/KADIV, DIREKTUR), lalu unggah hasil scan PDF bertanda tangan.',
                reviewFeedback: undefined,
                reviewComments: [qrCommentEntry, ...(doc.reviewComments ?? [])],
                manualSignatures: {
                  kanit: { ...doc.manualSignatures.kanit, status: 'menunggu_ttd' },
                  kadeptKadiv: { ...doc.manualSignatures.kadeptKadiv, status: 'menunggu_ttd' },
                  direktur: { ...doc.manualSignatures.direktur, status: 'menunggu_ttd' },
                },
                fileRevisions: [
                  ...doc.fileRevisions,
                  {
                    id: `frev-qr-${Date.now()}`,
                    version: doc.version,
                    stageLabel: 'Final Review QR (Siap Dicetak)',
                    wordFileName: doc.wordFileName,
                    pdfFileName: doc.pdfFileName,
                    uploadedBy: currentUser.name,
                    uploadedAt: nowLabel,
                    note: 'Disetujui QR – Siap Dicetak dan dikembalikan otomatis ke KANIT pemilik.',
                  },
                ],
                history: [
                  ...doc.history,
                  {
                    stage: 'ready_to_print',
                    actorName: currentUser.name,
                    actorRole: currentUser.title,
                    timestamp: nowLabel,
                    note: `Status: Disetujui QR – Siap Dicetak. Dikembalikan otomatis ke KANIT ${doc.unit} untuk proses TTD manual. ${note.trim() ? `Catatan: ${note.trim()}` : ''}`,
                  },
                ],
              };
            }
            return {
              ...doc,
              stage: 'draft',
              workflowSubStatus: 'revisi_qr',
              qrReviewedBy: currentUser.name,
              qrReviewedAt: nowLabel,
              reviewFeedback: {
                returnedBy: 'qr',
                reviewerName: currentUser.name,
                reviewerRole: currentUser.title,
                date: nowLabel,
                targetVersion: doc.version,
                note: note.trim() || 'Perlu perbaikan sesuai standar pengendalian dokumen QR.',
              },
              reviewComments: [qrCommentEntry, ...(doc.reviewComments ?? [])],
              history: [
                ...doc.history,
                {
                  stage: 'draft',
                  actorName: currentUser.name,
                  actorRole: currentUser.title,
                  timestamp: nowLabel,
                  note: `Revisi QR — dikembalikan ke KANIT ${doc.unit}: ${note.trim() || 'Perlu perbaikan format.'}`,
                },
              ],
            };
          }),
          auditLogs: [auditEntry, ...prev.auditLogs].slice(0, 300),
          workflowNotifications: [
            ...(readyToPrintNotif ? [readyToPrintNotif] : []),
            qrDecisionNotif,
            ...prev.workflowNotifications,
          ].slice(0, 80),
        };
      });

      addToast({
        type: approved ? 'success' : 'warning',
        title: approved ? 'Disetujui QR – Siap Dicetak' : 'Dikembalikan ke Unit (Revisi QR)',
        description: approved
          ? 'Hasil review otomatis dikembalikan ke KANIT unit pemilik & notifikasi cetak telah dikirim.'
          : 'Catatan koreksi QR telah dikirim kembali ke KANIT unit pemilik.',
      });
    },
    [currentUser, addToast]
  );

  const uploadSignedPackage: AppStoreValue['uploadSignedPackage'] = useCallback(
    (docId, payload) => {
      if (!currentUser || !canCreateRegulation(currentUser)) {
        addToast({
          type: 'warning',
          title: 'Khusus KANIT Pemilik',
          description: 'Hanya KANIT unit pemilik yang dapat mengunggah berkas hasil tanda tangan manual.',
        });
        return;
      }

      const target = state.documents.find((d) => d.id === docId);
      if (!target || target.unit !== currentUser.unit) {
        addToast({
          type: 'warning',
          title: 'Unit Tidak Sesuai',
          description: 'Anda hanya dapat mengunggah berkas bertanda tangan untuk dokumen unit Anda sendiri.',
        });
        return;
      }

      const resolvedWordFileName = (
        payload.finalWordFileName?.trim() ||
        target.wordFileName ||
        ''
      ).trim();

      if (!payload.signedPdfFileName.trim()) {
        addToast({
          type: 'warning',
          title: 'Scan PDF Belum Dipilih',
          description:
            'Wajib mengunggah berkas PDF hasil scan dokumen yang telah ditandatangani manual (KANIT, KADEPT/KADIV, DIREKTUR).',
        });
        return;
      }

      if (!resolvedWordFileName) {
        addToast({
          type: 'warning',
          title: 'Berkas Word Final Belum Ada',
          description: 'Lampirkan berkas Word final (.docx) apabila belum tersimpan dari tahap Review QR.',
        });
        return;
      }

      const guard = validateStageTransition(target, 'pending_verification', currentUser);
      if (!guard.ok) {
        addToast({ type: 'warning', title: 'Transisi Ditolak', description: guard.error });
        return;
      }

      const nowLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');
      if (payload.signedPdfBase64) {
        const pdfUrl = payload.signedPdfBase64.startsWith('data:')
          ? payload.signedPdfBase64
          : `data:application/pdf;base64,${payload.signedPdfBase64}`;
        void putVaultFile({
          key: buildDocFileVaultKey(docId, 'signed_pdf'),
          fileName: payload.signedPdfFileName,
          mimeType: 'application/pdf',
          dataUrl: pdfUrl,
          updatedAt: nowLabel,
        });
      }
      const resolvedWordBase64 = payload.finalWordBase64 ?? target.wordFileBase64;
      if (resolvedWordBase64) {
        void putVaultFile({
          key: buildDocFileVaultKey(docId, 'final_word'),
          fileName: resolvedWordFileName,
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          dataUrl: resolvedWordBase64,
          updatedAt: nowLabel,
        });
      }

      setState((prev) => {
        const doc = prev.documents.find((d) => d.id === docId);
        if (!doc) return prev;

        const auditEntry = makeAuditEntry({
          doc,
          actor: currentUser,
          action: 'status_change',
          timestamp: nowLabel,
          previousStatus: 'Disetujui QR – Siap Dicetak',
          newStatus: 'Menunggu Verifikasi Dokumen Bertanda Tangan',
          details: `KANIT ${doc.unit} mengunggah Scan PDF bertanda tangan manual (${payload.signedPdfFileName}) dengan Word final (${resolvedWordFileName}).`,
        });

        const signedNotif = makeWorkflowEvent({
          eventType: 'signed_uploaded',
          doc,
          actorName: currentUser.name,
          badgeLabel: 'Dokumen Bertanda Tangan Diunggah',
          title: `Dokumen Bertanda Tangan Diunggah: ${doc.title}`,
          description: `KANIT Unit ${doc.unit} mengunggah Scan PDF bertanda tangan (${payload.signedPdfFileName}) dan Word final (${resolvedWordFileName}). Siap diverifikasi QR.`,
          severity: 'warning',
          targetAction: 'approval_queue',
          timestamp: nowLabel,
        });

        return {
          ...prev,
          documents: prev.documents.map((d) =>
            d.id === docId
              ? {
                  ...d,
                  stage: 'pending_verification',
                  workflowSubStatus: 'menunggu_verifikasi_ttd',
                  signedPdfFileName: payload.signedPdfFileName,
                  signedPdfBase64: payload.signedPdfBase64 ?? d.signedPdfBase64,
                  uploadedPdfBase64: payload.signedPdfBase64 ?? d.uploadedPdfBase64,
                  finalWordFileName: resolvedWordFileName,
                  finalWordBase64: resolvedWordBase64 ?? d.finalWordBase64,
                  preCcPdfFileName: payload.signedPdfFileName,
                  preCcWordFileName: resolvedWordFileName,
                  fileName: payload.signedPdfFileName,
                  fileType: 'PDF',
                  signedPackageUploadedAt: nowLabel,
                  signedPackageUploadedBy: currentUser.name,
                  fileRevisions: [
                    ...d.fileRevisions,
                    {
                      id: `frev-signed-${Date.now()}`,
                      version: d.version,
                      stageLabel: 'Scan PDF Bertanda Tangan Manual + Word Final (Sebelum CC)',
                      wordFileName: resolvedWordFileName,
                      pdfFileName: payload.signedPdfFileName,
                      isSignedScan: true,
                      ccStage: 'pre_cc',
                      uploadedBy: currentUser.name,
                      uploadedAt: nowLabel,
                      note:
                        payload.note?.trim() ||
                        'Dokumen cetak telah ditandatangani manual oleh KANIT, KADEPT/KADIV, dan DIREKTUR lalu dipindai.',
                    },
                  ],
                  history: [
                    ...d.history,
                    {
                      stage: 'pending_verification',
                      actorName: currentUser.name,
                      actorRole: currentUser.title,
                      timestamp: nowLabel,
                      note: `Mengunggah Scan PDF bertanda tangan manual (${payload.signedPdfFileName}) & Word final (${payload.finalWordFileName}). Menunggu verifikasi Admin QR.`,
                    },
                  ],
                }
              : d
          ),
          auditLogs: [auditEntry, ...prev.auditLogs].slice(0, 300),
          workflowNotifications: [signedNotif, ...prev.workflowNotifications].slice(0, 80),
        };
      });

      addToast({
        type: 'success',
        title: 'Menunggu Verifikasi Dokumen Bertanda Tangan',
        description: 'Scan PDF bertanda tangan manual & Word final terkirim ke Admin QR untuk verifikasi akhir.',
      });
    },
    [currentUser, state.documents, addToast]
  );

  const updateManualSignatureStatus: AppStoreValue['updateManualSignatureStatus'] = useCallback(
    (docId, signerKey, status) => {
      if (!currentUser || currentUser.role !== 'admin_qr') {
        addToast({
          type: 'warning',
          title: 'Khusus Admin QR',
          description: 'Status tanda tangan manual hanya dapat dikonfirmasi oleh Admin QR setelah memeriksa scan PDF.',
        });
        return;
      }

      const target = state.documents.find((d) => d.id === docId);
      if (!target) return;

      if (status === 'sudah_ditandatangani' && !target.signedPdfFileName) {
        addToast({
          type: 'warning',
          title: 'Scan PDF Bertanda Tangan Belum Ada',
          description:
            'Status "Sudah Ditandatangani" baru boleh dikonfirmasi setelah dokumen PDF hasil scan bertanda tangan manual diunggah.',
        });
        return;
      }

      const nowLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');
      setState((prev) => ({
        ...prev,
        documents: prev.documents.map((doc) => {
          if (doc.id !== docId) return doc;
          const prevRec = doc.manualSignatures[signerKey];
          const updatedBundle = {
            ...doc.manualSignatures,
            [signerKey]: {
              ...prevRec,
              status,
              verifiedBy: status === 'sudah_ditandatangani' ? currentUser.name : undefined,
              verifiedAt: status === 'sudah_ditandatangani' ? nowLabel : undefined,
            },
          };
          const allVerified = areAllManualSignaturesVerified(updatedBundle);
          return {
            ...doc,
            manualSignatures: updatedBundle,
            qrVerifiedAt: allVerified ? nowLabel : undefined,
            qrVerifiedBy: allVerified ? currentUser.name : undefined,
          };
        }),
      }));
    },
    [currentUser, state.documents, addToast]
  );

  const uploadOfficialCcAsset: AppStoreValue['uploadOfficialCcAsset'] = useCallback(
    async (file) => {
      if (!currentUser || currentUser.role !== 'admin_qr') {
        return {
          ok: false,
          error: 'Hanya Admin Departemen QR yang berwenang mengunggah gambar referensi CC resmi.',
        };
      }
      const lower = file.name.toLowerCase();
      const isPng = file.type === 'image/png' || lower.endsWith('.png');
      const isJpg = file.type === 'image/jpeg' || lower.endsWith('.jpg') || lower.endsWith('.jpeg');
      if (!isPng && !isJpg) {
        const error = 'Gambar referensi CC wajib berformat PNG atau JPG/JPEG.';
        addToast({ type: 'warning', title: 'Format Aset CC Tidak Sesuai', description: error });
        return { ok: false, error };
      }
      if (file.size > 4_000_000) {
        const error = 'Ukuran gambar CC terlalu besar (maksimal 4 MB).';
        addToast({ type: 'warning', title: 'Ukuran Terlalu Besar', description: error });
        return { ok: false, error };
      }

      const mimeType: 'image/png' | 'image/jpeg' = isJpg ? 'image/jpeg' : 'image/png';
      const arrayBuf = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      const dims = readImageDimensionsFromBytes(bytes, mimeType);
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          typeof reader.result === 'string'
            ? resolve(reader.result)
            : reject(new Error('Gagal membaca gambar CC.'));
        reader.onerror = () => reject(new Error('Gagal membaca gambar CC.'));
        reader.readAsDataURL(file);
      });

      const nowLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');
      await saveOfficialCcAsset({
        fileName: file.name,
        mimeType,
        dataUrl,
        width: dims.width,
        height: dims.height,
        updatedAt: nowLabel,
      });

      setOfficialCcAsset({
        fileName: file.name,
        mimeType,
        width: dims.width,
        height: dims.height,
        source: 'uploaded_slot',
        uploadedAt: nowLabel,
        bytes,
        dataUrl,
      });

      addToast({
        type: 'success',
        title: 'Aset Gambar CC Resmi Tersimpan',
        description: `${file.name} (${dims.width}×${dims.height} px) siap dipasang pada dokumen Word & PDF sesuai proporsi asli.`,
      });
      return { ok: true };
    },
    [currentUser, addToast]
  );

  const removeOfficialCcAsset: AppStoreValue['removeOfficialCcAsset'] = useCallback(async () => {
    await clearOfficialCcAssetFromVault();
    const reloaded = await loadOfficialCcAsset();
    setOfficialCcAsset(reloaded);
    addToast({
      type: 'info',
      title: 'Slot Gambar CC Diperbarui',
      description: reloaded
        ? 'Menggunakan berkas gambar CC bawaan proyek.'
        : 'Slot aset gambar CC dikosongkan. Unggah gambar CC resmi sebelum memproses CC.',
    });
  }, [addToast]);

  const resolveDocBinary: AppStoreValue['resolveDocBinary'] = useCallback(async (docId, slot) => {
    const rec = await getVaultFile(buildDocFileVaultKey(docId, slot));
    return rec?.dataUrl ?? null;
  }, []);

  const applyControlCopyStamp: AppStoreValue['applyControlCopyStamp'] = useCallback(
    async (docId, payload) => {
      if (!currentUser || currentUser.role !== 'admin_qr') {
        return { ok: false, error: 'Hanya Admin QR yang berwenang menjalankan proses Control Copy (CC).' };
      }

      const target = state.documents.find((d) => d.id === docId);
      if (!target) return { ok: false, error: 'Dokumen tidak ditemukan.' };

      const hasWordFinal = Boolean((target.finalWordFileName ?? target.wordFileName)?.trim());
      const hasSignedPdf = Boolean(target.signedPdfFileName?.trim());
      if (!hasWordFinal || !hasSignedPdf) {
        const error =
          'Proses CC hanya dapat dijalankan setelah Scan PDF bertanda tangan manual dan berkas Word final (.docx) lengkap.';
        addToast({ type: 'warning', title: 'Berkas Pengesahan Belum Lengkap', description: error });
        return { ok: false, error };
      }

      if (!areAllManualSignaturesVerified(target.manualSignatures)) {
        const error =
          'Verifikasi ketiga tanda tangan manual (KANIT, KADEPT/KADIV, DIREKTUR) menjadi "Sudah Ditandatangani" terlebih dahulu sebelum memasang CC.';
        addToast({ type: 'warning', title: 'Pengesahan Belum Lengkap', description: error });
        return { ok: false, error };
      }

      if (!officialCcAsset) {
        const error =
          'Gambar referensi CC resmi belum tersedia. Unggah berkas gambar CC resmi (PNG/JPG) pada Slot Aset CC di atas terlebih dahulu.';
        addToast({ type: 'warning', title: 'Gambar CC Referensi Belum Tersedia', description: error });
        return { ok: false, error };
      }

      try {
        // Hydrate signed PDF / final Word from IndexedDB vault if not in memory
        const vaultedSignedPdf =
          target.signedPdfBase64 ||
          (await getVaultFile(buildDocFileVaultKey(docId, 'signed_pdf')))?.dataUrl ||
          (await getVaultFile(buildDocFileVaultKey(docId, 'draft_pdf')))?.dataUrl;
        const vaultedFinalWord =
          target.finalWordBase64 ||
          (await getVaultFile(buildDocFileVaultKey(docId, 'final_word')))?.dataUrl ||
          (await getVaultFile(buildDocFileVaultKey(docId, 'draft_word')))?.dataUrl;

        const hydratedTarget: HospitalDocument = {
          ...target,
          signedPdfBase64: vaultedSignedPdf ?? target.signedPdfBase64,
          finalWordBase64: vaultedFinalWord ?? target.finalWordBase64,
        };

        const result = await processOfficialCcForDocument(hydratedTarget, officialCcAsset);
        const nowLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');
        const stampCode =
          payload.controlCopyStampCode.trim() ||
          `CC-QR-${new Date().getFullYear()}-${String(target.sequenceNumber).padStart(3, '0')}`;
        const ccList = payload.ccUnits.length > 0 ? payload.ccUnits : target.ccUnits;
        const prePdfName = target.signedPdfFileName || target.pdfFileName || `${target.docNumber}.pdf`;
        const preWordName = target.finalWordFileName || target.wordFileName || `${target.docNumber}.docx`;

        // Persist Pre-CC and Post-CC binaries in IndexedDB Vault
        await putVaultFile({
          key: buildDocFileVaultKey(docId, 'pre_cc_pdf'),
          fileName: prePdfName,
          mimeType: 'application/pdf',
          dataUrl: result.preCcPdfDataUrl,
          updatedAt: nowLabel,
        });
        if (result.preCcWordDataUrl) {
          await putVaultFile({
            key: buildDocFileVaultKey(docId, 'pre_cc_word'),
            fileName: preWordName,
            mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            dataUrl: result.preCcWordDataUrl,
            updatedAt: nowLabel,
          });
        }
        await putVaultFile({
          key: buildDocFileVaultKey(docId, 'post_cc_pdf'),
          fileName: result.postCcPdfFileName,
          mimeType: 'application/pdf',
          dataUrl: result.postCcPdfDataUrl,
          updatedAt: nowLabel,
        });
        await putVaultFile({
          key: buildDocFileVaultKey(docId, 'post_cc_word'),
          fileName: result.postCcWordFileName,
          mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          dataUrl: result.postCcWordDataUrl,
          updatedAt: nowLabel,
        });

        setState((prev) => {
          const doc = prev.documents.find((d) => d.id === docId);
          if (!doc) return prev;

          const auditEntry = makeAuditEntry({
            doc,
            actor: currentUser,
            action: 'status_change',
            timestamp: nowLabel,
            previousStatus: 'Menunggu Proses CC',
            newStatus: `CC Selesai (${stampCode})`,
            details: `Stempel CC resmi (${officialCcAsset.fileName}, kode ${stampCode}) dipasang di kanan bawah berkas Word editable (${result.postCcWordFileName}) dan PDF (${result.postCcPdfFileName}). Versi sebelum CC tetap tersimpan. Dokumen belum dirilis hingga UMAN tercatat.`,
          });

          const ccNotif = makeWorkflowEvent({
            eventType: 'cc_completed',
            doc,
            actorName: currentUser.name,
            badgeLabel: 'Dokumen Selesai CC',
            title: `Proses CC Selesai: ${doc.title}`,
            description: `Control Copy (${stampCode}) terpasang pada Word editable & PDF. Lanjutkan Input/Upload UMAN untuk melengkapi syarat rilis.`,
            severity: 'info',
            targetAction: 'approval_queue',
            timestamp: nowLabel,
          });

          return {
            ...prev,
            documents: prev.documents.map((d) =>
              d.id === docId
                ? {
                    ...d,
                    qrVerifiedAt: d.qrVerifiedAt ?? nowLabel,
                    qrVerifiedBy: d.qrVerifiedBy ?? currentUser.name,
                    ccCompleted: true,
                    ccAppliedAt: nowLabel,
                    ccAppliedBy: currentUser.name,
                    ccAssetFileName: officialCcAsset.fileName,
                    controlCopyStampCode: stampCode,
                    ccUnits: ccList,
                    preCcWordFileName: preWordName,
                    preCcPdfFileName: prePdfName,
                    postCcWordFileName: result.postCcWordFileName,
                    postCcWordBase64: result.postCcWordDataUrl,
                    postCcPdfFileName: result.postCcPdfFileName,
                    postCcPdfBase64: result.postCcPdfDataUrl,
                    fileRevisions: [
                      ...d.fileRevisions,
                      {
                        id: `frev-cc-${Date.now()}`,
                        version: d.version,
                        stageLabel: `Hasil Proses CC Resmi (${stampCode}) — Word Editable & PDF`,
                        wordFileName: result.postCcWordFileName,
                        pdfFileName: result.postCcPdfFileName,
                        isSignedScan: true,
                        ccStage: 'post_cc',
                        uploadedBy: currentUser.name,
                        uploadedAt: nowLabel,
                        note: `Menggunakan aset CC resmi "${officialCcAsset.fileName}" pada posisi kanan bawah (proporsi asli). Versi sebelum CC (${preWordName} & ${prePdfName}) tetap tersimpan.`,
                      },
                    ],
                    history: [
                      ...d.history,
                      {
                        stage: d.stage,
                        actorName: currentUser.name,
                        actorRole: currentUser.title,
                        timestamp: nowLabel,
                        note: `Proses CC resmi (${stampCode}) selesai pada berkas Word editable & PDF. Menunggu kelengkapan UMAN sebelum rilis final.`,
                      },
                    ],
                  }
                : d
            ),
            auditLogs: [auditEntry, ...prev.auditLogs].slice(0, 300),
            workflowNotifications: [ccNotif, ...prev.workflowNotifications].slice(0, 80),
          };
        });

        addToast({
          type: 'success',
          title: 'Proses CC Berhasil pada Word & PDF',
          description: `Versi sebelum CC & sesudah CC (${stampCode}) tersimpan. Lengkapi Input/Upload UMAN untuk merilis dokumen.`,
        });
        return { ok: true };
      } catch (err) {
        const error = err instanceof Error ? err.message : 'Gagal memproses stempel CC pada berkas.';
        addToast({ type: 'error', title: 'Gagal Proses CC', description: error });
        return { ok: false, error };
      }
    },
    [currentUser, state.documents, officialCcAsset, addToast]
  );

  const verifyAndReleaseDocument: AppStoreValue['verifyAndReleaseDocument'] = useCallback(
    (docId, payload) => {
      if (!currentUser || currentUser.role !== 'admin_qr') {
        return { ok: false, error: 'Hanya Admin QR yang berwenang memverifikasi dan merilis dokumen.' };
      }

      const target = state.documents.find((d) => d.id === docId);
      if (!target) return { ok: false, error: 'Dokumen tidak ditemukan.' };

      const stageGuard = validateStageTransition(target, 'evaluation', currentUser);
      if (!stageGuard.ok) {
        addToast({ type: 'warning', title: 'Rilis Diblokir', description: stageGuard.error });
        return { ok: false, error: stageGuard.error };
      }

      const linkedUmand = state.umands.find(
        (u) =>
          (u.id === (payload.linkedUmandId || target.linkedUmandId) || u.relatedDocId === target.id) &&
          !u.cancelledAt
      );

      const gate = canFinalizeDocumentRelease(
        {
          ...target,
          linkedUmandId: payload.linkedUmandId || target.linkedUmandId || linkedUmand?.id,
        },
        linkedUmand
      );
      if (!gate.ok) {
        const error = gate.missing.join(' ');
        addToast({ type: 'warning', title: 'Syarat Rilis Belum Lengkap', description: error });
        return { ok: false, error };
      }

      const nowLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');
      const ccList = payload.ccUnits.length > 0 ? payload.ccUnits : target.ccUnits;
      const stamp =
        payload.controlCopyStampCode.trim() ||
        target.controlCopyStampCode ||
        `CC-QR-${new Date().getFullYear()}-${String(target.sequenceNumber).padStart(3, '0')}`;

      setState((prev) => {
        const doc = prev.documents.find((d) => d.id === docId);
        if (!doc) return prev;

        const auditEntry = makeAuditEntry({
          doc,
          actor: currentUser,
          action: 'release',
          timestamp: nowLabel,
          previousStatus: 'Menunggu Verifikasi Dokumen Bertanda Tangan',
          newStatus: 'Berlaku (Aktif)',
          details: `Admin QR menyelesaikan seluruh tahapan (3 TTD manual terverifikasi, CC resmi ${stamp} pada Word & PDF, dan UMAN tercatat) lalu merilis dokumen ke unit: ${ccList.join(', ')}.`,
        });

        const releaseNotif = makeWorkflowEvent({
          eventType: 'document_released',
          doc,
          actorName: currentUser.name,
          badgeLabel: 'Dokumen Rilis Resmi',
          title: `Dokumen Berhasil Dirilis: ${doc.title}`,
          description: `${doc.docNumber} (${stamp}) resmi rilis & berlaku aktif untuk seluruh unit terkait.`,
          severity: 'info',
          targetAction: 'document_detail',
          timestamp: nowLabel,
        });

        return {
          ...prev,
          documents: prev.documents.map((d) =>
            d.id === docId
              ? {
                  ...d,
                  stage: 'evaluation',
                  workflowSubStatus: 'rilis',
                  distributed: true,
                  controlCopyStampCode: stamp,
                  ccUnits: ccList,
                  distributedAt: d.ccAppliedAt || nowLabel,
                  socialized: true,
                  linkedUmandId: payload.linkedUmandId || d.linkedUmandId || linkedUmand?.id,
                  socializedAt: d.socializedAt || nowLabel,
                  socializedBy: d.socializedBy || linkedUmand?.submittedBy || currentUser.name,
                  releasedAt: nowLabel,
                  releasedBy: currentUser.name,
                  lastReviewedAt: nowLabel.slice(0, 10),
                  fileName: d.postCcPdfFileName || d.signedPdfFileName || d.fileName,
                  uploadedPdfBase64: d.postCcPdfBase64 || d.signedPdfBase64 || d.uploadedPdfBase64,
                  history: [
                    ...d.history,
                    {
                      stage: 'evaluation',
                      actorName: currentUser.name,
                      actorRole: currentUser.title,
                      timestamp: nowLabel,
                      note: `Verifikasi 3 TTD manual, proses CC resmi (${stamp}), dan catatan Portal UMAN selesai. Dokumen resmi RILIS & BERLAKU AKTIF.`,
                    },
                  ],
                }
              : d
          ),
          auditLogs: [auditEntry, ...prev.auditLogs].slice(0, 300),
          workflowNotifications: [releaseNotif, ...prev.workflowNotifications].slice(0, 80),
        };
      });

      addToast({
        type: 'success',
        title: 'Dokumen Resmi Rilis & Berlaku Aktif',
        description: `Stempel Control Copy ${stamp} & bukti UMAN terverifikasi. Dokumen dapat diakses seluruh unit.`,
      });

      return { ok: true };
    },
    [currentUser, state.documents, state.umands, addToast]
  );

  const recordDocumentAccess = useCallback(
    (docId: string, action: 'view' | 'preview' | 'download') => {
      if (!currentUser) return;
      const nowLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');
      setState((prev) => {
        const target = prev.documents.find((d) => d.id === docId);
        if (!target) return prev;

        const controlCopyAction: 'view' | 'download' = action === 'download' ? 'download' : 'view';
        const auditDetails =
          action === 'download'
            ? `Mengunduh berkas dokumen ${target.docNumber} (${target.version}).`
            : action === 'preview'
            ? `Membuka pratinjau PDF in-browser untuk ${target.docNumber} (${target.signedPdfFileName || target.pdfFileName || target.fileName}).`
            : `Membuka detail dokumen ${target.docNumber} pada direktori Unit ${target.unit}.`;

        const auditEntry = makeAuditEntry({
          doc: target,
          actor: currentUser,
          action,
          timestamp: nowLabel,
          details: auditDetails,
        });

        return {
          ...prev,
          documents: prev.documents.map((doc) => {
            if (doc.id !== docId) return doc;
            return {
              ...doc,
              visitorsCount: action === 'download' ? doc.visitorsCount : doc.visitorsCount + 1,
              accessLogs: [
                {
                  id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                  userId: currentUser.id,
                  userName: currentUser.name,
                  userUnit: currentUser.unit,
                  action: controlCopyAction,
                  timestamp: nowLabel,
                },
                ...doc.accessLogs,
              ].slice(0, 40),
            };
          }),
          auditLogs: [auditEntry, ...prev.auditLogs].slice(0, 300),
        };
      });
    },
    [currentUser]
  );

  const runPeriodicEvaluation = useCallback(
    (docId: string, decision: 'revision' | 'obsolete', reason: string) => {
      if (!currentUser) return;
      const nowIso = new Date().toISOString();
      const nowLabel = nowIso.slice(0, 16).replace('T', ' ');
      setState((prev) => {
        const target = prev.documents.find((d) => d.id === docId);
        let auditEntry: DocumentAuditEntry | null = null;

        const nextDocuments = prev.documents.map((doc) => {
          if (doc.id !== docId) return doc;
          const prevLabel = analyzeDocumentHealth(doc).statusLabel;
          const updated = applyEvaluationDecision(doc, decision, currentUser, reason, nowIso);
          auditEntry = makeAuditEntry({
            doc: updated,
            actor: currentUser,
            action: 'status_change',
            timestamp: nowLabel,
            previousStatus: prevLabel,
            newStatus:
              decision === 'revision'
                ? `Revisi ${updated.version} · Draft Unit`
                : 'Obsolete / Arsip',
            details:
              decision === 'revision'
                ? `Revisi / Renewal ke ${updated.version}: ${reason.trim() || 'Pembaruan berkala sesuai regulasi.'}`
                : `Dokumen diarsipkan (Obsolete): ${reason.trim() || 'Tidak lagi berlaku.'}`,
          });
          return updated;
        });

        return {
          ...prev,
          documents: nextDocuments,
          auditLogs: target && auditEntry ? [auditEntry, ...prev.auditLogs].slice(0, 300) : prev.auditLogs,
        };
      });

      addToast({
        type: decision === 'revision' ? 'success' : 'warning',
        title:
          decision === 'revision'
            ? 'Revisi / Renewal Dimulai'
            : 'Dokumen Dipindahkan ke Obsolete / Arsip',
        description:
          decision === 'revision'
            ? 'Versi dokumen dinaikkan dan dikembalikan ke Draft Unit untuk diperbarui KANIT.'
            : 'Dokumen ditandai usang dan tidak berlaku lagi untuk layanan klinis.',
      });
    },
    [currentUser, addToast]
  );

  const markAnnualReviewVerified = useCallback(
    (docId: string, note: string) => {
      if (!currentUser) return;
      const nowLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');
      const today = nowLabel.slice(0, 10);
      setState((prev) => {
        const target = prev.documents.find((d) => d.id === docId);
        const auditEntry = target
          ? makeAuditEntry({
              doc: target,
              actor: currentUser,
              action: 'status_change',
              timestamp: nowLabel,
              previousStatus: analyzeDocumentHealth(target).statusLabel,
              newStatus: 'Berlaku (Aktif)',
              details: `Verifikasi Review Tahunan selesai: ${note.trim() || 'Masih relevan dengan regulasi berjalan.'}`,
            })
          : null;

        return {
          ...prev,
          documents: prev.documents.map((doc) => {
            if (doc.id !== docId) return doc;
            return {
              ...doc,
              lastReviewedAt: today,
              history: [
                ...doc.history,
                {
                  stage: 'evaluation',
                  actorName: currentUser.name,
                  actorRole: currentUser.title,
                  timestamp: today,
                  note: `Review Tahunan selesai (tanpa perubahan isi): ${note.trim() || 'Masih relevan dengan regulasi berjalan.'}`,
                },
              ],
            };
          }),
          auditLogs: auditEntry ? [auditEntry, ...prev.auditLogs].slice(0, 300) : prev.auditLogs,
        };
      });
      addToast({
        type: 'success',
        title: 'Review Tahunan Tercatat',
        description: 'Jadwal evaluasi berkala berikutnya diperbarui untuk 1 tahun ke depan.',
      });
    },
    [currentUser, addToast]
  );

  const createUmand: AppStoreValue['createUmand'] = useCallback(
    (input) => {
      const today = new Date().toISOString().slice(0, 10);
      const nowLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');
      const linkedDoc = input.relatedDocId
        ? state.documents.find((d) => d.id === input.relatedDocId)
        : undefined;

      const record: UmandRecord = {
        ...input,
        dokumentasiFile: input.dokumentasiFile?.trim() || '',
        relatedDocNumber: input.relatedDocNumber ?? linkedDoc?.docNumber,
        relatedDocTitle: input.relatedDocTitle ?? linkedDoc?.title,
        relatedDocCategory: input.relatedDocCategory ?? linkedDoc?.category,
        relatedDocVersion: input.relatedDocVersion ?? linkedDoc?.version,
        relatedDocDate: input.relatedDocDate ?? linkedDoc?.effectiveDate,
        inputMode: input.inputMode ?? 'input',
        picEmail: input.picEmail ?? currentUser?.email,
        ccStatusSnapshot:
          input.ccStatusSnapshot ??
          (linkedDoc?.ccCompleted
            ? `CC Selesai (${linkedDoc.controlCopyStampCode || 'Resmi'})`
            : 'Belum CC'),
        socializationStatusSnapshot: 'Tercatat di Portal UMAN',
        id: `umd-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        submittedBy: currentUser?.name ?? 'User Unit',
        createdAt: today,
      };
      setState((prev) => ({
        ...prev,
        umands: [record, ...prev.umands],
        documents: linkedDoc
          ? prev.documents.map((d) =>
              d.id === linkedDoc.id
                ? {
                    ...d,
                    linkedUmandId: record.id,
                    socialized: true,
                    socializedAt: nowLabel,
                    socializedBy: record.submittedBy,
                  }
                : d
            )
          : prev.documents,
      }));
      addToast({
        type: 'success',
        title: 'Portal UMAN Berhasil Disimpan',
        description: `${record.eventTitle} (${record.unit}) tercatat di Portal UMAN.`,
      });
      return record;
    },
    [currentUser, state.documents, addToast]
  );

  const saveDocumentUmand: AppStoreValue['saveDocumentUmand'] = useCallback(
    (docId, input) => {
      if (!currentUser) {
        return { ok: false, error: 'Sesi pengguna tidak aktif.' };
      }
      const target = state.documents.find((d) => d.id === docId);
      if (!target) {
        return { ok: false, error: 'Dokumen sumber tidak ditemukan.' };
      }
      const isAllowed =
        currentUser.role === 'admin_qr' ||
        (canCreateRegulation(currentUser) && currentUser.unit === target.unit);
      if (!isAllowed) {
        const error =
          'Hanya Admin QR atau KANIT unit pemilik dokumen yang dapat menginput / mengunggah UMAN untuk dokumen ini.';
        addToast({ type: 'warning', title: 'Akses Ditolak', description: error });
        return { ok: false, error };
      }

      if (!input.eventTitle.trim() || !input.notulenSummary.trim()) {
        return { ok: false, error: 'Judul kegiatan dan ringkasan notulen UMAN wajib diisi.' };
      }
      if (
        input.mode === 'input' &&
        (!input.undanganFile.trim() || !input.materiFile.trim() || !input.absensiFile.trim())
      ) {
        return {
          ok: false,
          error:
            'Elemen wajib UMAN (Undangan, Materi, Absensi, dan Notulen) wajib dilengkapi. Dokumentasi Foto bersifat opsional.',
        };
      }
      if (input.mode === 'upload' && !input.uploadedBundleFile?.trim()) {
        return {
          ok: false,
          error: 'Pilih berkas bukti UMAN untuk diunggah terlebih dahulu.',
        };
      }

      // Duplicate / double-submit protection: check existing active UMAN for this document
      const existingActive = state.umands.find(
        (u) => u.relatedDocId === docId && !u.cancelledAt
      );
      if (
        existingActive &&
        existingActive.eventTitle.trim().toLowerCase() === input.eventTitle.trim().toLowerCase() &&
        existingActive.eventDate === input.eventDate
      ) {
        addToast({
          type: 'info',
          title: 'UMAN Sudah Tercatat (Anti-Duplikasi)',
          description: `Bukti UMAN "${existingActive.eventTitle}" sudah terhubung pada dokumen ${target.docNumber}.`,
        });
        return { ok: true, record: existingActive, deduplicated: true };
      }

      const today = new Date().toISOString().slice(0, 10);
      const nowLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');
      const bundleName = input.uploadedBundleFile?.trim() || '';

      const record: UmandRecord = {
        id: `umd-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        eventTitle: input.eventTitle.trim(),
        unit: target.unit,
        eventDate: input.eventDate || today,
        location: input.location.trim() || 'Mayapada Hospital Kuningan',
        relatedDocId: target.id,
        relatedDocNumber: target.docNumber,
        relatedDocTitle: target.title,
        relatedDocCategory: target.category,
        relatedDocVersion: target.version,
        relatedDocDate: target.effectiveDate,
        inputMode: input.mode,
        uploadedBundleFile: bundleName || undefined,
        picEmail: currentUser.email,
        ccStatusSnapshot: target.ccCompleted
          ? `CC Selesai (${target.controlCopyStampCode || 'Resmi'})`
          : 'Menunggu CC',
        socializationStatusSnapshot: 'Tercatat di Portal UMAN',
        undanganFile: input.undanganFile.trim() || bundleName || `Undangan_${target.docNumber}.pdf`,
        materiFile: input.materiFile.trim() || bundleName || `Materi_${target.docNumber}.pdf`,
        absensiFile: input.absensiFile.trim() || bundleName || `Absensi_${target.docNumber}.pdf`,
        notulenSummary: input.notulenSummary.trim(),
        dokumentasiFile: input.dokumentasiFile?.trim() || '',
        participantCount: Math.max(1, Number(input.participantCount) || 1),
        submittedBy: currentUser.name,
        createdAt: today,
      };

      setState((prev) => {
        const doc = prev.documents.find((d) => d.id === docId);
        if (!doc) return prev;

        const auditEntry = makeAuditEntry({
          doc,
          actor: currentUser,
          action: 'status_change',
          timestamp: nowLabel,
          previousStatus: doc.linkedUmandId ? 'UMAN Sebelumnya' : 'Belum UMAN',
          newStatus: 'UMAN Tercatat di Portal UMAN',
          details: `${
            input.mode === 'upload' ? 'Upload UMAN' : 'Input UMAN Baru'
          } "${record.eventTitle}" (${record.eventDate}) tercatat otomatis ke Portal UMAN dan terhubung ke dokumen ${doc.docNumber}.`,
        });

        const umanNotif = makeWorkflowEvent({
          eventType: 'uman_recorded',
          doc,
          actorName: currentUser.name,
          badgeLabel: 'UMAN Tercatat',
          title: `UMAN Tercatat di Portal UMAN: ${doc.title}`,
          description: `Bukti sosialisasi "${record.eventTitle}" otomatis tersimpan di Project → Portal UMAN dan terhubung ke ${doc.docNumber}.`,
          severity: 'info',
          targetAction: 'approval_queue',
          timestamp: nowLabel,
        });

        return {
          ...prev,
          umands: [record, ...prev.umands],
          documents: prev.documents.map((d) =>
            d.id === docId
              ? {
                  ...d,
                  linkedUmandId: record.id,
                  socialized: true,
                  socializedAt: nowLabel,
                  socializedBy: currentUser.name,
                  history: [
                    ...d.history,
                    {
                      stage: d.stage,
                      actorName: currentUser.name,
                      actorRole: currentUser.title,
                      timestamp: nowLabel,
                      note: `${
                        input.mode === 'upload' ? 'Upload UMAN' : 'Input UMAN Baru'
                      } ("${record.eventTitle}") tersimpan otomatis di Portal UMAN dan terhubung dengan dokumen.`,
                    },
                  ],
                }
              : d
          ),
          auditLogs: [auditEntry, ...prev.auditLogs].slice(0, 300),
          workflowNotifications: [umanNotif, ...prev.workflowNotifications].slice(0, 80),
        };
      });

      addToast({
        type: 'success',
        title: 'UMAN Tercatat & Terhubung Otomatis',
        description: `"${record.eventTitle}" langsung tampil di Project → Portal UMAN tanpa input ulang.`,
      });
      return { ok: true, record };
    },
    [currentUser, state.documents, state.umands, addToast]
  );

  const updateUmandRecord: AppStoreValue['updateUmandRecord'] = useCallback(
    (umandId, patch) => {
      if (!currentUser) return { ok: false, error: 'Sesi pengguna tidak aktif.' };
      const existing = state.umands.find((u) => u.id === umandId);
      if (!existing) return { ok: false, error: 'Data UMAN tidak ditemukan.' };

      const isAllowed =
        currentUser.role === 'admin_qr' ||
        (canCreateRegulation(currentUser) && currentUser.unit === existing.unit);
      if (!isAllowed) {
        return { ok: false, error: 'Anda tidak berwenang mengubah data UMAN unit ini.' };
      }

      const nowLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');
      setState((prev) => {
        const linkedDoc = existing.relatedDocId
          ? prev.documents.find((d) => d.id === existing.relatedDocId)
          : undefined;
        const auditEntry = linkedDoc
          ? makeAuditEntry({
              doc: linkedDoc,
              actor: currentUser,
              action: 'edit',
              timestamp: nowLabel,
              details: `Perubahan data Portal UMAN (${existing.id}): judul "${patch.eventTitle ?? existing.eventTitle}", tanggal ${patch.eventDate ?? existing.eventDate}.`,
            })
          : null;

        return {
          ...prev,
          umands: prev.umands.map((u) =>
            u.id === umandId ? { ...u, ...patch, updatedAt: nowLabel } : u
          ),
          auditLogs: auditEntry ? [auditEntry, ...prev.auditLogs].slice(0, 300) : prev.auditLogs,
        };
      });

      addToast({
        type: 'success',
        title: 'Data Portal UMAN Diperbarui',
        description: 'Perubahan UMAN tersimpan dan tercatat pada Audit Trail.',
      });
      return { ok: true };
    },
    [currentUser, state.umands, addToast]
  );

  const cancelDocumentUmand: AppStoreValue['cancelDocumentUmand'] = useCallback(
    (docId, umandId, reason) => {
      if (!currentUser) return { ok: false, error: 'Sesi pengguna tidak aktif.' };
      const targetDoc = state.documents.find((d) => d.id === docId);
      const targetUmand = state.umands.find((u) => u.id === umandId);
      if (!targetDoc || !targetUmand) {
        return { ok: false, error: 'Dokumen atau data UMAN tidak ditemukan.' };
      }
      const isAllowed =
        currentUser.role === 'admin_qr' ||
        (canCreateRegulation(currentUser) && currentUser.unit === targetDoc.unit);
      if (!isAllowed) {
        return { ok: false, error: 'Anda tidak berwenang membatalkan tautan UMAN dokumen ini.' };
      }

      const nowLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');
      const cleanReason = reason.trim() || 'Pembatalan / perbaikan data sosialisasi UMAN.';

      setState((prev) => {
        const auditEntry = makeAuditEntry({
          doc: targetDoc,
          actor: currentUser,
          action: 'status_change',
          timestamp: nowLabel,
          previousStatus: 'UMAN Tercatat',
          newStatus: 'UMAN Dibatalkan (Perlu Input Ulang)',
          details: `Tautan UMAN "${targetUmand.eventTitle}" dibatalkan oleh ${currentUser.name}. Alasan: ${cleanReason}`,
        });

        return {
          ...prev,
          umands: prev.umands.map((u) =>
            u.id === umandId
              ? {
                  ...u,
                  cancelledAt: nowLabel,
                  cancelReason: cleanReason,
                  socializationStatusSnapshot: 'Dibatalkan',
                }
              : u
          ),
          documents: prev.documents.map((d) =>
            d.id === docId
              ? {
                  ...d,
                  linkedUmandId: undefined,
                  socialized: false,
                  socializedAt: undefined,
                  socializedBy: undefined,
                  history: [
                    ...d.history,
                    {
                      stage: d.stage,
                      actorName: currentUser.name,
                      actorRole: currentUser.title,
                      timestamp: nowLabel,
                      note: `Tautan UMAN "${targetUmand.eventTitle}" dibatalkan. Alasan: ${cleanReason}`,
                    },
                  ],
                }
              : d
          ),
          auditLogs: [auditEntry, ...prev.auditLogs].slice(0, 300),
        };
      });

      addToast({
        type: 'warning',
        title: 'Tautan UMAN Dibatalkan',
        description: 'Pembatalan tercatat pada Audit Trail. Silakan input/upload UMAN pengganti.',
      });
      return { ok: true };
    },
    [currentUser, state.documents, state.umands, addToast]
  );

  const linkAccreditationDocument = useCallback(
    (accId: string, docId: string | undefined, notes?: string) => {
      setState((prev) => ({
        ...prev,
        accreditation: prev.accreditation.map((item) =>
          item.id === accId ? { ...item, linkedDocId: docId || undefined, notes: notes ?? item.notes } : item
        ),
      }));
      addToast({
        type: 'success',
        title: 'Checklist Akreditasi Diperbarui',
        description: docId
          ? 'Dokumen resmi telah ditautkan ke standar akreditasi.'
          : 'Tautan dokumen dilepas dari standar akreditasi.',
      });
    },
    [addToast]
  );

  const createTraining = useCallback(
    (input: Omit<QrTraining, 'id'>) => {
      if (!currentUser || currentUser.role !== 'admin_qr') {
        addToast({
          type: 'warning',
          title: 'Khusus Admin QR',
          description: 'Hanya Admin QR yang dapat menambahkan jadwal training.',
        });
        return;
      }
      const training: QrTraining = {
        ...input,
        id: `trn-${Date.now()}`,
      };
      setState((prev) => ({
        ...prev,
        trainings: [training, ...prev.trainings],
      }));
      addToast({
        type: 'success',
        title: 'Jadwal Training QR Ditambahkan',
        description: `${training.title} (${training.date})`,
      });
    },
    [currentUser, addToast]
  );

  const updateTraining = useCallback(
    (trainingId: string, patch: Partial<Omit<QrTraining, 'id'>>) => {
      if (!currentUser || currentUser.role !== 'admin_qr') {
        addToast({ type: 'warning', title: 'Khusus Admin QR', description: 'Hanya Admin QR yang dapat mengubah jadwal training.' });
        return;
      }
      setState((prev) => ({
        ...prev,
        trainings: prev.trainings.map((t) => (t.id === trainingId ? { ...t, ...patch } : t)),
      }));
      addToast({
        type: 'success',
        title: 'Jadwal Training Diperbarui',
        description: 'Perubahan materi atau jadwal training telah disimpan.',
      });
    },
    [currentUser, addToast]
  );

  const toggleTrainingStatus = useCallback(
    (trainingId: string) => {
      if (!currentUser || currentUser.role !== 'admin_qr') return;
      setState((prev) => ({
        ...prev,
        trainings: prev.trainings.map((t) =>
          t.id === trainingId
            ? { ...t, status: t.status === 'Selesai' ? 'Terjadwal' : 'Selesai' }
            : t
        ),
      }));
      addToast({
        type: 'info',
        title: 'Status Training Diperbarui',
        description: 'Status pelaksanaan training telah diperbarui.',
      });
    },
    [currentUser, addToast]
  );

  const deleteTraining = useCallback(
    (trainingId: string) => {
      if (!currentUser || currentUser.role !== 'admin_qr') return;
      setState((prev) => ({
        ...prev,
        trainings: prev.trainings.filter((t) => t.id !== trainingId),
      }));
      addToast({
        type: 'info',
        title: 'Jadwal Training Dihapus',
        description: 'Data jadwal training telah dihapus dari daftar.',
      });
    },
    [currentUser, addToast]
  );

  const downloadUncontrolledCopyPdf: AppStoreValue['downloadUncontrolledCopyPdf'] = useCallback(
    async (docId) => {
      const target = state.documents.find((d) => d.id === docId);
      if (!target) return { ok: false, error: 'Dokumen tidak ditemukan.' };
      const ucAsset = officialUcAsset ?? (await loadOfficialUcAsset());
      if (!ucAsset) {
        return { ok: false, error: 'Aset resmi UNCONTROLLED COPY belum tersedia.' };
      }

      try {
        let sourcePdf =
          target.signedPdfBase64 ||
          target.pdfFileBase64 ||
          target.uploadedPdfBase64 ||
          (await getVaultFile(buildDocFileVaultKey(docId, 'pre_cc_pdf')))?.dataUrl ||
          (await getVaultFile(buildDocFileVaultKey(docId, 'signed_pdf')))?.dataUrl ||
          (await getVaultFile(buildDocFileVaultKey(docId, 'draft_pdf')))?.dataUrl;

        if (!sourcePdf && target.spoData) {
          sourcePdf = await generateSpoPdfDataUri(target.spoData);
        }
        if (!sourcePdf) {
          const { buildDocumentPreviewPdfBytes } = await import('../utils/pdfService');
          const bytes = buildDocumentPreviewPdfBytes(target);
          sourcePdf = `data:application/pdf;base64,${uint8ArrayToBase64(bytes)}`;
        }

        const rawBytes = base64ToUint8Array(sourcePdf);
        const stampedBytes = await applyUcStampToPdfBytes(rawBytes, ucAsset);
        const dataUrl = `data:application/pdf;base64,${uint8ArrayToBase64(stampedBytes)}`;
        const slug = sanitizeFileSlug(target.docNumber, target.title);
        triggerFileDownloadFromDataUrl(dataUrl, `${slug}_UNCONTROLLED_COPY.pdf`);

        if (currentUser) {
          const nowLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');
          const auditEntry = makeAuditEntry({
            doc: target,
            actor: currentUser,
            action: 'download',
            timestamp: nowLabel,
            details: `Mengunduh salinan PDF berstempel resmi UNCONTROLLED COPY (${slug}_UNCONTROLLED_COPY.pdf).`,
          });
          setState((prev) => ({
            ...prev,
            auditLogs: [auditEntry, ...prev.auditLogs].slice(0, 300),
          }));
        }

        addToast({
          type: 'info',
          title: 'UNCONTROLLED COPY Diunduh',
          description: `${slug}_UNCONTROLLED_COPY.pdf — salinan referensi tidak terkendali.`,
        });
        return { ok: true };
      } catch {
        const error = 'Gagal menghasilkan berkas PDF berstempel UNCONTROLLED COPY.';
        addToast({ type: 'error', title: 'Gagal Mengunduh UC', description: error });
        return { ok: false, error };
      }
    },
    [state.documents, officialUcAsset, currentUser, addToast]
  );

  const createUserAccount: AppStoreValue['createUserAccount'] = useCallback(
    (input) => {
      if (!currentUser || currentUser.role !== 'admin_qr') {
        return { ok: false, error: 'Hanya Admin Departemen QR yang berwenang membuat akun pengguna.' };
      }
      const normalized = input.email.trim().toLowerCase();
      if (!normalized || !normalized.includes('@')) {
        return { ok: false, error: 'Format email karyawan tidak valid.' };
      }
      if (state.users.some((u) => u.email.toLowerCase() === normalized)) {
        return { ok: false, error: 'Email karyawan sudah terdaftar pada sistem.' };
      }
      if (!input.password || input.password.trim().length < 6) {
        return { ok: false, error: 'Kata sandi minimal 6 karakter.' };
      }
      const { passwordHash, passwordSalt } = hashUserPassword(input.password);
      const newAccount: UserAccount = {
        ...input,
        email: normalized,
        password: '',
        passwordHash,
        passwordSalt,
        id: `usr-${Date.now()}`,
        active: true,
        createdAt: new Date().toISOString().slice(0, 10),
      };
      setState((prev) => ({
        ...prev,
        users: [newAccount, ...prev.users],
      }));
      addToast({
        type: 'success',
        title: 'Akun Karyawan Dibuat',
        description: `${newAccount.name} (${newAccount.title}) siap langsung login dengan sandi terenkripsi.`,
      });
      return { ok: true };
    },
    [currentUser, state.users, addToast]
  );

  const updateUserAccount: AppStoreValue['updateUserAccount'] = useCallback(
    (userId, patch) => {
      if (!currentUser || currentUser.role !== 'admin_qr') {
        return { ok: false, error: 'Hanya Admin QR yang berwenang mengubah data akun.' };
      }
      const normalizedEmail = patch.email.trim().toLowerCase();
      if (!normalizedEmail || !normalizedEmail.includes('@')) {
        return { ok: false, error: 'Format email tidak valid.' };
      }
      if (
        state.users.some(
          (u) => u.id !== userId && u.email.toLowerCase() === normalizedEmail
        )
      ) {
        return { ok: false, error: 'Email tersebut sudah digunakan akun lain.' };
      }
      if (userId === currentUser.id && patch.role !== 'admin_qr') {
        return { ok: false, error: 'Anda tidak dapat menurunkan peran Admin QR pada akun Anda sendiri.' };
      }
      setState((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.id === userId
            ? {
                ...u,
                name: patch.name.trim(),
                email: normalizedEmail,
                role: patch.role,
                positionLevel: patch.positionLevel,
                title: patch.title.trim(),
                unit: patch.unit,
                managedUnits:
                  patch.role === 'approver'
                    ? patch.managedUnits && patch.managedUnits.length > 0
                      ? patch.managedUnits
                      : [patch.unit]
                    : undefined,
              }
            : u
        ),
      }));
      addToast({
        type: 'success',
        title: 'Data Akun Diperbarui',
        description: `Perubahan profil & hak akses ${patch.name.trim()} telah disimpan.`,
      });
      return { ok: true };
    },
    [currentUser, state.users, addToast]
  );

  const resetUserPassword: AppStoreValue['resetUserPassword'] = useCallback(
    (userId, newPassword) => {
      if (!currentUser || currentUser.role !== 'admin_qr') {
        return { ok: false, error: 'Hanya Admin QR yang berwenang mereset kata sandi akun.' };
      }
      if (!newPassword || newPassword.trim().length < 6) {
        return { ok: false, error: 'Kata sandi baru minimal 6 karakter.' };
      }
      const target = state.users.find((u) => u.id === userId);
      if (!target) return { ok: false, error: 'Akun tidak ditemukan.' };
      const { passwordHash, passwordSalt } = hashUserPassword(newPassword);
      setState((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.id === userId ? { ...u, password: '', passwordHash, passwordSalt } : u
        ),
      }));
      addToast({
        type: 'success',
        title: 'Kata Sandi Direset',
        description: `Kata sandi baru untuk ${target.name} telah disimpan secara aman.`,
      });
      return { ok: true };
    },
    [currentUser, state.users, addToast]
  );

  const deleteUserAccount: AppStoreValue['deleteUserAccount'] = useCallback(
    (userId) => {
      if (!currentUser || currentUser.role !== 'admin_qr') {
        return { ok: false, error: 'Hanya Admin QR yang berwenang menghapus akun.' };
      }
      if (currentUser.id === userId) {
        return { ok: false, error: 'Anda tidak dapat menghapus akun yang sedang digunakan untuk login.' };
      }
      const target = state.users.find((u) => u.id === userId);
      if (!target) return { ok: false, error: 'Akun tidak ditemukan.' };
      setState((prev) => ({
        ...prev,
        users: prev.users.filter((u) => u.id !== userId),
      }));
      addToast({
        type: 'info',
        title: 'Akun Dihapus',
        description: `Akun ${target.name} (${target.email}) telah dihapus dari sistem.`,
      });
      return { ok: true };
    },
    [currentUser, state.users, addToast]
  );

  const toggleUserActive = useCallback(
    (userId: string) => {
      if (!currentUser || currentUser.role !== 'admin_qr') return;
      if (currentUser.id === userId) {
        addToast({
          type: 'warning',
          title: 'Tidak Dapat Menonaktifkan Akun Sendiri',
          description: 'Anda sedang login menggunakan akun ini.',
        });
        return;
      }
      setState((prev) => ({
        ...prev,
        users: prev.users.map((u) => (u.id === userId ? { ...u, active: !u.active } : u)),
      }));
      addToast({
        type: 'info',
        title: 'Status Akun Diperbarui',
        description: 'Perubahan hak akses login langsung berlaku.',
      });
    },
    [currentUser, addToast]
  );

  const sendReminderEmail: AppStoreValue['sendReminderEmail'] = useCallback(
    (input) => {
      const doc = state.documents.find((d) => d.id === input.docId);
      if (!doc) return;
      const nowLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');
      const log: EmailReminderLog = {
        id: `rem-${Date.now()}`,
        docId: doc.id,
        docNumber: doc.docNumber,
        docTitle: doc.title,
        unit: doc.unit,
        recipientEmail: input.recipientEmail,
        alertType: input.alertType,
        sentBy: currentUser?.name ?? 'Admin QR',
        sentAt: nowLabel,
        subject: input.subject,
      };
      setState((prev) => ({
        ...prev,
        reminders: [log, ...prev.reminders],
      }));
      addToast({
        type: 'success',
        title: 'Reminder Email Terkirim',
        description: `Notifikasi dikirim ke ${input.recipientEmail} dan tercatat di log.`,
      });
    },
    [state.documents, currentUser, addToast]
  );

  const updateSyncConfig = useCallback((partial: Partial<SyncConfig>) => {
    setState((prev) => ({
      ...prev,
      syncConfig: { ...prev.syncConfig, ...partial },
    }));
  }, []);

  const syncWithGoogleAppsScript: AppStoreValue['syncWithGoogleAppsScript'] = useCallback(
    async (direction, retryOfId) => {
      const nowLabel = new Date().toISOString().slice(0, 16).replace('T', ' ');
      const webAppUrl = state.syncConfig.webAppUrl.trim();
      if (!webAppUrl) {
        const msg = 'Masukkan Web App URL Google Apps Script terlebih dahulu sebelum melakukan sinkronisasi.';
        const logEntry: SyncLogEntry = {
          id: `sync-${Date.now()}`,
          timestamp: nowLabel,
          direction,
          status: 'error',
          errorCode: 'MISSING_URL',
          failedPayload: direction === 'push',
          retryOfId,
          actorName: currentUser?.name ?? 'Admin QR',
          summary: msg,
        };
        setState((prev) => ({
          ...prev,
          syncConfig: {
            ...prev.syncConfig,
            lastSyncedAt: nowLabel,
            lastSyncStatus: 'error',
            lastSyncMessage: msg,
          },
          syncLogs: [logEntry, ...prev.syncLogs].slice(0, 40),
        }));
        addToast({ type: 'warning', title: 'URL Belum Diisi', description: msg });
        return { ok: false, message: msg };
      }

      try {
        // Strip heavy base64 payloads when syncing metadata to Google Sheets to keep transfers fast
        const sanitizedDocs = state.documents.map(
          ({
            wordFileBase64: _w,
            pdfFileBase64: _p,
            uploadedPdfBase64: _u,
            finalWordBase64: _fw,
            signedPdfBase64: _sp,
            postCcWordBase64: _pcw,
            postCcPdfBase64: _pcp,
            ...rest
          }) => rest
        );

        const sanitizedUsers = state.users.map(
          ({ password: _pwd, passwordHash: _hash, passwordSalt: _salt, ...rest }) => rest
        );

        const res = await fetch('/api/gas-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            webAppUrl,
            action: direction,
            actorName: currentUser?.name ?? 'Admin QR',
            actorRole: currentUser?.role ?? 'user_unit',
            actorUnit: currentUser?.unit ?? 'QR',
            data:
              direction === 'push'
                ? {
                    users: sanitizedUsers,
                    documents: sanitizedDocs,
                    umands: state.umands,
                    auditLogs: state.auditLogs,
                  }
                : undefined,
          }),
        });

        const payload = await res.json();
        if (!res.ok || !payload.ok) {
          const err = new Error(payload.error || 'Gagal menyinkronkan dengan Google Apps Script.') as Error & {
            errorCode?: string;
          };
          err.errorCode = payload.errorCode || `HTTP_${res.status}`;
          throw err;
        }

        const msg =
          payload.message ||
          (direction === 'test'
            ? `Koneksi Google Sheets "${payload.spreadsheetName ?? state.syncConfig.spreadsheetName}" berhasil.`
            : direction === 'pull'
            ? 'Data terbaru berhasil dibaca dari Google Sheets.'
            : 'Sinkronisasi 7 tabel database ke Google Sheets & Drive berhasil.');

        const logEntry: SyncLogEntry = {
          id: `sync-${Date.now()}`,
          timestamp: nowLabel,
          direction,
          status: 'success',
          retryOfId,
          actorName: currentUser?.name ?? 'Admin QR',
          summary: retryOfId ? `[Sinkron Ulang Berhasil] ${msg}` : msg,
          recordCounts: payload.recordCounts,
        };

        setState((prev) => ({
          ...prev,
          syncConfig: {
            ...prev.syncConfig,
            spreadsheetName: payload.spreadsheetName || prev.syncConfig.spreadsheetName,
            lastSyncedAt: nowLabel,
            lastSyncStatus: 'success',
            lastSyncMessage: msg,
          },
          syncLogs: [
            logEntry,
            ...prev.syncLogs.map((l) =>
              retryOfId && l.id === retryOfId ? { ...l, retriedSuccess: true } : l
            ),
          ].slice(0, 40),
        }));

        addToast({ type: 'success', title: 'Sinkronisasi Berhasil', description: msg });
        return { ok: true, message: msg };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal menghubungi Google Apps Script.';
        const errorCode =
          err instanceof Error && 'errorCode' in err && typeof (err as { errorCode?: unknown }).errorCode === 'string'
            ? ((err as { errorCode?: string }).errorCode ?? 'SYNC_ERROR')
            : 'SYNC_ERROR';

        const logEntry: SyncLogEntry = {
          id: `sync-${Date.now()}`,
          timestamp: nowLabel,
          direction,
          status: 'error',
          errorCode,
          failedPayload: direction === 'push',
          retryOfId,
          actorName: currentUser?.name ?? 'Admin QR',
          summary: msg,
        };
        setState((prev) => ({
          ...prev,
          syncConfig: {
            ...prev.syncConfig,
            lastSyncedAt: nowLabel,
            lastSyncStatus: 'error',
            lastSyncMessage: msg,
          },
          syncLogs: [logEntry, ...prev.syncLogs].slice(0, 40),
        }));
        addToast({ type: 'error', title: 'Sinkronisasi Gagal', description: msg });
        return { ok: false, message: msg };
      }
    },
    [state.syncConfig, state.documents, state.users, state.umands, state.auditLogs, currentUser, addToast]
  );

  const retryFailedSync: AppStoreValue['retryFailedSync'] = useCallback(
    async (logId) => {
      const targetLog = logId
        ? state.syncLogs.find((l) => l.id === logId)
        : state.syncLogs.find((l) => l.status === 'error' && !l.retriedSuccess);
      if (!targetLog) {
        const msg = 'Tidak ada antrean sinkronisasi gagal yang perlu diulang saat ini.';
        addToast({ type: 'info', title: 'Tidak Ada Data Gagal', description: msg });
        return { ok: true, message: msg };
      }
      return syncWithGoogleAppsScript(targetLog.direction === 'test' ? 'push' : targetLog.direction, targetLog.id);
    },
    [state.syncLogs, syncWithGoogleAppsScript, addToast]
  );

  const openDocumentById = useCallback(
    (docId: string) => {
      const target = visibleDocuments.find((d) => d.id === docId);
      if (!target) {
        addToast({
          type: 'warning',
          title: 'Dokumen Tidak Tersedia',
          description: 'Dokumen ini masih dalam proses internal unit lain atau belum dirilis.',
        });
        return;
      }
      recordDocumentAccess(docId, 'view');
      setActiveModuleState('documents');
      setDocSubTab('files');
      setFilesPreset({
        unit: target.unit,
        category: 'ALL',
        statusFilter: 'ALL',
      });
      setFocusedDocId(docId);
    },
    [visibleDocuments, recordDocumentAccess, addToast]
  );

  const resetDemoData = useCallback(() => {
    const fresh: PersistedState = {
      users: createSeedUsers().map((u) => sealUserAccountCredentials(u)),
      documents: createSeedDocuments(),
      umands: createSeedUmands(),
      accreditation: createSeedAccreditation(),
      trainings: createSeedTrainings(),
      reminders: createSeedReminders(),
      auditLogs: createSeedAuditLogs(),
      syncConfig: state.syncConfig,
      syncLogs: [],
      workflowNotifications: [],
      dismissedNotificationIds: [],
      readNotificationIds: [],
      activeUserId: currentUser?.id ?? null,
    };
    setState(fresh);
    addToast({
      type: 'info',
      title: 'Data Portal Direset',
      description:
        'Seluruh dokumen dan log dikembalikan ke data awal Mayapada Hospital Kuningan (MHKN).',
    });
  }, [currentUser, state.syncConfig, addToast]);

  const value: AppStoreValue = {
    users: state.users,
    documents: state.documents,
    visibleDocuments,
    umands: state.umands,
    accreditation: state.accreditation,
    trainings: state.trainings,
    reminders: state.reminders,
    auditLogs: state.auditLogs,
    syncConfig: state.syncConfig,
    syncLogs: state.syncLogs,
    workflowNotifications: state.workflowNotifications,
    officialCcAsset,
    officialUcAsset,
    dismissedNotificationIds: state.dismissedNotificationIds,
    readNotificationIds: state.readNotificationIds,
    currentUser,
    activeModule,
    docSubTab,
    projectSubTab,
    filesPreset,
    focusedDocId,
    toasts,
    addToast,
    dismissToast,
    setActiveModule,
    setDocSubTab,
    setProjectSubTab,
    setFilesPreset,
    jumpToDocuments,
    jumpToProject,
    openDocumentById,
    clearFocusedDoc,
    dismissNotification,
    clearNotifications,
    restoreNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    loginWithCredentials,
    logout,
    createDocument,
    updateDocument,
    updateOfficialSpoMeta,
    approverUpdateDocument,
    submitDraftToApprover,
    submitApproverDecision,
    submitQrReview,
    uploadSignedPackage,
    updateManualSignatureStatus,
    verifyAndReleaseDocument,
    uploadOfficialCcAsset,
    removeOfficialCcAsset,
    applyControlCopyStamp,
    downloadUncontrolledCopyPdf,
    resolveDocBinary,
    recordDocumentAccess,
    runPeriodicEvaluation,
    markAnnualReviewVerified,
    createUmand,
    saveDocumentUmand,
    updateUmandRecord,
    cancelDocumentUmand,
    linkAccreditationDocument,
    createTraining,
    updateTraining,
    toggleTrainingStatus,
    deleteTraining,
    createUserAccount,
    updateUserAccount,
    resetUserPassword,
    deleteUserAccount,
    toggleUserActive,
    sendReminderEmail,
    updateSyncConfig,
    syncWithGoogleAppsScript,
    retryFailedSync,
    resetDemoData,
  };

  return <AppStoreContext.Provider value={value}>{children}</AppStoreContext.Provider>;
};

export function useAppStore(): AppStoreValue {
  const ctx = useContext(AppStoreContext);
  if (!ctx) throw new Error('useAppStore must be used inside AppStoreProvider');
  return ctx;
}
