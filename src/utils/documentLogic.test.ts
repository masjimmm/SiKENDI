import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import {
  analyzeDocumentHealth,
  applyEvaluationDecision,
  areAllManualSignaturesVerified,
  buildControlledDocumentUrl,
  buildDepartmentActivity12m,
  buildMonthlyUsageTrends,
  buildPortalNotifications,
  canAccessModule,
  canApproveForUnit,
  canCreateRegulation,
  canEditUnit,
  canFinalizeDocumentRelease,
  canReviewQr,
  canViewControlCopyAnalytics,
  canViewDocument,
  createDefaultManualSignatures,
  filterAuditLogs,
  getNextDocumentNumber,
  getReleaseMilestones,
  hasCompleteDraftFilePair,
  hasCompleteSignedReleasePackage,
  incrementVersion,
  searchGlobalEntities,
  semanticIncidentSearch,
  validateStageTransition,
} from './documentLogic';
import {
  applyCcStampToPdfBytes,
  computeProportionalCcDimensions,
  generateCcStampedEditableDocxBytes,
  readImageDimensionsFromBytes,
  uint8ArrayToBase64,
  type LoadedOfficialCcAsset,
} from './ccStampService';
import {
  buildDocFileVaultKey,
  deleteVaultFile,
  getVaultFile,
  putVaultFile,
} from './fileVault';
import { buildMonthlyReportJson } from './pdfService';
import {
  buildAuditLogsExcelWorkbook,
  buildDocumentsExcelWorkbook,
} from './excelService';
import { generateSpoDocxBlob } from './spoGenerator';
import type {
  AccreditationItem,
  DocumentAuditEntry,
  HospitalDocument,
  QrTraining,
  SpoDocumentData,
  UmandRecord,
  UserAccount,
  WorkflowEventNotification,
} from '../types/qr';

const refDate = new Date('2026-11-26T00:00:00.000Z');

const sampleDoc = (overrides: Partial<HospitalDocument> = {}): HospitalDocument => ({
  id: 'doc-1',
  docNumber: '005/SPO/IGD/MHKN/2025',
  sequenceNumber: 5,
  title: 'SPO Penanganan Pasien Risiko Jatuh di IGD',
  category: 'SPO',
  unit: 'IGD',
  version: 'v1.0',
  inputType: 'baru',
  description: 'Prosedur asesmen dan tindakan segera jika terjadi insiden pasien jatuh.',
  tags: ['pasien jatuh', 'risiko jatuh', 'skp 6', 'igd'],
  fileName: 'SPO_Pasien_Jatuh_IGD.pdf',
  fileType: 'PDF',
  wordFileName: 'SPO_Pasien_Jatuh_IGD.docx',
  pdfFileName: 'SPO_Pasien_Jatuh_IGD.pdf',
  finalWordFileName: 'SPO_Pasien_Jatuh_IGD_FINAL.docx',
  signedPdfFileName: 'SPO_Pasien_Jatuh_IGD_SIGNED.pdf',
  fileRevisions: [
    {
      id: 'rev-1',
      version: 'v1.0',
      stageLabel: 'Rilis Aktif',
      wordFileName: 'SPO_Pasien_Jatuh_IGD_FINAL.docx',
      pdfFileName: 'SPO_Pasien_Jatuh_IGD_SIGNED.pdf',
      isSignedScan: true,
      uploadedBy: 'Ns. Ratna Dewi, S.Kep',
      uploadedAt: '2025-01-14 14:00',
    },
  ],
  createdAt: '2025-01-10',
  effectiveDate: '2025-01-15',
  expiryDate: '2028-01-15',
  lastReviewedAt: '2026-06-01',
  createdBy: 'Ns. Ratna Dewi, S.Kep',
  stage: 'evaluation',
  workflowSubStatus: 'rilis',
  assignedReviewer: 'dr. Hendra Wijaya, MARS',
  assignedApproverUnit: 'Kadept Pelayanan Medis',
  manualSignatures: createDefaultManualSignatures(
    'IGD',
    'Ns. Ratna Dewi, S.Kep',
    'dr. Bambang Sutrisno, Sp.EM',
    'dr. Arifin Hidayat, MARS',
    'sudah_ditandatangani'
  ),
  approverWorkflowApproved: true,
  distributed: true,
  ccUnits: ['IGD', 'Keperawatan'],
  socialized: true,
  visitorsCount: 12,
  accessLogs: [],
  history: [],
  ...overrides,
});

const adminUser: UserAccount = {
  id: 'u-admin',
  name: 'dr. Hendra Wijaya',
  email: 'qr.admin@mayapadahospital.com',
  password: 'demo',
  role: 'admin_qr',
  positionLevel: 'admin_qr',
  title: 'Admin QR',
  unit: 'QR',
  active: true,
  createdAt: '2025-01-01',
};

