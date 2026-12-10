import { DEFAULT_MASTER_UNITS } from '../data/masterData';
import type {
  DocumentAuditEntry,
  EmailReminderLog,
  HospitalDocument,
  PokjaFileRecord,
  UmandRecord,
  UnitMasterEntry,
  UserAccount,
  WorkflowEventNotification,
} from '../types/qr';
import { normalizeUserRole } from './documentLogic';

export const ACCOUNTS_STORAGE_KEY = 'sikendi_accounts_v1';

/**
 * Legacy seed unit IDs from v1 masterUnits so returning browsers automatically upgrade
 * to the 40 official Departemen & Unit from "Kode Divisi, Departemen dan Unit"
 * while keeping any custom admin-created units intact.
 */
const LEGACY_SEED_UNIT_IDS = new Set([
  'unit-igd',
  'unit-icu',
  'unit-kep',
  'unit-far',
  'unit-rad',
  'unit-lab',
  'unit-rm',
  'unit-fms',
  'unit-qr',
  'unit-k3',
  'unit-cssd',
  'unit-intensif',
  'unit-nq',
  'unit-mmck',
  'unit-ldr',
  'unit-ipd8',
  'unit-ipd7',
  'unit-ipd5',
  'unit-cathlab',
  'unit-ot',
  'unit-opd',
  'unit-ppi',
  'unit-hct',
  'unit-it',
  'unit-lgl',
  'unit-log',
  'unit-nd',
  'unit-adm',
  'unit-cc',
  'unit-fin',
  'unit-acc',
]);

/**
 * Upgrades persisted masterUnits to the latest official 40-unit MHKN schema
 * without discarding custom units added manually by Admin QR.
 */
export function upgradeMasterUnitsIfNeeded(
  existingUnits: UnitMasterEntry[] | undefined,
  currentVersion: number | undefined,
  targetVersion: number
): UnitMasterEntry[] {
  if (!Array.isArray(existingUnits) || existingUnits.length === 0) {
    return DEFAULT_MASTER_UNITS;
  }
  if (currentVersion === targetVersion) {
    return existingUnits;
  }

  const officialNamesLower = new Set(DEFAULT_MASTER_UNITS.map((u) => u.name.toLowerCase()));
  const customAdminUnits = existingUnits.filter(
    (u) =>
      !LEGACY_SEED_UNIT_IDS.has(u.id) &&
      !officialNamesLower.has(u.name.trim().toLowerCase())
  );

  return [...DEFAULT_MASTER_UNITS, ...customAdminUnits];
}

/**
 * Canonical account record normalizer shared by Create Account, Edit Account,
 * and server/local reconciliation so every profile has identical schema guarantees.
 */
export function normalizeCanonicalUserProfile(user: UserAccount): UserAccount {
  const normalizedRole = normalizeUserRole(user.role, user.positionLevel);
  const cleanUnit = (user.unit ?? '').trim() || 'Quality and Risk Management';
  const cleanManaged =
    normalizedRole === 'kadep' || normalizedRole === 'kadiv'
      ? Array.from(
          new Set(
            (user.managedUnits ?? [])
              .map((u) => u.trim())
              .filter(Boolean)
          )
        )
      : undefined;

  return {
    ...user,
    name: (user.name ?? '').trim(),
    email: (user.email ?? '').trim().toLowerCase(),
    role: normalizedRole,
    title: (user.title ?? '').trim(),
    unit: cleanUnit,
    managedUnits:
      normalizedRole === 'kadep' || normalizedRole === 'kadiv'
        ? cleanManaged && cleanManaged.length > 0
          ? cleanManaged
          : [cleanUnit]
        : undefined,
    active: Boolean(user.active),
  };
}

/**
 * Dedicated lightweight localStorage store for accounts so edits are NEVER lost
 * even if the main document state blob exceeds browser storage quota.
 */
export function readDedicatedAccountsStorage(): UserAccount[] | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(ACCOUNTS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    return parsed as UserAccount[];
  } catch {
    return null;
  }
}

export function writeDedicatedAccountsStorage(users: UserAccount[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(users));
  } catch {
    // Best-effort local mirror; server DB remains authoritative
  }
}

/**
 * Merges authoritative server account records with any local credential hashes
 * (for offline resilience only) while strictly preferring server profile fields
 * (name, email, role, positionLevel, title, unit, managedUnits, active).
 */
export function mergeServerAccountsWithLocal(
  serverUsers: UserAccount[],
  localUsers: UserAccount[]
): UserAccount[] {
  const localById = new Map(localUsers.map((u) => [u.id, u]));
  return serverUsers.map((srv) => {
    const local = localById.get(srv.id);
    return normalizeCanonicalUserProfile({
      ...srv,
      password: '',
      passwordHash: local?.passwordHash,
      passwordSalt: local?.passwordSalt,
    });
  });
}

function replaceExactName(
  value: string | undefined,
  oldName: string,
  newName: string
): string | undefined {
  if (!value) return value;
  return value.trim() === oldName ? newName : value;
}

function replaceNameSubstring(text: string, oldName: string, newName: string): string {
  if (!oldName || oldName === newName || !text.includes(oldName)) return text;
  return text.split(oldName).join(newName);
}

export interface IdentitySyncSlice {
  users: UserAccount[];
  documents: HospitalDocument[];
  auditLogs: DocumentAuditEntry[];
  workflowNotifications: WorkflowEventNotification[];
  umands: UmandRecord[];
  pokjaFiles: PokjaFileRecord[];
  reminders: EmailReminderLog[];
}

