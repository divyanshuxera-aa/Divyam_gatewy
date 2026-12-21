import crypto from 'crypto';

const DEFAULT_BASE_URL = 'https://famgateway.in';
const ALLOWED_DEFAULT_HOST = 'famgateway.in';
const REQUEST_TIMEOUT_MS = 12000;

export interface FamGatewayCreateResult {
  ok: boolean;
  gatewayOrderId?: string;
  payableAmount?: number;
  upiId?: string | null;
  payeeName?: string | null;
  qrUrl?: string | null;
  checkoutUrl?: string | null;
  upiIntent?: string | null;
  errorMessage?: string;
}

export interface FamGatewayVerifyResult {
  ok: boolean;
  status: 'SUCCESS' | 'PENDING' | 'FAILED' | 'EXPIRED' | 'ERROR';
  gatewayOrderId?: string | null;
  transactionId?: string | null;
  amount?: number | null;
  utr?: string | null;
  senderName?: string | null;
  paymentTimeIst?: string | null;
  errorMessage?: string;
}

export function getFamGatewayApiKey(): string {
  return (process.env.FAMGATEWAY_API_KEY || '').trim();
}

export function isFamGatewayConfigured(): boolean {
  return getFamGatewayApiKey().length > 0;
}

function getValidatedBaseUrl(): string {
  const raw = (process.env.FAMGATEWAY_BASE_URL || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('FAMGATEWAY_BASE_URL is not a valid URL.');
  }
  if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost') {
    throw new Error('FAMGATEWAY_BASE_URL must use HTTPS.');
  }
  // Prevent accidental pointing at metadata/loopback IP literals
  const host = parsed.hostname.toLowerCase();
  if (
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '169.254.169.254' ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    throw new Error('FAMGATEWAY_BASE_URL cannot point to a private network address.');
  }
  if (!host.endsWith(ALLOWED_DEFAULT_HOST) && host !== 'localhost') {
    // Allow explicit merchant custom gateway mirror domains over HTTPS only
    return parsed.origin;
  }
  return parsed.origin;
}

function sanitizeHttpsUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function sanitizeUpiIntent(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const trimmed = value.trim();
  if (trimmed.toLowerCase().startsWith('upi://pay?')) {
    return trimmed;
  }
  return null;
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Creates a payment order using the official FamGateway REST API:
 * POST {BASE_URL}/api/create-order
 * Auth header: X-Api-Key
 */
export async function createFamGatewayOrder(params: {
  amountInr: number;
  customerName?: string;
  customerPhone?: string;
}): Promise<FamGatewayCreateResult> {
  const apiKey = getFamGatewayApiKey();
  if (!apiKey) {
    return {
      ok: false,
      errorMessage:
        'FamGateway is not configured yet. Add FAMGATEWAY_API_KEY in Settings -> Secrets to enable live ₹1 checkout.',
    };
  }

  let baseUrl: string;
  try {
    baseUrl = getValidatedBaseUrl();
  } catch (err) {
    return {
      ok: false,
      errorMessage: err instanceof Error ? err.message : 'Invalid FamGateway base URL.',
    };
  }

  const endpoint = `${baseUrl}/api/create-order`;
  const payload: Record<string, unknown> = {
    amount: Number(params.amountInr.toFixed(2)),
  };
  if (params.customerName) {
    payload.customer_name = params.customerName.slice(0, 80);
  }
  if (params.customerPhone) {
    payload.customer_phone = params.customerPhone.slice(0, 15);
  }

  try {
    const response = await fetchWithTimeout(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Api-Key': apiKey,
      },
      body: JSON.stringify(payload),
    });

    const rawText = await response.text();
    let json: Record<string, unknown> = {};
    try {
      json = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
    } catch {
      return {
        ok: false,
        errorMessage: `FamGateway returned a non-JSON response (HTTP ${response.status}).`,
      };
    }

    const nested =
      json.data && typeof json.data === 'object' ? (json.data as Record<string, unknown>) : null;
    const isSuccess =
      response.ok &&
      (json.success === true ||
        json.status === 'success' ||
        typeof json.order_id === 'string' ||
        (nested !== null && typeof nested.order_id === 'string'));

    if (!isSuccess) {
      const apiErr =
        typeof json.message === 'string'
          ? json.message
          : typeof json.error === 'string'
            ? json.error
            : `FamGateway rejected the order request (HTTP ${response.status}).`;
      return { ok: false, errorMessage: apiErr };
    }

    const source = nested ?? json;
    const gatewayOrderId =
      typeof source.order_id === 'string'
        ? source.order_id
        : typeof json.order_id === 'string'
          ? json.order_id
          : undefined;

    if (!gatewayOrderId) {
      return {
        ok: false,
        errorMessage: 'FamGateway response did not include an order_id.',
      };
    }

    const payableRaw = source.payable_amount ?? source.amount ?? json.payable_amount ?? params.amountInr;
    const payableAmount = Number(payableRaw);

    return {
      ok: true,
      gatewayOrderId,
      payableAmount: Number.isFinite(payableAmount) ? payableAmount : params.amountInr,
      upiId: typeof source.upi_id === 'string' ? source.upi_id : null,
      payeeName: typeof source.payee_name === 'string' ? source.payee_name : null,
      qrUrl: sanitizeHttpsUrl(source.qr_url ?? json.qr_url),
      checkoutUrl: sanitizeHttpsUrl(source.checkout_url ?? json.checkout_url),
      upiIntent: sanitizeUpiIntent(source.upi_intent ?? json.upi_intent),
    };
  } catch (err) {
    const message =
      err instanceof Error && err.name === 'AbortError'
        ? 'Timed out while contacting FamGateway. Please retry.'
        : 'Unable to reach FamGateway right now. Check network access and credentials.';
    return { ok: false, errorMessage: message };
  }
}