const approverUser: UserAccount = {
  id: 'u-kadept-medis',
  name: 'dr. Bambang Sutrisno, Sp.EM',
  email: 'kadept.medis@mayapadahospital.com',
  password: 'demo',
  role: 'approver',
  positionLevel: 'kadept',
  title: 'Kepala Departemen Medis',
  unit: 'IGD',
  managedUnits: ['IGD', 'ICU'],
  active: true,
  createdAt: '2025-01-01',
};

const kanitUser: UserAccount = {
  id: 'u-igd',
  name: 'Ns. Ratna Dewi',
  email: 'kanit.igd@mayapadahospital.com',
  password: 'demo',
  role: 'user_unit',
  positionLevel: 'kanit',
  title: 'Kepala Unit IGD',
  unit: 'IGD',
  active: true,
  createdAt: '2025-01-01',
};

const nonKanitStaffUser: UserAccount = {
  id: 'u-staff-igd',
  name: 'Ns. Rina Kartika',
  email: 'staff.igd@mayapadahospital.com',
  password: 'demo',
  role: 'user_unit',
  positionLevel: 'staff',
  title: 'Perawat Pelaksana IGD',
  unit: 'IGD',
  active: true,
  createdAt: '2025-01-01',
};

const otherKanitUser: UserAccount = {
  id: 'u-farmasi',
  name: 'apt. Dewi Lestari',
  email: 'kanit.farmasi@mayapadahospital.com',
  password: 'demo',
  role: 'user_unit',
  positionLevel: 'kanit',
  title: 'Kepala Unit Farmasi',
  unit: 'Farmasi',
  active: true,
  createdAt: '2025-01-01',
};

test('analyzeDocumentHealth classifies active, H-6, H-3, H-1, annual review, expired, and obsolete correctly', () => {
  const active = analyzeDocumentHealth(sampleDoc({ expiryDate: '2028-06-01', lastReviewedAt: '2026-08-01' }), refDate);
  assert.equal(active.status, 'berlaku');
  assert.equal(active.colorTone, 'green');
  assert.equal(active.expiryWindow, null);
  assert.equal(active.annualReviewDue, false);

  const h6 = analyzeDocumentHealth(sampleDoc({ expiryDate: '2027-04-20', lastReviewedAt: '2026-08-01' }), refDate);
  assert.equal(h6.status, 'mendekati_expired');
  assert.equal(h6.expiryWindow, 'H-6 Bulan');
  assert.equal(h6.colorTone, 'amber');

  const h3 = analyzeDocumentHealth(sampleDoc({ expiryDate: '2027-01-30', lastReviewedAt: '2026-08-01' }), refDate);
  assert.equal(h3.status, 'mendekati_expired');
  assert.equal(h3.expiryWindow, 'H-3 Bulan');

  const h1 = analyzeDocumentHealth(sampleDoc({ expiryDate: '2026-12-15', lastReviewedAt: '2026-08-01' }), refDate);
  assert.equal(h1.status, 'mendekati_expired');
  assert.equal(h1.expiryWindow, 'H-1 Bulan');

  const annual = analyzeDocumentHealth(sampleDoc({ expiryDate: '2028-09-01', lastReviewedAt: '2025-10-01' }), refDate);
  assert.equal(annual.status, 'perlu_review');
  assert.equal(annual.annualReviewDue, true);
  assert.equal(annual.colorTone, 'amber');

  const expired = analyzeDocumentHealth(sampleDoc({ expiryDate: '2026-10-01' }), refDate);
  assert.equal(expired.status, 'expired');
  assert.equal(expired.colorTone, 'red');

  const obsolete = analyzeDocumentHealth(sampleDoc({ stage: 'archived' }), refDate);
  assert.equal(obsolete.status, 'obsolete');
  assert.equal(obsolete.colorTone, 'red');
});

test('getNextDocumentNumber continues sequence and supports Program Kerja & Laporan Evaluasi', () => {
  const existing = [
    sampleDoc({ id: '1', category: 'SPO', unit: 'IGD', docNumber: '005/SPO/IGD/MHKN/2025', sequenceNumber: 5 }),
    sampleDoc({ id: '2', category: 'SPO', unit: 'IGD', docNumber: '042/SPO/IGD/MHKN/2024', sequenceNumber: 42 }),
  ];

  const nextAuto = getNextDocumentNumber(existing, 'SPO', 'IGD', 2026);
  assert.equal(nextAuto.sequenceNumber, 43);
  assert.equal(nextAuto.docNumber, '043/SPO/IGD/MHKN/2026');

  const progja = getNextDocumentNumber(existing, 'Program Kerja', 'IGD', 2026);
  assert.equal(progja.docNumber, '001/PRK/IGD/MHKN/2026');

  const lapeval = getNextDocumentNumber(existing, 'Laporan Evaluasi', 'Farmasi', 2026);
  assert.equal(lapeval.docNumber, '001/LEV/FAR/MHKN/2026');

  const manual = getNextDocumentNumber(existing, 'SPO', 'IGD', 2026, '108/SPO/IGD/MHKN/2023');
  assert.equal(manual.sequenceNumber, 108);
  assert.equal(manual.docNumber, '108/SPO/IGD/MHKN/2023');
});