/**
 * Synchronizes an updated user's identity (name, title, unit) across all related
 * entities: documents, workflow history, review comments/feedback, access logs,
 * manual signatures, audit trail, notifications, UMAN records, Pokja files, and reminders.
 */
export function propagateUserIdentityChange<T extends IdentitySyncSlice>(
  state: T,
  oldUser: Pick<UserAccount, 'id' | 'name' | 'title' | 'unit'>,
  nextUser: Pick<UserAccount, 'id' | 'name' | 'title' | 'unit'>
): T {
  const oldName = oldUser.name.trim();
  const newName = nextUser.name.trim();
  const oldTitle = oldUser.title.trim();
  const newTitle = nextUser.title.trim();
  const newUnit = nextUser.unit.trim();

  if (!oldName || !newName) return state;
  if (oldName === newName && oldTitle === newTitle && oldUser.unit === nextUser.unit) {
    return state;
  }

  const updateSigner = <S extends { signerName: string; signerTitle: string; verifiedBy?: string }>(
    signer: S
  ): S => {
    const isSigner = signer.signerName.trim() === oldName;
    const isVerifier = signer.verifiedBy?.trim() === oldName;
    if (!isSigner && !isVerifier) return signer;
    return {
      ...signer,
      signerName: isSigner ? newName : signer.signerName,
      signerTitle: isSigner && signer.signerTitle.trim() === oldTitle ? newTitle : signer.signerTitle,
      verifiedBy: isVerifier ? newName : signer.verifiedBy,
    };
  };

  const documents = state.documents.map((doc) => ({
    ...doc,
    createdBy: replaceExactName(doc.createdBy, oldName, newName) ?? doc.createdBy,
    picInputName: replaceExactName(doc.picInputName, oldName, newName),
    assignedReviewer:
      replaceExactName(doc.assignedReviewer, oldName, newName) ?? doc.assignedReviewer,
    assignedApproverUnit: replaceExactName(doc.assignedApproverUnit, oldName, newName),
    kadepApprovedBy: replaceExactName(doc.kadepApprovedBy, oldName, newName),
    kadivApprovedBy: replaceExactName(doc.kadivApprovedBy, oldName, newName),
    approverWorkflowBy: replaceExactName(doc.approverWorkflowBy, oldName, newName),
    qrReviewedBy: replaceExactName(doc.qrReviewedBy, oldName, newName),
    qrVerifiedBy: replaceExactName(doc.qrVerifiedBy, oldName, newName),
    ccAppliedBy: replaceExactName(doc.ccAppliedBy, oldName, newName),
    releasedBy: replaceExactName(doc.releasedBy, oldName, newName),
    socializedBy: replaceExactName(doc.socializedBy, oldName, newName),
    approverEditedBy: replaceExactName(doc.approverEditedBy, oldName, newName),
    signedPackageUploadedBy: replaceExactName(doc.signedPackageUploadedBy, oldName, newName),
    manualSignatures: {
      kanit: updateSigner(doc.manualSignatures.kanit),
      kadeptKadiv: updateSigner(doc.manualSignatures.kadeptKadiv),
      direktur: updateSigner(doc.manualSignatures.direktur),
    },
    history: doc.history.map((h) =>
      h.actorName.trim() === oldName
        ? {
            ...h,
            actorName: newName,
            actorRole: h.actorRole.trim() === oldTitle ? newTitle : h.actorRole,
          }
        : h
    ),
    reviewComments: (doc.reviewComments ?? []).map((c) =>
      c.authorId === nextUser.id || c.authorName.trim() === oldName
        ? {
            ...c,
            authorName: newName,
            authorRole: c.authorRole.trim() === oldTitle ? newTitle : c.authorRole,
          }
        : c
    ),
    reviewFeedback: doc.reviewFeedback
      ? doc.reviewFeedback.reviewerName.trim() === oldName
        ? {
            ...doc.reviewFeedback,
            reviewerName: newName,
            reviewerRole:
              doc.reviewFeedback.reviewerRole.trim() === oldTitle
                ? newTitle
                : doc.reviewFeedback.reviewerRole,
          }
        : doc.reviewFeedback
      : undefined,
    accessLogs: doc.accessLogs.map((log) =>
      log.userId === nextUser.id || log.userName.trim() === oldName
        ? {
            ...log,
            userName: newName,
            userUnit: log.userId === nextUser.id ? newUnit : log.userUnit,
          }
        : log
    ),
  }));

  const auditLogs = state.auditLogs.map((entry) =>
    entry.actorId === nextUser.id || entry.actorName.trim() === oldName
      ? {
          ...entry,
          actorName: newName,
          actorRole: entry.actorRole.trim() === oldTitle ? newTitle : entry.actorRole,
          actorUnit: entry.actorId === nextUser.id ? newUnit : entry.actorUnit,
        }
      : entry
  );

  const workflowNotifications = state.workflowNotifications.map((notif) => ({
    ...notif,
    actorName: notif.actorName.trim() === oldName ? newName : notif.actorName,
    title: replaceNameSubstring(notif.title, oldName, newName),
    description: replaceNameSubstring(notif.description, oldName, newName),
  }));

  const umands = state.umands.map((u) =>
    u.submittedBy.trim() === oldName ? { ...u, submittedBy: newName } : u
  );

  const pokjaFiles = state.pokjaFiles.map((f) =>
    f.uploadedBy.trim() === oldName ? { ...f, uploadedBy: newName } : f
  );

  const reminders = state.reminders.map((r) =>
    r.sentBy.trim() === oldName ? { ...r, sentBy: newName } : r
  );

  return {
    ...state,
    documents,
    auditLogs,
    workflowNotifications,
    umands,
    pokjaFiles,
    reminders,
  };
}
