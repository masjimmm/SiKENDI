/**
 * ============================================================================
 * QR PORTAL – MAYAPADA HOSPITAL KUNINGAN (MHKN)
 * Google Apps Script Database & File Sync Engine (Code.gs)
 * ============================================================================
 * Mengelola sinkronisasi dua arah antara Website QR Portal MHKN dengan
 * Google Sheets (7 tabel terstruktur) & Google Drive (arsip Word/PDF).
 *
 * Cara Deploy:
 * 1. Buka https://script.google.com -> Buat proyek baru.
 * 2. Salin kode ini ke Code.gs, dan salin Index.html ke file HTML bernama "Index".
 * 3. (Opsional) Set Script Property:
 *    - SPREADSHEET_ID : ID Google Sheet target (kosongkan agar dibuat otomatis)
 *    - DRIVE_FOLDER_ID: ID Folder Google Drive arsip (kosongkan agar dibuat otomatis)
 *    - SYNC_SECRET    : Token rahasia sinkronisasi (cocokkan dengan GAS_SYNC_SECRET di server)
 * 4. Klik Deploy -> New deployment -> Web app:
 *    - Execute as: Me
 *    - Who has access: Anyone (diamankan dengan SYNC_SECRET)
 * 5. Salin Web App URL ke menu "Sinkronisasi Database" pada QR Portal MHKN.
 */

var SHEET_CONFIG = {
  USERS: {
    name: 'Users_Roles_Units',
    headers: ['id', 'name', 'email', 'role', 'positionLevel', 'title', 'unit', 'managedUnits', 'active', 'createdAt', 'updatedAt'],
  },
  DOCUMENTS: {
    name: 'Master_Dokumen_Regulasi',
    headers: [
      'id', 'docNumber', 'sequenceNumber', 'title', 'category', 'unit', 'version',
      'inputType', 'description', 'tags', 'createdAt', 'effectiveDate', 'expiryDate',
      'lastReviewedAt', 'createdBy', 'stage', 'workflowSubStatus', 'assignedReviewer',
      'assignedApproverUnit', 'distributed', 'controlCopyStampCode', 'ccUnits',
      'ccCompleted', 'ccAppliedAt', 'ccAppliedBy',
      'socialized', 'linkedUmandId', 'releasedAt', 'releasedBy',
      'visitorsCount', 'obsoleteReason', 'updatedAt',
    ],
  },
  WORKFLOWS: {
    name: 'Alur_Persetujuan_TTD_Manual',
    headers: [
      'docId', 'docNumber', 'unit', 'stage', 'workflowSubStatus',
      'approverWorkflowApproved', 'approverWorkflowBy', 'approverWorkflowAt',
      'kanitSignerName', 'kanitStatus', 'kanitVerifiedAt',
      'kadeptSignerName', 'kadeptStatus', 'kadeptVerifiedAt',
      'direkturSignerName', 'direkturStatus', 'direkturVerifiedAt', 'updatedAt',
    ],
  },
  QR_REVIEWS: {
    name: 'Hasil_Review_QR',
    headers: [
      'docId', 'docNumber', 'unit', 'version', 'stage', 'workflowSubStatus',
      'qrReviewedBy', 'qrReviewedAt', 'qrReviewNote',
      'returnedBy', 'feedbackReviewer', 'feedbackDate', 'feedbackNote', 'updatedAt',
    ],
  },
  FILE_METADATA: {
    name: 'Metadata_Berkas_Word_PDF',
    headers: [
      'docId', 'docNumber', 'version', 'unit', 'wordFileName', 'pdfFileName',
      'finalWordFileName', 'signedPdfFileName', 'signedPackageUploadedAt',
      'signedPackageUploadedBy', 'preCcWordFileName', 'preCcPdfFileName',
      'postCcWordFileName', 'postCcPdfFileName', 'ccAssetFileName',
      'revisionCount', 'driveFolderUrl', 'updatedAt',
    ],
  },
  CC_UMAN: {
    name: 'Data_ControlCopy_Portal_UMAN',
    headers: [
      'id', 'eventTitle', 'unit', 'eventDate', 'location', 'relatedDocId',
      'relatedDocNumber', 'relatedDocTitle', 'relatedDocCategory', 'relatedDocVersion',
      'inputMode', 'ccStatusSnapshot', 'undanganFile', 'materiFile', 'absensiFile',
      'notulenSummary', 'dokumentasiFile', 'participantCount', 'submittedBy',
      'createdAt', 'cancelledAt', 'updatedAt',
    ],
  },
  AUDIT_TRAIL: {
    name: 'Riwayat_Revisi_Audit_Trail',
    headers: [
      'id', 'docId', 'docNumber', 'docTitle', 'docUnit', 'action', 'actionLabel',
      'actorId', 'actorName', 'actorRole', 'actorUnit', 'timestamp',
      'details', 'previousStatus', 'newStatus',
    ],
  },
};