test('RBAC enforces KANIT-only creation, Approver managedUnits scoping, Admin QR exclusive modules, and ready_to_print visibility isolation', () => {
  assert.equal(canAccessModule(adminUser, 'accounts'), true);
  assert.equal(canAccessModule(adminUser, 'timesheets'), true);
  assert.equal(canAccessModule(adminUser, 'audit_log'), true);
  assert.equal(canAccessModule(adminUser, 'sync_db'), true);
  assert.equal(canViewControlCopyAnalytics(adminUser), true);

  assert.equal(canAccessModule(kanitUser, 'dashboard'), true);
  assert.equal(canAccessModule(kanitUser, 'documents'), true);
  assert.equal(canAccessModule(kanitUser, 'project'), true);
  assert.equal(canAccessModule(kanitUser, 'accounts'), false);
  assert.equal(canAccessModule(kanitUser, 'timesheets'), false);
  assert.equal(canAccessModule(kanitUser, 'audit_log'), false);
  assert.equal(canAccessModule(kanitUser, 'sync_db'), false);
  assert.equal(canViewControlCopyAnalytics(kanitUser), false);

  // ONLY User accounts with jabatan KANIT may create unit regulations (Admin QR reviews/verifies, not creates)
  assert.equal(canCreateRegulation(kanitUser), true);
  assert.equal(canCreateRegulation(adminUser), false);
  assert.equal(canCreateRegulation(nonKanitStaffUser), false);
  assert.equal(canCreateRegulation(approverUser), false);

  // Approver only approves units in managedUnits
  assert.equal(canApproveForUnit(approverUser, 'IGD'), true);
  assert.equal(canApproveForUnit(approverUser, 'ICU'), true);
  assert.equal(canApproveForUnit(approverUser, 'Farmasi'), false);
  assert.equal(canApproveForUnit(kanitUser, 'IGD'), false);

  assert.equal(canEditUnit(kanitUser, 'IGD'), true);
  assert.equal(canEditUnit(kanitUser, 'ICU'), false);
  assert.equal(canEditUnit(adminUser, 'ICU'), true);

  // Ready-to-print ("Disetujui QR – Siap Dicetak") visible ONLY to Admin QR & owner-unit KANIT
  const readyDoc = sampleDoc({ unit: 'IGD', stage: 'ready_to_print', workflowSubStatus: 'disetujui_qr_siap_cetak' });
  assert.equal(canViewDocument(adminUser, readyDoc), true);
  assert.equal(canViewDocument(kanitUser, readyDoc), true);
  assert.equal(canViewDocument(otherKanitUser, readyDoc), false);
  assert.equal(canViewDocument(approverUser, readyDoc), false);
  assert.equal(canViewDocument(nonKanitStaffUser, readyDoc), false);
});

test('Manual 3-signature verification and mandatory Word + PDF file pairs enforce hard release gates', () => {
  const pendingDoc = sampleDoc({
    stage: 'pending_verification',
    wordFileName: 'SPO_IGD.docx',
    pdfFileName: 'SPO_IGD.pdf',
    finalWordFileName: 'SPO_IGD_FINAL.docx',
    signedPdfFileName: 'SPO_IGD_SIGNED.pdf',
    manualSignatures: createDefaultManualSignatures(
      'IGD',
      'Ns. Ratna',
      'dr. Bambang',
      'dr. Arifin',
      'menunggu_ttd'
    ),
  });

  assert.equal(hasCompleteDraftFilePair(pendingDoc), true);
  // Hard release gate blocks release until all 3 manual signatures are verified!
  assert.equal(areAllManualSignaturesVerified(pendingDoc.manualSignatures), false);
  assert.equal(hasCompleteSignedReleasePackage(pendingDoc), false);

  // Missing Word file fails draft pair check
  const missingWordDoc = sampleDoc({ wordFileName: undefined });
  assert.equal(hasCompleteDraftFilePair(missingWordDoc), false);

  // All 3 signatures verified + final Word + signed PDF passes hard release gate
  const allVerified = createDefaultManualSignatures(
    'IGD',
    'Ns. Ratna',
    'dr. Bambang',
    'dr. Arifin',
    'sudah_ditandatangani'
  );
  assert.equal(areAllManualSignaturesVerified(allVerified), true);
  assert.equal(
    hasCompleteSignedReleasePackage({ ...pendingDoc, manualSignatures: allVerified }),
    true
  );
});

