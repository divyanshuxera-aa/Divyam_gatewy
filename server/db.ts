import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { PaymentStatus } from '../src/types.ts';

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
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.resolve(DATA_DIR, 'store.json');

const EMPTY_DB: DatabaseSchema = {
  orders: [],
  usedUtrs: {},
  webhooks: [],
  adminCredential: null,
};

let writeChain: Promise<unknown> = Promise.resolve();

function ensureDbFile(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
  if (!fs.existsSync(DB_PATH)) {
    fs.writeFileSync(DB_PATH, JSON.stringify(EMPTY_DB, null, 2), { encoding: 'utf8', mode: 0o600 });
  }
}

export function readDatabase(): DatabaseSchema {
  ensureDbFile();
  const raw = fs.readFileSync(DB_PATH, 'utf8');
  try {
    const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
    return {
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      usedUtrs: parsed.usedUtrs && typeof parsed.usedUtrs === 'object' ? parsed.usedUtrs : {},
      webhooks: Array.isArray(parsed.webhooks) ? parsed.webhooks : [],
      adminCredential: parsed.adminCredential ?? null,
    };
  } catch {
    return { ...EMPTY_DB, orders: [], usedUtrs: {}, webhooks: [] };
  }
}

function writeDatabaseAtomic(db: DatabaseSchema): void {
  ensureDbFile();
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