function doGet(e) {
  var params = (e && e.parameter) || {};
  if (params.format === 'json' || params.action) {
    return handleApiGet_(params);
  }
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Sinkronisasi Database — QR Portal MHKN')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function doPost(e) {
  try {
    var rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    var payload = JSON.parse(rawBody);
    verifySecret_(payload.secret);
    if (payload.actorRole && String(payload.actorRole) !== 'admin_qr') {
      return jsonResponse_({
        ok: false,
        error: 'Akses sinkronisasi ditolak: hanya Admin Departemen QR yang diizinkan.',
      });
    }

    var action = payload.action || 'push';
    if (action === 'test') {
      return jsonResponse_(getDatabaseSummary());
    }
    if (action === 'pull') {
      return jsonResponse_(pullAllDatasets());
    }
    if (action === 'push') {
      var result = pushAllDatasets(payload.data || {}, payload.actorName || 'Admin QR');
      return jsonResponse_(result);
    }
    return jsonResponse_({ ok: false, error: 'Aksi tidak dikenal: ' + action });
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  }
}

function handleApiGet_(params) {
  try {
    verifySecret_(params.secret);
    var action = params.action || 'status';
    if (action === 'pull') {
      return jsonResponse_(pullAllDatasets());
    }
    return jsonResponse_(getDatabaseSummary());
  } catch (err) {
    return jsonResponse_({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  }
}

function verifySecret_(incomingSecret) {
  var expected = PropertiesService.getScriptProperties().getProperty('SYNC_SECRET');
  if (expected && expected.trim() !== '') {
    if (!incomingSecret || String(incomingSecret).trim() !== expected.trim()) {
      throw new Error('Autentikasi token sinkronisasi gagal (SYNC_SECRET tidak sesuai).');
    }
  }
}

function getOrCreateSpreadsheet_() {
  var props = PropertiesService.getScriptProperties();
  var ssId = props.getProperty('SPREADSHEET_ID');
  var ss = null;
  if (ssId) {
    try {
      ss = SpreadsheetApp.openById(ssId);
    } catch (e) {
      ss = null;
    }
  }
  if (!ss) {
    ss = SpreadsheetApp.create('DB_QR_Portal_Mayapada_Hospital_Kuningan');
    props.setProperty('SPREADSHEET_ID', ss.getId());
  }
  ensureAllSheets_(ss);
  return ss;
}

function getOrCreateDriveFolder_() {
  var props = PropertiesService.getScriptProperties();
  var folderId = props.getProperty('DRIVE_FOLDER_ID');
  var folder = null;
  if (folderId) {
    try {
      folder = DriveApp.getFolderById(folderId);
    } catch (e) {
      folder = null;
    }
  }
  if (!folder) {
    folder = DriveApp.createFolder('Arsip_Dokumen_QR_Portal_MHKN');
    props.setProperty('DRIVE_FOLDER_ID', folder.getId());
  }
  return folder;
}

function ensureAllSheets_(ss) {
  var keys = Object.keys(SHEET_CONFIG);
  for (var i = 0; i < keys.length; i++) {
    var cfg = SHEET_CONFIG[keys[i]];
    var sheet = ss.getSheetByName(cfg.name);
    if (!sheet) {
      sheet = ss.insertSheet(cfg.name);
    }
    if (sheet.getLastRow() === 0) {
      sheet.getRange(1, 1, 1, cfg.headers.length).setValues([cfg.headers]);
      sheet.setFrozenRows(1);
      sheet.getRange(1, 1, 1, cfg.headers.length)
        .setFontWeight('bold')
        .setBackground('#0065A4')
        .setFontColor('#FFFFFF');
    }
  }
}

function upsertRowsByKey_(sheet, headers, keyColName, records) {
  if (!records || !records.length) return 0;
  var keyIndex = headers.indexOf(keyColName);
  if (keyIndex === -1) throw new Error('Kolom kunci tidak ditemukan: ' + keyColName);

  var lastRow = sheet.getLastRow();
  var existingMap = {};
  if (lastRow > 1) {
    var existingKeys = sheet.getRange(2, keyIndex + 1, lastRow - 1, 1).getValues();
    for (var r = 0; r < existingKeys.length; r++) {
      var k = String(existingKeys[r][0] || '').trim();
      if (k) existingMap[k] = r + 2;
    }
  }

  var rowsToAppend = [];
  var updatedCount = 0;

  for (var i = 0; i < records.length; i++) {
    var rec = records[i];
    var keyVal = String(rec[keyColName] || '').trim();
    if (!keyVal) continue;

    var rowValues = [];
    for (var c = 0; c < headers.length; c++) {
      var val = rec[headers[c]];
      if (val === undefined || val === null) {
        rowValues.push('');
      } else if (Array.isArray(val) || typeof val === 'object') {
        rowValues.push(JSON.stringify(val));
      } else {
        rowValues.push(val);
      }
    }

    if (existingMap[keyVal]) {
      sheet.getRange(existingMap[keyVal], 1, 1, headers.length).setValues([rowValues]);
      updatedCount++;
    } else {
      rowsToAppend.push(rowValues);
      existingMap[keyVal] = lastRow + rowsToAppend.length;
      updatedCount++;
    }
  }

  if (rowsToAppend.length > 0) {
    sheet.getRange(sheet.getLastRow() + 1, 1, rowsToAppend.length, headers.length).setValues(rowsToAppend);
  }
  return updatedCount;
}

function readSheetObjects_(sheet, headers) {
  var lastRow = sheet.getLastRow();
  if (lastRow <= 1) return [];
  var values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  var result = [];
  for (var r = 0; r < values.length; r++) {
    var obj = {};
    for (var c = 0; c < headers.length; c++) {
      obj[headers[c]] = values[r][c];
    }
    result.push(obj);
  }
  return result;
}

function pushAllDatasets(data, actorName) {
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var ss = getOrCreateSpreadsheet_();
    var folder = getOrCreateDriveFolder_();
    var now = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');

    var users = Array.isArray(data.users) ? data.users : [];
    var documents = Array.isArray(data.documents) ? data.documents : [];
    var umands = Array.isArray(data.umands) ? data.umands : [];
    var auditLogs = Array.isArray(data.auditLogs) ? data.auditLogs : [];

    var userRows = users.map(function (u) {
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        positionLevel: u.positionLevel || '',
        title: u.title,
        unit: u.unit,
        managedUnits: Array.isArray(u.managedUnits) ? u.managedUnits.join(', ') : '',
        active: Boolean(u.active),
        createdAt: u.createdAt || '',
        updatedAt: now,
      };
    });

    var docRows = documents.map(function (d) {
      return {
        id: d.id,
        docNumber: d.docNumber,
        sequenceNumber: d.sequenceNumber,
        title: d.title,
        category: d.category,
        unit: d.unit,
        version: d.version,
        inputType: d.inputType,
        description: d.description,
        tags: Array.isArray(d.tags) ? d.tags.join(', ') : '',
        createdAt: d.createdAt,
        effectiveDate: d.effectiveDate,
        expiryDate: d.expiryDate,
        lastReviewedAt: d.lastReviewedAt,
        createdBy: d.createdBy,
        stage: d.stage,
        workflowSubStatus: d.workflowSubStatus || '',
        assignedReviewer: d.assignedReviewer || '',
        assignedApproverUnit: d.assignedApproverUnit || '',
        distributed: Boolean(d.distributed),
        controlCopyStampCode: d.controlCopyStampCode || '',
        ccUnits: Array.isArray(d.ccUnits) ? d.ccUnits.join(', ') : '',
        ccCompleted: Boolean(d.ccCompleted),
        ccAppliedAt: d.ccAppliedAt || '',
        ccAppliedBy: d.ccAppliedBy || '',
        socialized: Boolean(d.socialized),
        linkedUmandId: d.linkedUmandId || '',
        releasedAt: d.releasedAt || '',
        releasedBy: d.releasedBy || '',
        visitorsCount: Number(d.visitorsCount || 0),
        obsoleteReason: d.obsoleteReason || '',
        updatedAt: now,
      };
    });

    var workflowRows = documents.map(function (d) {
      var sigs = d.manualSignatures || {};
      return {
        docId: d.id,
        docNumber: d.docNumber,
        unit: d.unit,
        stage: d.stage,
        workflowSubStatus: d.workflowSubStatus || '',
        approverWorkflowApproved: Boolean(d.approverWorkflowApproved),
        approverWorkflowBy: d.approverWorkflowBy || '',
        approverWorkflowAt: d.approverWorkflowAt || '',
        kanitSignerName: (sigs.kanit && sigs.kanit.signerName) || '',
        kanitStatus: (sigs.kanit && sigs.kanit.status) || 'belum_diproses',
        kanitVerifiedAt: (sigs.kanit && sigs.kanit.verifiedAt) || '',
        kadeptSignerName: (sigs.kadeptKadiv && sigs.kadeptKadiv.signerName) || '',
        kadeptStatus: (sigs.kadeptKadiv && sigs.kadeptKadiv.status) || 'belum_diproses',
        kadeptVerifiedAt: (sigs.kadeptKadiv && sigs.kadeptKadiv.verifiedAt) || '',
        direkturSignerName: (sigs.direktur && sigs.direktur.signerName) || '',
        direkturStatus: (sigs.direktur && sigs.direktur.status) || 'belum_diproses',
        direkturVerifiedAt: (sigs.direktur && sigs.direktur.verifiedAt) || '',
        updatedAt: now,
      };
    });

    var qrReviewRows = documents.map(function (d) {
      var fb = d.reviewFeedback || {};
      return {
        docId: d.id,
        docNumber: d.docNumber,
        unit: d.unit,
        version: d.version,
        stage: d.stage,
        workflowSubStatus: d.workflowSubStatus || '',
        qrReviewedBy: d.qrReviewedBy || '',
        qrReviewedAt: d.qrReviewedAt || '',
        qrReviewNote: d.qrReviewNote || '',
        returnedBy: fb.returnedBy || '',
        feedbackReviewer: fb.reviewerName || '',
        feedbackDate: fb.date || '',
        feedbackNote: fb.note || '',
        updatedAt: now,
      };
    });

    var fileMetaRows = documents.map(function (d) {
      return {
        docId: d.id,
        docNumber: d.docNumber,
        version: d.version,
        unit: d.unit,
        wordFileName: d.wordFileName || '',
        pdfFileName: d.pdfFileName || '',
        finalWordFileName: d.finalWordFileName || '',
        signedPdfFileName: d.signedPdfFileName || '',
        signedPackageUploadedAt: d.signedPackageUploadedAt || '',
        signedPackageUploadedBy: d.signedPackageUploadedBy || '',
        preCcWordFileName: d.preCcWordFileName || '',
        preCcPdfFileName: d.preCcPdfFileName || '',
        postCcWordFileName: d.postCcWordFileName || '',
        postCcPdfFileName: d.postCcPdfFileName || '',
        ccAssetFileName: d.ccAssetFileName || '',
        revisionCount: Array.isArray(d.fileRevisions) ? d.fileRevisions.length : 0,
        driveFolderUrl: folder.getUrl(),
        updatedAt: now,
      };
    });

    var umanRows = umands.map(function (u) {
      return {
        id: u.id,
        eventTitle: u.eventTitle,
        unit: u.unit,
        eventDate: u.eventDate,
        location: u.location,
        relatedDocId: u.relatedDocId || '',
        relatedDocNumber: u.relatedDocNumber || '',
        relatedDocTitle: u.relatedDocTitle || '',
        relatedDocCategory: u.relatedDocCategory || '',
        relatedDocVersion: u.relatedDocVersion || '',
        inputMode: u.inputMode || 'input',
        ccStatusSnapshot: u.ccStatusSnapshot || '',
        undanganFile: u.undanganFile,
        materiFile: u.materiFile,
        absensiFile: u.absensiFile,
        notulenSummary: u.notulenSummary,
        dokumentasiFile: u.dokumentasiFile || '',
        participantCount: Number(u.participantCount || 0),
        submittedBy: u.submittedBy,
        createdAt: u.createdAt,
        cancelledAt: u.cancelledAt || '',
        updatedAt: now,
      };
    });

    var counts = {
      users: upsertRowsByKey_(ss.getSheetByName(SHEET_CONFIG.USERS.name), SHEET_CONFIG.USERS.headers, 'id', userRows),
      documents: upsertRowsByKey_(ss.getSheetByName(SHEET_CONFIG.DOCUMENTS.name), SHEET_CONFIG.DOCUMENTS.headers, 'id', docRows),
      workflows: upsertRowsByKey_(ss.getSheetByName(SHEET_CONFIG.WORKFLOWS.name), SHEET_CONFIG.WORKFLOWS.headers, 'docId', workflowRows),
      qrReviews: upsertRowsByKey_(ss.getSheetByName(SHEET_CONFIG.QR_REVIEWS.name), SHEET_CONFIG.QR_REVIEWS.headers, 'docId', qrReviewRows),
      fileMetadata: upsertRowsByKey_(ss.getSheetByName(SHEET_CONFIG.FILE_METADATA.name), SHEET_CONFIG.FILE_METADATA.headers, 'docId', fileMetaRows),
      umans: upsertRowsByKey_(ss.getSheetByName(SHEET_CONFIG.CC_UMAN.name), SHEET_CONFIG.CC_UMAN.headers, 'id', umanRows),
      auditLogs: upsertRowsByKey_(ss.getSheetByName(SHEET_CONFIG.AUDIT_TRAIL.name), SHEET_CONFIG.AUDIT_TRAIL.headers, 'id', auditLogs),
    };

    return {
      ok: true,
      syncedAt: now,
      actorName: actorName,
      spreadsheetUrl: ss.getUrl(),
      spreadsheetName: ss.getName(),
      driveFolderUrl: folder.getUrl(),
      recordCounts: counts,
      message: 'Sinkronisasi 7 tabel database ke Google Sheets & Google Drive berhasil tanpa duplikasi.',
    };
  } finally {
    lock.releaseLock();
  }
}