test('applyEvaluationDecision handles Revision/Renewal version bump, resets 3 manual signatures, and Obsolete archival', () => {
  assert.equal(incrementVersion('v1.0'), 'v2.0');
  assert.equal(incrementVersion('v2.3'), 'v3.0');

  const base = sampleDoc({ version: 'v1.0', stage: 'evaluation' });
  const revised = applyEvaluationDecision(base, 'revision', adminUser, 'Update regulasi Kemenkes', '2026-11-26T08:00:00.000Z');
  assert.equal(revised.version, 'v2.0');
  assert.equal(revised.stage, 'draft');
  assert.equal(areAllManualSignaturesVerified(revised.manualSignatures), false);
  assert.equal(revised.history.length, 1);

  const archived = applyEvaluationDecision(base, 'obsolete', adminUser, 'Digabung ke SPO baru', '2026-11-26T08:00:00.000Z');
  assert.equal(archived.stage, 'archived');
  assert.ok(archived.obsoleteReason?.includes('Digabung'));
});

test('generateSpoDocxBlob creates a real valid editable .docx (ZIP/OOXML) binary blob', async () => {
  const spo: SpoDocumentData = {
    title: 'SPO Triase Pasien Gawat Darurat',
    docNumber: '001/SPO/IGD/MHKN/2026',
    unit: 'IGD',
    issueDate: '2026-01-10',
    effectiveDate: '2026-01-15',
    revisionNumber: '00',
    level: 'Department',
    spoCategory: 'Clinical',
    preparedBy: { name: 'Ns. Ratna Dewi, S.Kep', title: 'Kepala Unit IGD' },
    approvedBy: { name: 'dr. Bambang Sutrisno, Sp.EM', title: 'Kepala Departemen Medis' },
    establishedBy: { name: 'dr. Arifin Hidayat, MARS', title: 'Direktur Rumah Sakit' },
    definition: 'Triase adalah proses pemilahan pasien berdasarkan kegawatdaruratan klinis.',
    purpose: 'Menjamin pasien gawat darurat mendapatkan penanganan cepat dan tepat.',
    policy: 'SK Direktur MHKN tentang Pelayanan Gawat Darurat Terpadu.',
    procedure: '1. Lakukan penilaian primer ABC.\n2. Tentukan kategori ESI 1-5.\n3. Dokumentasikan di RME.',
    relatedUnits: 'IGD, ICU, Rawat Inap, Rekam Medis',
    references: 'Permenkes No. 47 Tahun 2018 tentang Pelayanan Kegawatdaruratan.',
    relatedDocuments: 'Formulir Asesmen Triase IGD.',
    revisionHistory: [
      {
        id: 'r1',
        docNumber: '001/SPO/IGD/MHKN/2026',
        revisionNumber: '00',
        changeSummary: 'Penerbitan perdana sesuai standar STARKES 2026.',
      },
    ],
  };

  const blob = await generateSpoDocxBlob(spo);
  assert.ok(blob.size > 2000, 'Generated DOCX blob must be non-trivial in size');
  const buf = new Uint8Array(await blob.arrayBuffer());
  // DOCX is an OpenXML ZIP container starting with magic bytes "PK" (0x50 0x4B)
  assert.equal(buf[0], 0x50);
  assert.equal(buf[1], 0x4b);
});

test('semanticIncidentSearch finds relevant documents and quick actions for clinical incidents', () => {
  const docs = [
    sampleDoc({ id: 'd-fall', title: 'SPO Pencegahan dan Penanganan Pasien Jatuh', tags: ['pasien jatuh', 'risiko jatuh'] }),
    sampleDoc({ id: 'd-power', unit: 'FMS/GA', title: 'SPO Kedaruratan Listrik Padam dan Aktivasi Genset', tags: ['listrik padam', 'genset', 'ups'] }),
  ];

  const fallRes = semanticIncidentSearch('pasien jatuh', docs);
  assert.equal(fallRes.matches[0]?.documentId, 'd-fall');
  assert.ok(fallRes.quickActions.length >= 3);

  const powerRes = semanticIncidentSearch('listrik padam', docs);
  assert.equal(powerRes.matches[0]?.documentId, 'd-power');
});

test('buildMonthlyUsageTrends returns 12 months and reflects live audit entries', () => {
  const docs = [sampleDoc({ id: 'd1', unit: 'IGD' })];
  const base = buildMonthlyUsageTrends(docs, [], 'ALL', refDate);
  assert.equal(base.length, 12);
  assert.equal(base[11].monthKey, '2026-11');

  const liveLogs: DocumentAuditEntry[] = [
    {
      id: 'a1',
      docId: 'd1',
      docNumber: '005/SPO/IGD/MHKN/2025',
      docTitle: 'SPO Test',
      docUnit: 'IGD',
      action: 'download',
      actionLabel: 'Unduh Salinan',
      actorId: 'u-igd',
      actorName: 'Ns. Ratna',
      actorRole: 'Kanit IGD',
      actorUnit: 'IGD',
      timestamp: '2026-11-25 10:00',
      details: 'Download test',
    },
  ];
  const withLog = buildMonthlyUsageTrends(docs, liveLogs, 'ALL', refDate);
  assert.equal(withLog[11].downloads, base[11].downloads + 1);
});

