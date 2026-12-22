import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  appendWebhookLog,
  findOrderById,
  generateOrderId,
  getActiveKeyConfig,
  hashPasswordScrypt,
  maskLicenseKey,
  readDatabase,
  sanitizeAndValidateLicenseKey,
  verifyPasswordScrypt,
  withDatabaseTransaction,
  type StoredOrder,
} from './server/db.ts';
import {
  createFamGatewayOrder,
  isFamGatewayConfigured,
  verifyFamGatewayOrder,
  verifyFamGatewayWebhookSignature,
} from './server/famgateway.ts';
import type {
  AdminOverviewResponse,
  KeyManagementState,
  KeyUpdateAction,
  OrderResponse,
  PublicConfig,
} from './src/types.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const PRODUCT_NAME = 'DIVYAM BOSS Premium Key';
const PRODUCT_PRICE_INR = 1;
const PRODUCT_VALIDITY = 'Lifetime';

// In-memory admin sessions (tokens held only in client React memory, sent via Bearer header)
const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const adminSessions = new Map<string, { adminId: string; expiresAt: number }>();

// Lightweight sliding-window rate limiter
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= maxRequests) {
    return false;
  }
  bucket.count += 1;
  return true;
}

function getClientIp(req: Request): string {
  const forwarded = req.header('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

function verifyEnvPasscode(input: string, configured: string): boolean {
  const inputHash = crypto.createHash('sha256').update(input, 'utf8').digest();
  const configuredHash = crypto.createHash('sha256').update(configured, 'utf8').digest();
  return crypto.timingSafeEqual(inputHash, configuredHash);
}

function extractBearerToken(req: Request): string | null {
  const header = req.header('authorization') || '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  const session = adminSessions.get(token);
  if (!session || Date.now() > session.expiresAt) {
    if (session) adminSessions.delete(token);
    res.status(401).json({ error: 'Admin session expired. Please sign in again.' });
    return;
  }
  res.locals.adminId = session.adminId;
  next();
}

function buildKeyManagementState(): KeyManagementState {
  const db = readDatabase();
  const active = db.activeKeyConfig ?? getActiveKeyConfig();
  return {
    currentKey: active.currentKey,
    isActive: active.isActive,
    updatedAt: active.updatedAt,
    updatedBy: active.updatedBy,
    history: db.keyUpdateHistory.slice(0, 50),
  };
}

function toOrderResponse(order: StoredOrder): OrderResponse {
  // STRICT: Never reveal a license key unless verified payment succeeded server-side
  const isVerifiedPaid = order.status === 'SUCCESS' && Boolean(order.verifiedAt);
  const activeKey = isVerifiedPaid ? getActiveKeyConfig() : null;
  const effectiveKey =
    isVerifiedPaid && activeKey && activeKey.isActive && activeKey.currentKey
      ? activeKey.currentKey
      : null;

  const errorMessage =
    isVerifiedPaid && activeKey && !activeKey.isActive
      ? 'Payment verified, but key delivery is currently paused by the administrator. Please check back or contact support with your Order ID.'
      : order.errorMessage;

  return {
    orderId: order.orderId,
    gatewayOrderId: order.gatewayOrderId,
    productName: order.productName,
    amount: order.amount,
    currency: order.currency,
    status: order.status,
    checkoutUrl: order.checkoutUrl,
    qrUrl: order.qrUrl,
    upiIntent: order.upiIntent,
    upiId: order.upiId,
    payeeName: order.payeeName,
    utr: order.utr,
    errorMessage,
    gatewayConfigured: isFamGatewayConfigured(),
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    verifiedAt: order.verifiedAt,
    licenseKey: effectiveKey,
  };
}

async function applyVerifiedPayment(params: {
  matchBy: 'orderId' | 'gatewayOrderId';
  id: string;
  amount: number | null;
  utr: string | null;
  gatewayTxnId: string | null;
  senderName: string | null;
  source: 'webhook' | 's2s_verify';
  expectedUtr?: string | null;
}): Promise<{ ok: boolean; code: number; message?: string; order?: StoredOrder }> {
  return withDatabaseTransaction((db) => {
    const order =
      params.matchBy === 'orderId'
        ? db.orders.find((o) => o.orderId === params.id)
        : db.orders.find((o) => o.gatewayOrderId === params.id);

    if (!order) {
      return { ok: false, code: 404, message: 'Order not found.' };
    }

    // Idempotent replay: already verified successfully
    if (order.status === 'SUCCESS' && order.verifiedAt && order.licenseKey) {
      return { ok: true, code: 200, order };
    }

    // Amount check: must match or exceed the expected ₹1 price
    if (params.amount === null || !Number.isFinite(params.amount) || params.amount < order.amount) {
      order.status = 'VERIFICATION_ERROR';
      order.errorMessage = `Verified amount (₹${params.amount ?? 'unknown'}) does not match required ₹${order.amount}.`;
      order.updatedAt = new Date().toISOString();
      return { ok: false, code: 400, message: order.errorMessage, order };
    }

    // Optional manual UTR cross-check
    const normalizedUtr = params.utr ? params.utr.trim().toUpperCase() : null;
    if (params.expectedUtr && normalizedUtr) {
      const provided = params.expectedUtr.trim().toUpperCase();
      if (provided !== normalizedUtr) {
        return {
          ok: false,
          code: 400,
          message: 'Entered UTR does not match the transaction verified by FamGateway.',
          order,
        };
      }
    }

    // Duplicate UTR protection (prevents double-claiming a single UPI payment across two orders)
    if (normalizedUtr) {
      const existingOwner = db.usedUtrs[normalizedUtr];
      if (existingOwner && existingOwner !== order.orderId) {
        order.status = 'VERIFICATION_ERROR';
        order.errorMessage = 'Duplicate transaction detected: this UTR was already redeemed on another order.';
        order.updatedAt = new Date().toISOString();
        return { ok: false, code: 409, message: order.errorMessage, order };
      }
      db.usedUtrs[normalizedUtr] = order.orderId;
    }

    const now = new Date().toISOString();
    order.status = 'SUCCESS';
    order.utr = normalizedUtr ?? order.utr;
    order.gatewayTxnId = params.gatewayTxnId ?? order.gatewayTxnId;
    order.senderName = params.senderName ?? order.senderName;
    order.verificationSource = params.source;
    order.verifiedAt = now;
    order.updatedAt = now;

    // Assign strictly from the central active key configuration (never hardcoded or inactive)
    const activeKey = db.activeKeyConfig;
    if (activeKey && activeKey.isActive && activeKey.currentKey) {
      order.licenseKey = activeKey.currentKey;
      order.errorMessage = null;
    } else {
      order.licenseKey = null;
      order.errorMessage =
        'Payment verified, but key delivery is currently paused by the administrator.';
    }

    return { ok: true, code: 200, order };
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Baseline security headers (avoid X-Frame-Options because app runs inside an iframe)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // ---------------------------------------------------------------------------
  // 1. Authenticated FamGateway Webhook (must use raw body BEFORE express.json)
  // ---------------------------------------------------------------------------
  app.post(
    '/api/webhooks/famgateway',
    express.raw({ type: '*/*', limit: '256kb' }),
    async (req: Request, res: Response) => {
      if (!isFamGatewayConfigured()) {
        res.status(503).json({ error: 'FamGateway API key is not configured.' });
        return;
      }

      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('', 'utf8');
      const signature = req.header('x-famgateway-signature');
      const signatureValid = verifyFamGatewayWebhookSignature(rawBody, signature);

      if (!signatureValid) {
        await appendWebhookLog({
          orderId: null,
          gatewayOrderId: null,
          signatureValid: false,
          outcome: 'Rejected: invalid HMAC-SHA256 signature',
        });
        res.status(400).json({ error: 'Invalid webhook signature.' });
        return;
      }

      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
      } catch {
        await appendWebhookLog({
          orderId: null,
          gatewayOrderId: null,
          signatureValid: true,
          outcome: 'Rejected: malformed JSON body',
        });
        res.status(400).json({ error: 'Malformed webhook payload.' });
        return;
      }

      const dataObj =
        payload.data && typeof payload.data === 'object'
          ? (payload.data as Record<string, unknown>)
          : payload;

      const gatewayOrderId =
        typeof dataObj.order_id === 'string'
          ? dataObj.order_id
          : typeof payload.order_id === 'string'
            ? payload.order_id
            : '';

      if (!gatewayOrderId) {
        await appendWebhookLog({
          orderId: null,
          gatewayOrderId: null,
          signatureValid: true,
          outcome: 'Ignored: missing order_id',
        });
        res.status(400).json({ error: 'Missing order_id.' });
        return;
      }

      const statusRaw = String(payload.status || dataObj.status || '').toUpperCase();
      const isSuccess = statusRaw === 'SUCCESS' || payload.success === true;
      const utr =
        typeof dataObj.utr === 'string'
          ? dataObj.utr
          : typeof payload.utr === 'string'
            ? payload.utr
            : null;
      const amountRaw = dataObj.amount ?? payload.amount;
      const parsedAmount = amountRaw !== undefined ? Number(amountRaw) : null;
      const txnId =
        typeof dataObj.transaction_id === 'string' ? dataObj.transaction_id : null;
      const senderName =
        typeof dataObj.sender_name === 'string' ? dataObj.sender_name : null;

      if (isSuccess) {
        const result = await applyVerifiedPayment({
          matchBy: 'gatewayOrderId',
          id: gatewayOrderId,
          amount: parsedAmount !== null && Number.isFinite(parsedAmount) ? parsedAmount : null,
          utr,
          gatewayTxnId: txnId,
          senderName,
          source: 'webhook',
        });

        await appendWebhookLog({
          orderId: result.order?.orderId ?? null,
          gatewayOrderId,
          signatureValid: true,
          outcome: result.ok
            ? 'Verified & license key provisioned'
            : `Blocked: ${result.message ?? 'verification failed'}`,
        });

        res.status(result.code).json({
          received: true,
          verified: result.ok,
          message: result.message ?? 'ok',
        });
        return;
      }

      if (statusRaw === 'FAILED' || statusRaw === 'EXPIRED' || statusRaw === 'CANCELLED') {
        const updatedOrder = await withDatabaseTransaction((db) => {
          const ord = db.orders.find((o) => o.gatewayOrderId === gatewayOrderId);
          if (!ord || ord.status === 'SUCCESS') return ord ?? null;
          ord.status = statusRaw === 'CANCELLED' ? 'CANCELLED' : 'FAILED';
          ord.errorMessage =
            statusRaw === 'EXPIRED'
              ? 'Payment session expired.'
              : 'Payment failed at FamGateway.';
          ord.updatedAt = new Date().toISOString();
          return ord;
        });

        await appendWebhookLog({
          orderId: updatedOrder?.orderId ?? null,
          gatewayOrderId,
          signatureValid: true,
          outcome: `Updated order status to ${statusRaw}`,
        });
        res.status(200).json({ received: true });
        return;
      }

      await appendWebhookLog({
        orderId: null,
        gatewayOrderId,
        signatureValid: true,
        outcome: `Acknowledged status: ${statusRaw || 'UNKNOWN'}`,
      });
      res.status(200).json({ received: true });
    },
  );

  app.use(express.json({ limit: '64kb' }));

  // ---------------------------------------------------------------------------
  // 2. Public Storefront & Payment Endpoints
  // ---------------------------------------------------------------------------
  app.get('/api/config', (_req: Request, res: Response) => {
    const activeKey = getActiveKeyConfig();
    const config: PublicConfig = {
      productName: PRODUCT_NAME,
      priceInr: PRODUCT_PRICE_INR,
      validity: PRODUCT_VALIDITY,
      gatewayConfigured: isFamGatewayConfigured(),
      gatewayName: 'FamGateway',
      keyAvailable: activeKey.isActive && Boolean(activeKey.currentKey),
    };
    res.json(config);
  });

  app.post('/api/orders/create', async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`create:${ip}`, 20, 60_000)) {
      res.status(429).json({ error: 'Too many order requests. Please wait a moment.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const customerName =
      typeof body.customerName === 'string' && body.customerName.trim()
        ? body.customerName.trim().slice(0, 80)
        : undefined;
    const customerPhoneRaw =
      typeof body.customerPhone === 'string' ? body.customerPhone.replace(/\D/g, '').slice(0, 15) : '';
    const customerPhone = customerPhoneRaw.length >= 10 ? customerPhoneRaw : undefined;

    const orderId = generateOrderId();
    const now = new Date().toISOString();

    const newOrder: StoredOrder = {
      orderId,
      gatewayOrderId: null,
      productName: PRODUCT_NAME,
      amount: PRODUCT_PRICE_INR, // Strictly server-enforced ₹1 price
      currency: 'INR',
      status: 'INITIATED',
      checkoutUrl: null,
      qrUrl: null,
      upiIntent: null,
      upiId: null,
      payeeName: null,
      utr: null,
      gatewayTxnId: null,
      senderName: null,
      customerName: customerName ?? null,
      customerPhone: customerPhone ?? null,
      errorMessage: null,
      verificationSource: null,
      licenseKey: null,
      createdAt: now,
      updatedAt: now,
      verifiedAt: null,
    };

    if (!isFamGatewayConfigured()) {
      newOrder.status = 'VERIFICATION_ERROR';
      newOrder.errorMessage =
        'FamGateway API key (FAMGATEWAY_API_KEY) is not configured on the server yet. Add it in Settings → Secrets to activate live ₹1 checkout and real payment verification.';
      await withDatabaseTransaction((db) => {
        db.orders.unshift(newOrder);
      });
      res.status(200).json(toOrderResponse(newOrder));
      return;
    }

    const gatewayRes = await createFamGatewayOrder({
      amountInr: PRODUCT_PRICE_INR,
      customerName,
      customerPhone,
    });

    if (!gatewayRes.ok || !gatewayRes.gatewayOrderId) {
      newOrder.status = 'VERIFICATION_ERROR';
      newOrder.errorMessage = gatewayRes.errorMessage || 'Could not initiate payment with FamGateway.';
      await withDatabaseTransaction((db) => {
        db.orders.unshift(newOrder);
      });
      res.status(200).json(toOrderResponse(newOrder));
      return;
    }

    newOrder.gatewayOrderId = gatewayRes.gatewayOrderId;
    newOrder.amount = gatewayRes.payableAmount && gatewayRes.payableAmount >= PRODUCT_PRICE_INR
      ? gatewayRes.payableAmount
      : PRODUCT_PRICE_INR;
    newOrder.checkoutUrl = gatewayRes.checkoutUrl ?? null;
    newOrder.qrUrl = gatewayRes.qrUrl ?? null;
    newOrder.upiIntent = gatewayRes.upiIntent ?? null;
    newOrder.upiId = gatewayRes.upiId ?? null;
    newOrder.payeeName = gatewayRes.payeeName ?? null;
    newOrder.status = 'PENDING';
    newOrder.updatedAt = new Date().toISOString();

    await withDatabaseTransaction((db) => {
      db.orders.unshift(newOrder);
    });

    res.status(201).json(toOrderResponse(newOrder));
  });

  app.get('/api/orders/:orderId', (req: Request, res: Response) => {
    const orderId = String(req.params.orderId || '').trim();
    const order = findOrderById(orderId);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    res.json(toOrderResponse(order));
  });

  app.post('/api/orders/:orderId/verify', async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`verify:${ip}`, 30, 60_000)) {
      res.status(429).json({ error: 'Too many verification checks. Please wait a moment.' });
      return;
    }

    const orderId = String(req.params.orderId || '').trim();
    const existing = findOrderById(orderId);
    if (!existing) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    // Already verified
    if (existing.status === 'SUCCESS' && existing.verifiedAt && existing.licenseKey) {
      res.json(toOrderResponse(existing));
      return;
    }

    if (existing.status === 'CANCELLED') {
      res.json(toOrderResponse(existing));
      return;
    }

    if (!existing.gatewayOrderId) {
      res.status(200).json(toOrderResponse(existing));
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const rawUtr = typeof body.utr === 'string' ? body.utr.trim() : '';
    if (rawUtr && !/^[A-Za-z0-9]{6,22}$/.test(rawUtr)) {
      res.status(400).json({ error: 'Please enter a valid 12-digit UTR / transaction reference.' });
      return;
    }

    const verification = await verifyFamGatewayOrder(existing.gatewayOrderId);

    if (verification.status === 'SUCCESS') {
      const result = await applyVerifiedPayment({
        matchBy: 'orderId',
        id: existing.orderId,
        amount: verification.amount ?? null,
        utr: verification.utr ?? null,
        gatewayTxnId: verification.transactionId ?? null,
        senderName: verification.senderName ?? null,
        source: 's2s_verify',
        expectedUtr: rawUtr || null,
      });

      if (!result.ok && result.order) {
        res.status(result.code).json({
          ...toOrderResponse(result.order),
          errorMessage: result.message ?? result.order.errorMessage,
        });
        return;
      }

      if (result.order) {
        res.json(toOrderResponse(result.order));
        return;
      }
    }

    const updated = await withDatabaseTransaction((db) => {
      const ord = db.orders.find((o) => o.orderId === existing.orderId);
      if (!ord || ord.status === 'SUCCESS') return ord ?? existing;
      ord.updatedAt = new Date().toISOString();
      if (verification.status === 'PENDING') {
        ord.status = 'PENDING';
        ord.errorMessage = rawUtr
          ? 'Payment is still pending confirmation at FamGateway. Wait a few seconds and verify again.'
          : null;
      } else if (verification.status === 'FAILED' || verification.status === 'EXPIRED') {
        ord.status = 'FAILED';
        ord.errorMessage = verification.errorMessage ?? 'Payment failed or expired.';
      } else {
        ord.status = 'VERIFICATION_ERROR';
        ord.errorMessage =
          verification.errorMessage ?? 'Could not verify payment with FamGateway.';
      }
      return ord;
    });

    res.json(toOrderResponse(updated));
  });

  app.post('/api/orders/:orderId/cancel', async (req: Request, res: Response) => {
    const orderId = String(req.params.orderId || '').trim();
    const updated = await withDatabaseTransaction((db) => {
      const ord = db.orders.find((o) => o.orderId === orderId);
      if (!ord) return null;
      if (ord.status === 'SUCCESS') return ord; // Cannot cancel an already verified paid order
      ord.status = 'CANCELLED';
      ord.errorMessage = 'Order cancelled by user.';
      ord.updatedAt = new Date().toISOString();
      return ord;
    });

    if (!updated) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    res.json(toOrderResponse(updated));
  });

  // ---------------------------------------------------------------------------
  // 3. Admin Authentication & Dashboard Endpoints
  // ---------------------------------------------------------------------------
  app.get('/api/admin/status', (_req: Request, res: Response) => {
    const envPasscode = getEnvAdminPasscode();
    const db = readDatabase();
    res.json({
      envConfigured: envPasscode.length > 0,
      needsBootstrap: envPasscode.length === 0 && db.adminCredential === null,
    });
  });

  app.post('/api/admin/bootstrap', async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`admin-boot:${ip}`, 10, 60_000)) {
      res.status(429).json({ error: 'Too many requests. Try again shortly.' });
      return;
    }

    if (getEnvAdminPasscode().length > 0) {
      res.status(403).json({
        error: 'ADMIN_PASSCODE is configured in server environment variables and overrides setup.',
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const password = typeof body.password === 'string' ? body.password : '';
    if (password.length < 8) {
      res.status(400).json({ error: 'Admin password must be at least 8 characters long.' });
      return;
    }

    const result = await withDatabaseTransaction((db) => {
      if (db.adminCredential !== null) {
        return { claimed: false };
      }
      db.adminCredential = hashPasswordScrypt(password);
      return { claimed: true };
    });

    if (!result.claimed) {
      res.status(409).json({ error: 'Admin account is already set up. Please sign in.' });
      return;
    }

    const token = crypto.randomBytes(32).toString('hex');
    adminSessions.set(token, {
      adminId: 'ADMIN-PRIMARY',
      expiresAt: Date.now() + ADMIN_SESSION_TTL_MS,
    });
    res.status(201).json({ token });
  });

  app.post('/api/admin/login', (req: Request, res: Response) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`admin-login:${ip}`, 12, 60_000)) {
      res.status(429).json({ error: 'Too many sign-in attempts. Please wait a minute.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const password = typeof body.password === 'string' ? body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Please enter the admin password.' });
      return;
    }

    const envPasscode = getEnvAdminPasscode();
    let authorized = false;
    let adminId = 'ADMIN-PRIMARY';

    if (envPasscode.length > 0) {
      authorized = verifyEnvPasscode(password, envPasscode);
      adminId = 'ADMIN-ENV';
    } else {
      const db = readDatabase();
      if (!db.adminCredential) {
        res.status(400).json({ error: 'Admin password has not been set up yet.' });
        return;
      }
      authorized = verifyPasswordScrypt(password, db.adminCredential);
      adminId = 'ADMIN-PRIMARY';
    }

    if (!authorized) {
      res.status(401).json({ error: 'Invalid admin password.' });
      return;
    }

    const token = crypto.randomBytes(32).toString('hex');
    adminSessions.set(token, {
      adminId,
      expiresAt: Date.now() + ADMIN_SESSION_TTL_MS,
    });
    res.json({ token });
  });

  app.post('/api/admin/logout', requireAdminAuth, (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) {
      adminSessions.delete(token);
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/overview', requireAdminAuth, (req: Request, res: Response) => {
    const db = readDatabase();
    const statusFilter = String(req.query.status || 'ALL').toUpperCase();
    const query = String(req.query.q || '').trim().toLowerCase();

    const stats = {
      totalOrders: db.orders.length,
      successfulPayments: 0,
      pendingPayments: 0,
      failedPayments: 0,
      cancelledPayments: 0,
      verificationErrors: 0,
      totalRevenueInr: 0,
      gatewayConfigured: isFamGatewayConfigured(),
    };

    for (const order of db.orders) {
      if (order.status === 'SUCCESS') {
        stats.successfulPayments += 1;
        stats.totalRevenueInr += order.amount;
      } else if (order.status === 'PENDING' || order.status === 'INITIATED') {
        stats.pendingPayments += 1;
      } else if (order.status === 'FAILED') {
        stats.failedPayments += 1;
      } else if (order.status === 'CANCELLED') {
        stats.cancelledPayments += 1;
      } else if (order.status === 'VERIFICATION_ERROR') {
        stats.verificationErrors += 1;
      }
    }

    const filtered = db.orders.filter((order) => {
      if (statusFilter !== 'ALL') {
        if (statusFilter === 'PENDING') {
          if (order.status !== 'PENDING' && order.status !== 'INITIATED') return false;
        } else if (order.status !== statusFilter) {
          return false;
        }
      }
      if (query) {
        const hay = [
          order.orderId,
          order.gatewayOrderId || '',
          order.utr || '',
          order.customerName || '',
          order.customerPhone || '',
          order.senderName || '',
          order.status,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    const activeKey = db.activeKeyConfig ?? getActiveKeyConfig();
    const payload: AdminOverviewResponse = {
      stats,
      orders: filtered.map((o) => ({
        orderId: o.orderId,
        gatewayOrderId: o.gatewayOrderId,
        productName: o.productName,
        amount: o.amount,
        status: o.status,
        utr: o.utr,
        gatewayTxnId: o.gatewayTxnId,
        senderName: o.senderName,
        customerName: o.customerName,
        customerPhone: o.customerPhone,
        errorMessage: o.errorMessage,
        verificationSource: o.verificationSource,
        licenseKey: o.status === 'SUCCESS' && activeKey.isActive ? activeKey.currentKey : null,
        createdAt: o.createdAt,
        updatedAt: o.updatedAt,
        verifiedAt: o.verifiedAt,
      })),
      webhooks: db.webhooks.slice(0, 25),
      keyManagement: buildKeyManagementState(),
    };

    res.json(payload);
  });

  app.get('/api/admin/key', requireAdminAuth, (_req: Request, res: Response) => {
    res.json(buildKeyManagementState());
  });

  app.put('/api/admin/key', requireAdminAuth, async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    if (!checkRateLimit(`admin-key:${ip}`, 20, 60_000)) {
      res.status(429).json({ error: 'Too many key update attempts. Please wait a moment.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const hasNewKey = typeof body.newKey === 'string' && body.newKey.trim().length > 0;
    const hasIsActive = typeof body.isActive === 'boolean';

    if (!hasNewKey && !hasIsActive) {
      res.status(400).json({ error: 'Provide a new license key or status update.' });
      return;
    }

    let validatedNewKey: string | undefined;
    if (hasNewKey) {
      const check = sanitizeAndValidateLicenseKey(body.newKey);
      if (!check.ok || !check.value) {
        res.status(400).json({ error: check.error || 'Invalid license key format.' });
        return;
      }
      validatedNewKey = check.value;
    }

    const adminId = String(res.locals.adminId || 'ADMIN-PRIMARY');
    const updatedState = await withDatabaseTransaction((db) => {
      const current = db.activeKeyConfig ?? getActiveKeyConfig();
      const previousKey = current.currentKey;
      const previousActive = current.isActive;
      const nextKey = validatedNewKey ?? previousKey;
      const nextActive = hasIsActive ? (body.isActive as boolean) : previousActive;

      const keyChanged = nextKey !== previousKey;
      const statusChanged = nextActive !== previousActive;

      if (!keyChanged && !statusChanged) {
        return {
          changed: false,
          state: {
            currentKey: current.currentKey,
            isActive: current.isActive,
            updatedAt: current.updatedAt,
            updatedBy: current.updatedBy,
            history: db.keyUpdateHistory.slice(0, 50),
          },
        };
      }

      const now = new Date().toISOString();
      db.activeKeyConfig = {
        currentKey: nextKey,
        isActive: nextActive,
        updatedAt: now,
        updatedBy: adminId,
      };

      let action: KeyUpdateAction = 'UPDATED';
      if (!keyChanged && statusChanged) {
        action = nextActive ? 'ACTIVATED' : 'DEACTIVATED';
      }

      db.keyUpdateHistory.unshift({
        id: `KH-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        previousKeyMasked: maskLicenseKey(previousKey),
        newKeyMasked: maskLicenseKey(nextKey),
        action,
        updatedBy: adminId,
        updatedAt: now,
      });

      if (db.keyUpdateHistory.length > 100) {
        db.keyUpdateHistory = db.keyUpdateHistory.slice(0, 100);
      }

      // Synchronize verified orders with the latest active key record
      if (keyChanged && nextActive) {
        for (const order of db.orders) {
          if (order.status === 'SUCCESS' && order.verifiedAt) {
            order.licenseKey = nextKey;
            order.updatedAt = now;
          }
        }
      }

      return {
        changed: true,
        state: {
          currentKey: db.activeKeyConfig.currentKey,
          isActive: db.activeKeyConfig.isActive,
          updatedAt: db.activeKeyConfig.updatedAt,
          updatedBy: db.activeKeyConfig.updatedBy,
          history: db.keyUpdateHistory.slice(0, 50),
        },
      };
    });

    res.json({
      ok: true,
      changed: updatedState.changed,
      keyManagement: updatedState.state,
    });
  });

  app.post('/api/admin/orders/:orderId/reverify', requireAdminAuth, async (req: Request, res: Response) => {
    const orderId = String(req.params.orderId || '').trim();
    const existing = findOrderById(orderId);
    if (!existing) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (!existing.gatewayOrderId) {
      res.status(400).json({ error: 'Order has no FamGateway order ID to verify.' });
      return;
    }

    const verification = await verifyFamGatewayOrder(existing.gatewayOrderId);
    if (verification.status === 'SUCCESS') {
      const result = await applyVerifiedPayment({
        matchBy: 'orderId',
        id: existing.orderId,
        amount: verification.amount ?? null,
        utr: verification.utr ?? null,
        gatewayTxnId: verification.transactionId ?? null,
        senderName: verification.senderName ?? null,
        source: 's2s_verify',
      });
      res.status(result.code).json({ ok: result.ok, order: result.order ? toOrderResponse(result.order) : null });
      return;
    }

    res.json({ ok: false, status: verification.status, message: verification.errorMessage ?? 'Still pending.' });
  });

  // Return JSON 404 for unknown API paths
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // ---------------------------------------------------------------------------
  // 4. Vite Dev Middleware / Production Static Hosting
  // ---------------------------------------------------------------------------
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd && fs.existsSync(path.resolve(process.cwd(), 'vite.config.ts'))) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DIVYAM BOSS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