/**
 * Authoritative server-to-server order verification:
 * GET {BASE_URL}/api/verify-order.php?order_id={order_id}
 * Auth header: X-Api-Key
 */
export async function verifyFamGatewayOrder(gatewayOrderId: string): Promise<FamGatewayVerifyResult> {
  const apiKey = getFamGatewayApiKey();
  if (!apiKey) {
    return {
      ok: false,
      status: 'ERROR',
      errorMessage:
        'FAMGATEWAY_API_KEY is missing on the server. Live payment verification cannot run until it is configured.',
    };
  }

  let baseUrl: string;
  try {
    baseUrl = getValidatedBaseUrl();
  } catch (err) {
    return {
      ok: false,
      status: 'ERROR',
      errorMessage: err instanceof Error ? err.message : 'Invalid FamGateway base URL.',
    };
  }

  const endpoint = `${baseUrl}/api/verify-order.php?order_id=${encodeURIComponent(gatewayOrderId)}`;

  try {
    const response = await fetchWithTimeout(endpoint, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-Api-Key': apiKey,
      },
    });

    const rawText = await response.text();
    let json: Record<string, unknown> = {};
    try {
      json = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
    } catch {
      return {
        ok: false,
        status: 'ERROR',
        errorMessage: `FamGateway verification returned invalid data (HTTP ${response.status}).`,
      };
    }

    if (!response.ok) {
      const apiErr =
        typeof json.message === 'string'
          ? json.message
          : typeof json.error === 'string'
            ? json.error
            : `Gateway verification returned HTTP ${response.status}.`;
      return { ok: false, status: 'ERROR', errorMessage: apiErr };
    }

    const rawStatus = String(json.status || '').toLowerCase();
    const data =
      json.data && typeof json.data === 'object' ? (json.data as Record<string, unknown>) : {};

    const parsedAmount = data.amount !== undefined ? Number(data.amount) : null;
    const utr = typeof data.utr === 'string' && data.utr.trim() ? data.utr.trim() : null;

    if (rawStatus === 'success' || json.success === true) {
      return {
        ok: true,
        status: 'SUCCESS',
        gatewayOrderId:
          typeof data.order_id === 'string' ? data.order_id : gatewayOrderId,
        transactionId:
          typeof data.transaction_id === 'string' ? data.transaction_id : null,
        amount: parsedAmount !== null && Number.isFinite(parsedAmount) ? parsedAmount : null,
        utr,
        senderName: typeof data.sender_name === 'string' ? data.sender_name : null,
        paymentTimeIst: typeof data.payment_time_ist === 'string' ? data.payment_time_ist : null,
      };
    }

    if (rawStatus === 'pending' || rawStatus === 'initiated') {
      return { ok: true, status: 'PENDING', gatewayOrderId };
    }

    if (rawStatus === 'expired') {
      return {
        ok: true,
        status: 'EXPIRED',
        gatewayOrderId,
        errorMessage: 'The payment session expired before payment was confirmed.',
      };
    }

    if (rawStatus === 'failed' || rawStatus === 'cancelled') {
      return {
        ok: true,
        status: 'FAILED',
        gatewayOrderId,
        errorMessage:
          typeof json.message === 'string'
            ? json.message
            : 'The payment was reported as failed by FamGateway.',
      };
    }

    return {
      ok: false,
      status: 'ERROR',
      gatewayOrderId,
      errorMessage: `Unrecognized status returned by FamGateway: ${rawStatus || 'empty'}.`,
    };
  } catch (err) {
    const message =
      err instanceof Error && err.name === 'AbortError'
        ? 'Verification request timed out. Please retry.'
        : 'Could not reach FamGateway verification endpoint.';
    return { ok: false, status: 'ERROR', errorMessage: message };
  }
}

/**
 * Verifies FamGateway webhook HMAC-SHA256 signature using FAMGATEWAY_API_KEY
 * against the exact raw request body bytes.
 */
export function verifyFamGatewayWebhookSignature(
  rawBody: Buffer,
  incomingSignature: string | undefined,
): boolean {
  const apiKey = getFamGatewayApiKey();
  if (!apiKey || !incomingSignature) return false;

  const expectedHex = crypto
    .createHmac('sha256', apiKey)
    .update(rawBody)
    .digest('hex')
    .toLowerCase();

  const providedHex = incomingSignature.trim().toLowerCase();
  if (expectedHex.length !== providedHex.length) {
    return false;
  }

  return crypto.timingSafeEqual(Buffer.from(expectedHex, 'utf8'), Buffer.from(providedHex, 'utf8'));
}