test('buildDepartmentActivity12m aggregates across all 8 hospital units and filterAuditLogs filters accurately', () => {
  const docs = [sampleDoc({ id: 'd1', unit: 'IGD', visitorsCount: 25 })];
  const logs: DocumentAuditEntry[] = [
    {
      id: 'a1',
      docId: 'd1',
      docNumber: '005/SPO/IGD/MHKN/2025',
      docTitle: 'SPO Pasien Jatuh',
      docUnit: 'IGD',
      action: 'approval',
      actionLabel: 'Persetujuan Alur',
      actorId: 'u-admin',
      actorName: 'dr. Hendra',
      actorRole: 'Admin QR',
      actorUnit: 'QR',
      timestamp: '2026-11-26 08:00',
      details: 'Disetujui Kadept Medis',
    },
    {
      id: 'a2',
      docId: 'd2',
      docNumber: '002/KEB/FMS/MHKN/2025',
      docTitle: 'Kebijakan B3',
      docUnit: 'FMS/GA',
      action: 'view',
      actionLabel: 'Melihat Dokumen',
      actorId: 'u-igd',
      actorName: 'Ns. Ratna',
      actorRole: 'Kanit IGD',
      actorUnit: 'IGD',
      timestamp: '2026-11-26 09:00',
      details: 'Melihat dokumen',
    },
  ];

  const dept = buildDepartmentActivity12m(docs, logs);
  assert.equal(dept.length, 8);
  const igd = dept.find((d) => d.unit === 'IGD');
  assert.ok(igd && igd.views >= 25 && igd.approvals >= 1);

  assert.equal(filterAuditLogs(logs, { action: 'approval' }).length, 1);
  assert.equal(filterAuditLogs(logs, { unit: 'FMS/GA' }).length, 1);
  assert.equal(filterAuditLogs(logs, { query: 'Hendra' }).length, 1);
});

test('buildPortalNotifications captures expiration and 6-stage workflow deadline alerts sorted by urgency', () => {
  const docs = [
    sampleDoc({
      id: 'doc-safe',
      stage: 'evaluation',
      expiryDate: '2029-01-01',
      lastReviewedAt: '2026-09-01',
    }),
    sampleDoc({
      id: 'doc-h1',
      stage: 'evaluation',
      expiryDate: '2026-12-10',
      lastReviewedAt: '2026-09-01',
    }),
    sampleDoc({
      id: 'doc-approver',
      stage: 'approver_review',
      workflowSubStatus: 'menunggu_persetujuan',
      createdAt: '2026-11-22',
    }),
    sampleDoc({
      id: 'doc-ready',
      stage: 'ready_to_print',
      workflowSubStatus: 'disetujui_qr_siap_cetak',
      createdAt: '2026-11-24',
    }),
    sampleDoc({
      id: 'doc-archived',
      stage: 'archived',
      expiryDate: '2025-01-01',
    }),
  ];

  const notifications = buildPortalNotifications(docs, refDate);
  assert.equal(notifications.length, 3);
  assert.ok(notifications.some((n) => n.category === 'expiry' && n.docId === 'doc-h1' && n.severity === 'critical'));
  assert.ok(notifications.some((n) => n.category === 'approval' && n.docId === 'doc-approver'));
  assert.ok(notifications.some((n) => n.category === 'approval' && n.docId === 'doc-ready'));
  assert.equal(notifications[0].severity, 'critical');
});

test('searchGlobalEntities searches across documents, projects (accreditation/Portal UMAN/training), and users', () => {
  const docs = [sampleDoc({ id: 'd-igd', title: 'SPO Triase IGD', unit: 'IGD' })];
  const accreditation: AccreditationItem[] = [
    {
      id: 'acc-1',
      standardCode: 'SKP 6',
      pokja: 'SKP',
      requirementTitle: 'Pengurangan Risiko Pasien Jatuh',
      requiredCategory: 'SPO',
      ownerUnit: 'IGD',
    },
  ];
  const umands: UmandRecord[] = [
    {
      id: 'umd-1',
      eventTitle: 'Sosialisasi SPO Triase IGD',
      unit: 'IGD',
      eventDate: '2026-11-10',
      location: 'Aula Lantai 3',
      undanganFile: 'u.pdf',
      materiFile: 'm.pdf',
      absensiFile: 'a.pdf',
      notulenSummary: 'Ringkasan rapat',
      dokumentasiFile: '', // Optional photo
      participantCount: 24,
      submittedBy: 'Ns. Ratna',
      createdAt: '2026-11-10',
    },
  ];
  const trainings: QrTraining[] = [
    {
      id: 'trn-1',
      title: 'Pelatihan Audit Internal IGD',
      date: '2026-12-02',
      trainer: 'dr. Hendra Wijaya',
      targetUnits: ['IGD'],
      materialFile: 'mat.pdf',
      status: 'Terjadwal',
      participants: 30,
      notes: 'Wajib',
    },
  ];
  const users: UserAccount[] = [adminUser, kanitUser];

  const res = searchGlobalEntities({
    query: 'IGD',
    documents: docs,
    accreditation,
    umands,
    trainings,
    users,
  });

  assert.equal(res.documents.length, 1);
  assert.equal(res.projects.length, 3);
  assert.equal(res.users.length, 1);
  assert.equal(res.users[0].id, 'u-igd');
});