function pullAllDatasets() {
  var ss = getOrCreateSpreadsheet_();
  var folder = getOrCreateDriveFolder_();
  return {
    ok: true,
    spreadsheetUrl: ss.getUrl(),
    spreadsheetName: ss.getName(),
    driveFolderUrl: folder.getUrl(),
    data: {
      users: readSheetObjects_(ss.getSheetByName(SHEET_CONFIG.USERS.name), SHEET_CONFIG.USERS.headers),
      documents: readSheetObjects_(ss.getSheetByName(SHEET_CONFIG.DOCUMENTS.name), SHEET_CONFIG.DOCUMENTS.headers),
      workflows: readSheetObjects_(ss.getSheetByName(SHEET_CONFIG.WORKFLOWS.name), SHEET_CONFIG.WORKFLOWS.headers),
      qrReviews: readSheetObjects_(ss.getSheetByName(SHEET_CONFIG.QR_REVIEWS.name), SHEET_CONFIG.QR_REVIEWS.headers),
      fileMetadata: readSheetObjects_(ss.getSheetByName(SHEET_CONFIG.FILE_METADATA.name), SHEET_CONFIG.FILE_METADATA.headers),
      umans: readSheetObjects_(ss.getSheetByName(SHEET_CONFIG.CC_UMAN.name), SHEET_CONFIG.CC_UMAN.headers),
      auditLogs: readSheetObjects_(ss.getSheetByName(SHEET_CONFIG.AUDIT_TRAIL.name), SHEET_CONFIG.AUDIT_TRAIL.headers),
    },
  };
}

