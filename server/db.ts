import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { KeyUpdateAction, PaymentStatus } from '../src/types.ts';

export interface StoredOrder {
  orderId: string;
  gatewayOrderId: string | null;
  productName: string;
  amount: number;
  currency: 'INR';
  status: PaymentStatus;
  checkoutUrl: string | null;
  qrUrl: string | null;
  upiIntent: string | null;
  upiId: string | null;
  payeeName: string | null;
  utr: string | null;
  gatewayTxnId: string | null;
  senderName: string | null;
  customerName: string | null;
  customerPhone: string | null;
  errorMessage: string | null;
  verificationSource: 'webhook' | 's2s_verify' | null;
  licenseKey: string | null;
  createdAt: string;
  updatedAt: string;
  verifiedAt: string | null;
}

export interface StoredWebhookLog {
  id: string;
  receivedAt: string;
  orderId: string | null;
  gatewayOrderId: string | null;
  signatureValid: boolean;
  outcome: string;
}

export interface ActiveKeyRecord {
  currentKey: string;
  isActive: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface StoredKeyHistoryEntry {
  id: string;
  previousKeyMasked: string;
  newKeyMasked: string;
  action: KeyUpdateAction;
  updatedBy: string;
  updatedAt: string;
}

export interface AdminCredentialRecord {
  salt: string;
  hash: string;
  createdAt: string;
}

interface DatabaseSchema {
  orders: StoredOrder[];
  usedUtrs: Record<string, string>;
  webhooks: StoredWebhookLog[];
  adminCredential: AdminCredentialRecord | null;
  activeKeyConfig: ActiveKeyRecord | null;
  keyUpdateHistory: StoredKeyHistoryEntry[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.resolve(DATA_DIR, 'store.json');

const EMPTY_DB: DatabaseSchema = {
  orders: [],
  usedUtrs: {},
  webhooks: [],
  adminCredential: null,
  activeKeyConfig: null,
  keyUpdateHistory: [],
};

let writeChain: Promise<unknown> = Promise.resolve();

function createInitialKeyConfig(): ActiveKeyRecord {
  return {
    currentKey: generateLicenseKey(),
    isActive: true,
    updatedAt: new Date().toISOString(),
    updatedBy: 'System',
  };
}

function ensureDbFile(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
  if (!fs.existsSync(DB_PATH)) {
    const initialKey = createInitialKeyConfig();
    const seeded: DatabaseSchema = {
      ...EMPTY_DB,
      activeKeyConfig: initialKey,
      keyUpdateHistory: [
        {
          id: `KH-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
          previousKeyMasked: '—',
          newKeyMasked: maskLicenseKey(initialKey.currentKey),
          action: 'INITIALIZED',
          updatedBy: 'System',
          updatedAt: initialKey.updatedAt,
        },
      ],
    };
    fs.writeFileSync(DB_PATH, JSON.stringify(seeded, null, 2), { encoding: 'utf8', mode: 0o600 });
  }
}

export function readDatabase(): DatabaseSchema {
  ensureDbFile();
  const raw = fs.readFileSync(DB_PATH, 'utf8');
  try {
    const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
    let activeKeyConfig = parsed.activeKeyConfig ?? null;
    const keyUpdateHistory = Array.isArray(parsed.keyUpdateHistory) ? parsed.keyUpdateHistory : [];

    // Seamless upgrade for pre-existing database files without an active key record
    if (
      !activeKeyConfig ||
      typeof activeKeyConfig.currentKey !== 'string' ||
      !activeKeyConfig.currentKey.trim()
    ) {
      activeKeyConfig = createInitialKeyConfig();
      const upgraded: DatabaseSchema = {
        orders: Array.isArray(parsed.orders) ? parsed.orders : [],
        usedUtrs: parsed.usedUtrs && typeof parsed.usedUtrs === 'object' ? parsed.usedUtrs : {},
        webhooks: Array.isArray(parsed.webhooks) ? parsed.webhooks : [],
        adminCredential: parsed.adminCredential ?? null,
        activeKeyConfig,
        keyUpdateHistory: [
          {
            id: `KH-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            previousKeyMasked: '—',
            newKeyMasked: maskLicenseKey(activeKeyConfig.currentKey),
            action: 'INITIALIZED',
            updatedBy: 'System',
            updatedAt: activeKeyConfig.updatedAt,
          },
          ...keyUpdateHistory,
        ],
      };
      writeDatabaseAtomic(upgraded);
      return upgraded;
    }

    return {
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      usedUtrs: parsed.usedUtrs && typeof parsed.usedUtrs === 'object' ? parsed.usedUtrs : {},
      webhooks: Array.isArray(parsed.webhooks) ? parsed.webhooks : [],
      adminCredential: parsed.adminCredential ?? null,
      activeKeyConfig: {
        currentKey: activeKeyConfig.currentKey,
        isActive: activeKeyConfig.isActive !== false,
        updatedAt: activeKeyConfig.updatedAt || new Date().toISOString(),
        updatedBy: activeKeyConfig.updatedBy || 'System',
      },
      keyUpdateHistory,
    };
  } catch {
    const fallbackKey = createInitialKeyConfig();
    return {
      ...EMPTY_DB,
      orders: [],
      usedUtrs: {},
      webhooks: [],
      activeKeyConfig: fallbackKey,
      keyUpdateHistory: [],
    };
  }
}

function writeDatabaseAtomic(db: DatabaseSchema): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
  const tempPath = path.resolve(DATA_DIR, `store.${process.pid}.${Date.now()}.tmp`);
  fs.writeFileSync(tempPath, JSON.stringify(db, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tempPath, DB_PATH);
}

export function withDatabaseTransaction<T>(mutator: (db: DatabaseSchema) => T): Promise<T> {
  const next = writeChain.then(() => {
    const db = readDatabase();
    const result = mutator(db);
    writeDatabaseAtomic(db);
    return result;
  });
  writeChain = next.catch(() => {});
  return next;
}

export function generateOrderId(): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `DBOSS-${ts}-${rand}`;
}

export function generateLicenseKey(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const makeGroup = (length: number) => {
    const bytes = crypto.randomBytes(length);
    let out = '';
    for (let i = 0; i < length; i++) {
      out += alphabet[bytes[i] % alphabet.length];
    }
    return out;
  };
  return `DIVYAM-BOSS-${makeGroup(4)}-${makeGroup(4)}-${makeGroup(4)}`;
}

export function maskLicenseKey(rawKey: string | null | undefined): string {
  if (!rawKey) return '—';
  const key = rawKey.trim();
  if (!key) return '—';
  if (key.length <= 6) {
    return `${key.slice(0, 1)}${'•'.repeat(Math.max(key.length - 2, 2))}${key.slice(-1)}`;
  }
  const parts = key.split('-');
  if (parts.length >= 3) {
    const last = parts[parts.length - 1];
    const head = parts.slice(0, -2).join('-');
    return `${head}-••••-${last.slice(-4)}`;
  }
  return `${key.slice(0, 4)}${'•'.repeat(Math.min(Math.max(key.length - 8, 4), 8))}${key.slice(-4)}`;
}

export function sanitizeAndValidateLicenseKey(raw: unknown): {
  ok: boolean;
  value?: string;
  error?: string;
} {
  if (typeof raw !== 'string') {
    return { ok: false, error: 'License key must be a text string.' };
  }
  const trimmed = raw.trim();
  if (trimmed.length < 6 || trimmed.length > 64) {
    return { ok: false, error: 'License key must be between 6 and 64 characters long.' };
  }
  if (!/^[A-Za-z0-9._-]+$/.test(trimmed)) {
    return {
      ok: false,
      error: 'License key may only contain letters, numbers, hyphens (-), underscores (_), and dots (.).',
    };
  }
  return { ok: true, value: trimmed };
}

export function getActiveKeyConfig(): ActiveKeyRecord {
  const db = readDatabase();
  if (db.activeKeyConfig) {
    return db.activeKeyConfig;
  }
  return createInitialKeyConfig();
}

export function findOrderById(orderId: string): StoredOrder | undefined {
  const db = readDatabase();
  return db.orders.find((o) => o.orderId === orderId);
}

export function appendWebhookLog(
  entry: Omit<StoredWebhookLog, 'id' | 'receivedAt'>,
): Promise<void> {
  return withDatabaseTransaction((db) => {
    db.webhooks.unshift({
      id: `WH-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      receivedAt: new Date().toISOString(),
      ...entry,
    });
    if (db.webhooks.length > 100) {
      db.webhooks = db.webhooks.slice(0, 100);
    }
  });
}

export function hashPasswordScrypt(password: string): AdminCredentialRecord {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return {
    salt,
    hash,
    createdAt: new Date().toISOString(),
  };
}

export function verifyPasswordScrypt(password: string, record: AdminCredentialRecord): boolean {
  const derived = crypto.scryptSync(password, record.salt, 64);
  const stored = Buffer.from(record.hash, 'hex');
  if (derived.length !== stored.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, stored);
}