test('buildControlledDocumentUrl encodes unique official controlled document deep-link parameters', () => {
  const doc = sampleDoc({
    id: 'doc-42',
    docNumber: '042/SPO/IGD/MHKN/2026',
    unit: 'IGD',
    version: 'v2.0',
  });
  const url = buildControlledDocumentUrl(doc, 'https://qr-portal.mayapadahospital.com');
  const parsed = new URL(url);
  assert.equal(parsed.origin, 'https://qr-portal.mayapadahospital.com');
  assert.equal(parsed.searchParams.get('doc'), 'doc-42');
  assert.equal(parsed.searchParams.get('ref'), '042/SPO/IGD/MHKN/2026');
  assert.equal(parsed.searchParams.get('unit'), 'IGD');
  assert.equal(parsed.searchParams.get('v'), 'v2.0');
});

test('buildMonthlyReportJson compiles current KPI metrics, charts datasets, and complete document statuses', () => {
  const docs = [
    sampleDoc({ id: 'd-ok', unit: 'IGD', expiryDate: '2028-06-01', lastReviewedAt: '2026-08-01', visitorsCount: 40 }),
    sampleDoc({ id: 'd-near', unit: 'ICU', category: 'Kebijakan', expiryDate: '2026-12-20', lastReviewedAt: '2026-08-01', visitorsCount: 15 }),
    sampleDoc({ id: 'd-appr', unit: 'Farmasi', stage: 'qr_review', visitorsCount: 5 }),
  ];

  const payload = buildMonthlyReportJson({
    documents: docs,
    umands: [],
    auditLogs: [],
    generatedBy: 'dr. Hendra Wijaya, MARS',
    generatedRole: 'Admin QR',
    referenceDate: refDate,
  });

  assert.equal(payload.metrics.totalDocuments, 3);
  assert.equal(payload.metrics.activeDocuments, 1);
  assert.equal(payload.metrics.nearExpiryDocuments, 1);
  assert.equal(payload.metrics.waitingApproval, 1);
  assert.equal(payload.metrics.totalVisitors, 60);
  assert.equal(payload.charts.unitBreakdown.length, 8);
  assert.equal(payload.charts.usageTrends12m.length, 12);
  assert.equal(payload.charts.departmentActivity12m.length, 8);
  assert.equal(payload.documentStatuses.length, 3);
});

test('excelService builds multi-sheet XLSX workbooks for Document Management and Audit Logs', () => {
  const docs = [sampleDoc({ id: 'd-xlsx', docNumber: '012/SPO/KEP/MHKN/2025' })];
  const docWb = buildDocumentsExcelWorkbook(docs, 'Semua Unit', refDate);
  assert.deepEqual(docWb.SheetNames, ['Daftar Dokumen', 'Ringkasan Unit']);
  assert.ok(docWb.Sheets['Daftar Dokumen']['!ref']);

  const logs: DocumentAuditEntry[] = [
    {
      id: 'log-1',
      docId: 'd-xlsx',
      docNumber: '012/SPO/KEP/MHKN/2025',
      docTitle: 'SPO Pengkajian Keperawatan',
      docUnit: 'Keperawatan',
      action: 'approval',
      actionLabel: 'Persetujuan Alur',
      actorId: 'u-admin',
      actorName: 'dr. Hendra Wijaya, MARS',
      actorRole: 'Admin QR',
      actorUnit: 'QR',
      timestamp: '2026-11-26 11:00',
      details: 'Verifikasi 3 tanda tangan manual lengkap',
    },
  ];
  const auditWb = buildAuditLogsExcelWorkbook(logs, refDate);
  assert.deepEqual(auditWb.SheetNames, ['Document Audit Log', 'Ringkasan Aksi']);
  assert.ok(auditWb.Sheets['Document Audit Log']['!ref']);
});

