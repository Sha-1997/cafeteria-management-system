// Domain types for the client — these mirror the API responses from the
// server (see server/src/services/stateService.ts) exactly.

export type Currency = 'AED' | 'INR';
export type Role = 'owner' | 'cashier';
export type Gateway = 'stripe' | 'razorpay';
export type PaymentLinkStatus = 'pending' | 'paid' | 'expired' | 'failed';
export type EntryType = 'credit' | 'payment';

export interface Settings {
  cafeteriaName: string;
  currency: Currency;
}

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
}

export interface UserWithCreatedAt extends User {
  createdAt: string;
}

interface Timestamps {
  createdAt: string;
  updatedAt: string;
}

export interface Sale extends Timestamps {
  id: number;
  date: string;
  amount: number;
  paymentMethod: string;
  note: string;
}

export interface Customer extends Timestamps {
  id: number;
  name: string;
  phone: string;
}

export interface CreditEntry extends Timestamps {
  id: number;
  customerId: number;
  type: EntryType;
  date: string;
  amount: number;
  paymentMethod: string | null;
  note: string;
}

export interface Expense extends Timestamps {
  id: number;
  date: string;
  category: string;
  amount: number;
  paymentMethod: string;
  paidTo: string;
  note: string;
}

export interface Supplier extends Timestamps {
  id: number;
  name: string;
  phone: string;
  paymentLink: string;
  payoutNote: string;
}

export interface Purchase extends Timestamps {
  id: number;
  supplierId: number;
  date: string;
  item: string;
  amount: number;
  paidAmount: number;
  paymentMethod: string;
  note: string;
}

export interface SupplierPayment extends Timestamps {
  id: number;
  purchaseId: number;
  supplierId: number;
  date: string;
  amount: number;
  paymentMethod: string;
  note: string;
}

export interface StockItem extends Timestamps {
  id: number;
  name: string;
  unit: string;
  quantity: number;
  lowStockThreshold: number;
}

export interface StockAdjustment extends Timestamps {
  id: number;
  itemId: number;
  date: string;
  change: number;
  reason: string;
  note: string;
}

export interface PaymentLink extends Timestamps {
  id: number;
  customerId: number;
  gateway: Gateway;
  gatewayRef: string | null;
  url: string;
  amount: number;
  currency: Currency;
  status: PaymentLinkStatus;
  creditEntryId: number | null;
  paidAt: string | null;
}

/** The full application state, as returned by GET /api/state. */
export interface AppState {
  settings: Settings;
  sales: Sale[];
  customers: Customer[];
  creditEntries: CreditEntry[];
  expenses: Expense[];
  suppliers: Supplier[];
  purchases: Purchase[];
  supplierPayments: SupplierPayment[];
  inventoryItems: StockItem[];
  stockAdjustments: StockAdjustment[];
  paymentLinks: PaymentLink[];
}

export interface SessionInfo {
  needsSetup: boolean;
  user: User | null;
}

export interface PaymentStatus {
  gateway: Gateway;
  currency: Currency;
  configured: boolean;
  webhookConfigured: boolean;
}

/** Inclusive ISO date range; null bound = no limit. */
export interface PeriodRange {
  from: string | null;
  to: string | null;
  label?: string;
}

export interface CustomPeriod {
  from?: string;
  to?: string;
}

export type PeriodId = 'today' | 'week' | 'month' | 'year' | 'all' | 'custom';

export interface PeriodSelection {
  period: PeriodId;
  from: string;
  to: string;
}

export interface ReportSummary {
  totalSales: number;
  totalExpenses: number;
  totalPurchases: number;
  totalCreditGiven: number;
  totalCreditCollected: number;
  paidToSuppliers: number;
  outstandingCredit: number;
  supplierPayable: number;
  netCashFlow: number;
  cashInHand: number;
}

export interface LedgerRow {
  id: string;
  type: string;
  date: string;
  createdAt: string;
  title: string;
  note: string;
  paymentMethod: string | null;
  amount: number;
  cashEffect: number;
  balanceAfter: number;
}

/** Toast callback passed to every page. */
export type ShowToast = (message: string, type?: 'success' | 'error') => void;

/** Props every page receives from App. */
export interface PageProps {
  state: AppState;
  showToast: ShowToast;
  goTo: (page: string) => void;
  user: User;
}

/** Field-name -> validation message (null/undefined = valid). */
export type FormErrors = Record<string, string | null | undefined>;

/** Pending confirmation dialog state used by several pages. */
export interface ConfirmState {
  title: string;
  message: string;
  action: () => Promise<void>;
}