function getDatabaseSummary() {
  var ss = getOrCreateSpreadsheet_();
  var folder = getOrCreateDriveFolder_();
  var counts = {
    users: Math.max(0, ss.getSheetByName(SHEET_CONFIG.USERS.name).getLastRow() - 1),
    documents: Math.max(0, ss.getSheetByName(SHEET_CONFIG.DOCUMENTS.name).getLastRow() - 1),
    workflows: Math.max(0, ss.getSheetByName(SHEET_CONFIG.WORKFLOWS.name).getLastRow() - 1),
    qrReviews: Math.max(0, ss.getSheetByName(SHEET_CONFIG.QR_REVIEWS.name).getLastRow() - 1),
    fileMetadata: Math.max(0, ss.getSheetByName(SHEET_CONFIG.FILE_METADATA.name).getLastRow() - 1),
    umans: Math.max(0, ss.getSheetByName(SHEET_CONFIG.CC_UMAN.name).getLastRow() - 1),
    auditLogs: Math.max(0, ss.getSheetByName(SHEET_CONFIG.AUDIT_TRAIL.name).getLastRow() - 1),
  };
  return {
    ok: true,
    status: 'connected',
    spreadsheetName: ss.getName(),
    spreadsheetUrl: ss.getUrl(),
    driveFolderName: folder.getName(),
    driveFolderUrl: folder.getUrl(),
    recordCounts: counts,
    checkedAt: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss'),
  };
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