test('validateStageTransition enforces sequential 6-stage order and blocks skipping stages or unauthorized roles', () => {
  const draftDoc = sampleDoc({ stage: 'draft', unit: 'IGD' });
  // Cannot jump directly from draft to qr_review or evaluation
  assert.equal(validateStageTransition(draftDoc, 'qr_review', adminUser).ok, false);
  assert.equal(validateStageTransition(draftDoc, 'evaluation', adminUser).ok, false);
  // Only owner-unit KANIT can submit draft -> approver_review
  assert.equal(validateStageTransition(draftDoc, 'approver_review', kanitUser).ok, true);
  assert.equal(validateStageTransition(draftDoc, 'approver_review', otherKanitUser).ok, false);

  const approverDoc = sampleDoc({ stage: 'approver_review', unit: 'IGD' });
  assert.equal(validateStageTransition(approverDoc, 'qr_review', approverUser).ok, true);
  assert.equal(validateStageTransition(approverDoc, 'qr_review', kanitUser).ok, false);
  assert.equal(validateStageTransition(approverDoc, 'ready_to_print', approverUser).ok, false);

  const qrDoc = sampleDoc({ stage: 'qr_review', unit: 'IGD' });
  assert.equal(canReviewQr(adminUser), true);
  assert.equal(canReviewQr(approverUser), false);
  assert.equal(validateStageTransition(qrDoc, 'ready_to_print', adminUser).ok, true);
  assert.equal(validateStageTransition(qrDoc, 'ready_to_print', kanitUser).ok, false);

  const readyDoc = sampleDoc({ stage: 'ready_to_print', unit: 'IGD' });
  assert.equal(validateStageTransition(readyDoc, 'pending_verification', kanitUser).ok, true);
  assert.equal(validateStageTransition(readyDoc, 'pending_verification', otherKanitUser).ok, false);
  assert.equal(validateStageTransition(readyDoc, 'evaluation', adminUser).ok, false);
});

test('canFinalizeDocumentRelease blocks release on CC alone, allows optional empty UMAN photo, and tracks 5 release milestones', () => {
  const umandWithoutPhoto: UmandRecord = {
    id: 'umd-release-1',
    eventTitle: 'Sosialisasi SPO Triase IGD',
    unit: 'IGD',
    eventDate: '2026-11-26',
    location: 'Ruang Rapat IGD',
    relatedDocId: 'doc-rel',
    relatedDocNumber: '005/SPO/IGD/MHKN/2025',
    undanganFile: 'Undangan.pdf',
    materiFile: 'Materi.pdf',
    absensiFile: 'Absensi.pdf',
    notulenSummary: 'Seluruh staf IGD memahami prosedur baru.',
    dokumentasiFile: '', // Optional photo explicitly empty
    participantCount: 18,
    submittedBy: 'Ns. Ratna Dewi',
    createdAt: '2026-11-26',
  };

  // Scenario A: CC completed ONLY, without UMAN -> MUST remain blocked
  const ccOnlyDoc = sampleDoc({
    id: 'doc-rel',
    stage: 'pending_verification',
    ccCompleted: true,
    ccAppliedAt: '2026-11-26 10:00',
    ccAppliedBy: 'dr. Hendra Wijaya',
    postCcWordFileName: 'SPO_CC.docx',
    postCcPdfFileName: 'SPO_CC.pdf',
    qrReviewedAt: '2026-11-24 09:00',
    qrReviewedBy: 'dr. Hendra Wijaya',
    qrVerifiedAt: '2026-11-26 09:30',
    qrVerifiedBy: 'dr. Hendra Wijaya',
    linkedUmandId: undefined,
    socialized: false,
  });
  const blockedNoUmand = canFinalizeDocumentRelease(ccOnlyDoc, undefined);
  assert.equal(blockedNoUmand.ok, false);
  assert.ok(blockedNoUmand.missing.some((m) => m.includes('UMAN')));

  // Scenario B: UMAN recorded (with empty optional photo), but CC not done -> MUST remain blocked
  const noCcDoc = sampleDoc({
    id: 'doc-rel',
    stage: 'pending_verification',
    ccCompleted: false,
    postCcWordFileName: undefined,
    postCcPdfFileName: undefined,
    qrReviewedAt: '2026-11-24 09:00',
    linkedUmandId: umandWithoutPhoto.id,
    socialized: true,
  });
  const blockedNoCc = canFinalizeDocumentRelease(noCcDoc, umandWithoutPhoto);
  assert.equal(blockedNoCc.ok, false);
  assert.ok(blockedNoCc.missing.some((m) => m.includes('CC')));

  // Scenario C: All 3 manual TTD + QR verified + CC completed (Word & PDF) + UMAN recorded (empty optional photo) -> PASSES
  const readyDoc = {
    ...ccOnlyDoc,
    linkedUmandId: umandWithoutPhoto.id,
    socialized: true,
    socializedAt: '2026-11-26 11:00',
    socializedBy: 'Ns. Ratna Dewi',
  };
  const passed = canFinalizeDocumentRelease(readyDoc, umandWithoutPhoto);
  assert.equal(passed.ok, true);
  assert.equal(passed.missing.length, 0);

  // Verify 5-step milestone tracker outputs Tanggal, PIC, and Status for all 5 stages
  const milestones = getReleaseMilestones(readyDoc, umandWithoutPhoto);
  assert.equal(milestones.length, 5);
  assert.equal(milestones[0].label, 'Tanda Tangan Lengkap');
  assert.equal(milestones[0].completed, true);
  assert.equal(milestones[1].label, 'Verifikasi QR Selesai');
  assert.equal(milestones[1].completed, true);
  assert.equal(milestones[2].label, 'CC Selesai');
  assert.equal(milestones[2].completed, true);
  assert.equal(milestones[3].label, 'UMAN Tercatat');
  assert.equal(milestones[3].completed, true);
  assert.equal(milestones[4].label, 'Dokumen Rilis');
  assert.equal(milestones[4].completed, false);
});

