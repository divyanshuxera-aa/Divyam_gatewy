export type PaymentStatus =
  | 'INITIATED'
  | 'PENDING'
  | 'SUCCESS'
  | 'FAILED'
  | 'CANCELLED'
  | 'VERIFICATION_ERROR';

export interface PublicConfig {
  productName: string;
  priceInr: number;
  validity: string;
  gatewayConfigured: boolean;
  gatewayName: string;
  keyAvailable: boolean;
}

export interface OrderResponse {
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
  errorMessage: string | null;
  gatewayConfigured: boolean;
  createdAt: string;
  updatedAt: string;
  verifiedAt: string | null;
  licenseKey: string | null;
}

export interface AdminOverviewStats {
  totalOrders: number;
  successfulPayments: number;
  pendingPayments: number;
  failedPayments: number;
  cancelledPayments: number;
  verificationErrors: number;
  totalRevenueInr: number;
  gatewayConfigured: boolean;
}

export interface AdminOrderRow {
  orderId: string;
  gatewayOrderId: string | null;
  productName: string;
  amount: number;
  status: PaymentStatus;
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

export interface WebhookLogEntry {
  id: string;
  receivedAt: string;
  orderId: string | null;
  gatewayOrderId: string | null;
  signatureValid: boolean;
  outcome: string;
}

export type KeyUpdateAction = 'INITIALIZED' | 'UPDATED' | 'ACTIVATED' | 'DEACTIVATED';

export interface KeyUpdateHistoryEntry {
  id: string;
  previousKeyMasked: string;
  newKeyMasked: string;
  action: KeyUpdateAction;
  updatedBy: string;
  updatedAt: string;
}

export interface KeyManagementState {
  currentKey: string;
  isActive: boolean;
  updatedAt: string;
  updatedBy: string;
  history: KeyUpdateHistoryEntry[];
}

export interface AdminOverviewResponse {
  stats: AdminOverviewStats;
  orders: AdminOrderRow[];
  webhooks: WebhookLogEntry[];
  keyManagement: KeyManagementState;
}