test('Official CC stamping preserves aspect ratio and embeds CC into both real PDF and editable DOCX (not rasterized)', async () => {
  // Valid minimal 1x1 PNG binary (transparent pixel)
  const samplePngBase64 =
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const pngBytes = new Uint8Array(Buffer.from(samplePngBase64, 'base64'));
  const dims = readImageDimensionsFromBytes(pngBytes, 'image/png');
  assert.equal(dims.width, 1);
  assert.equal(dims.height, 1);

  // Verify exact proportional scaling (e.g. 600x240 stamp -> ratio 2.5 preserved)
  const scaled = computeProportionalCcDimensions(600, 240, 140, 62);
  assert.ok(Math.abs(scaled.width / scaled.height - 600 / 240) < 0.01);
  assert.ok(scaled.width <= 140 && scaled.height <= 62);

  const mockOfficialAsset: LoadedOfficialCcAsset = {
    fileName: 'cc-stamp-reference.png',
    mimeType: 'image/png',
    width: dims.width,
    height: dims.height,
    source: 'uploaded_slot',
    uploadedAt: '2026-11-26 10:00',
    bytes: pngBytes,
    dataUrl: `data:image/png;base64,${uint8ArrayToBase64(pngBytes)}`,
  };

  // 1. Real PDF stamping at bottom-right corner using pdf-lib
  const pdfDoc = await PDFDocument.create();
  pdfDoc.addPage([595.28, 841.89]); // A4
  const sourcePdfBytes = await pdfDoc.save();
  const stampedPdfBytes = await applyCcStampToPdfBytes(sourcePdfBytes, mockOfficialAsset);
  assert.ok(stampedPdfBytes.length > sourcePdfBytes.length, 'Stamped PDF must contain embedded CC image');
  const pdfHeader = Buffer.from(stampedPdfBytes.subarray(0, 5)).toString('ascii');
  assert.equal(pdfHeader, '%PDF-');

  // 2. Real Editable Word (.docx) stamping with bottom-right CC footer image
  const docWithCc = sampleDoc({
    docNumber: '012/SPO/IGD/MHKN/2026',
    title: 'SPO Pengendalian Dokumen Terkendali',
    controlCopyStampCode: 'CC-QR-2026-012',
  });
  const stampedDocxBytes = await generateCcStampedEditableDocxBytes(docWithCc, mockOfficialAsset);
  assert.ok(stampedDocxBytes.length > 2500, 'Stamped DOCX must be a valid OOXML package');
  // Verify ZIP PK header & editable OOXML XML entries (NOT rasterized image)
  assert.equal(stampedDocxBytes[0], 0x50);
  assert.equal(stampedDocxBytes[1], 0x4b);
  const rawAscii = Buffer.from(stampedDocxBytes).toString('latin1');
  assert.ok(rawAscii.includes('word/document.xml'), 'Word output must remain editable OOXML');
  assert.ok(rawAscii.includes('word/footer'), 'Word output must include footer with bottom-right CC');
});

test('buildPortalNotifications merges persisted workflow notifications and File Vault stores/retrieves binaries', async () => {
  const wfEvent: WorkflowEventNotification = {
    id: 'wf-cc_completed-doc-1',
    eventType: 'cc_completed',
    docId: 'doc-1',
    docNumber: '005/SPO/IGD/MHKN/2025',
    docTitle: 'SPO Penanganan Pasien Risiko Jatuh di IGD',
    unit: 'IGD',
    actorName: 'dr. Hendra Wijaya',
    badgeLabel: 'CC Selesai',
    title: 'Proses CC Selesai: SPO Penanganan Pasien Risiko Jatuh di IGD',
    description: 'Stempel CC resmi terpasang di kanan bawah Word & PDF.',
    severity: 'info',
    targetAction: 'approval_queue',
    createdAt: '2026-11-26 10:15',
  };

  const merged = buildPortalNotifications([sampleDoc({ expiryDate: '2029-01-01', lastReviewedAt: '2026-09-01' })], refDate, [wfEvent]);
  assert.ok(merged.some((n) => n.category === 'workflow' && n.id === wfEvent.id));

  // Verify File Vault put/get/delete round-trip
  const key = buildDocFileVaultKey('doc-1', 'post_cc_pdf');
  await putVaultFile({
    key,
    fileName: 'SPO_CC.pdf',
    mimeType: 'application/pdf',
    dataUrl: 'data:application/pdf;base64,JVBERi0xLjQ=',
    updatedAt: '2026-11-26 10:15',
  });
  const loaded = await getVaultFile(key);
  assert.equal(loaded?.fileName, 'SPO_CC.pdf');
  await deleteVaultFile(key);
  const deleted = await getVaultFile(key);
  assert.equal(deleted, null);
});

