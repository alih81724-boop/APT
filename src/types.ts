export type SheetName =
  | 'Purchases'
  | 'Sales'
  | 'Recovery'
  | 'Parties'
  | 'Expenses'
  | 'Payments'
  | 'Available_Stock'
  | 'Gate_Log'
  | 'Employees'
  | 'Salary_Ledger'
  | 'Capital_Investment'
  | 'Settings';

export type PartyType = 'Supplier' | 'Buyer' | 'Both';

export type PaymentMode = 'Cash' | 'UPI' | 'Bank Transfer' | 'Cheque' | 'Unpaid';

export type ActivePaymentMode = Exclude<PaymentMode, 'Unpaid'>;

export type PaymentProofType = 'screenshot' | 'cash_photo' | 'cash_signature' | 'cheque_photo';

export interface StoredPaymentProof {
  id: string;
  mode: ActivePaymentMode;
  proofType: PaymentProofType;
  referenceNo: string;
  partyName: string;
  amount: number;
  date: string;
  counterpartyLabel?: string;
  notes?: string;
  imageDataUrl: string;
  createdAt: string;
}

export interface PaymentProofInputValue {
  paymentMode: PaymentMode;
  paymentRef: string;
  proofId: string;
  proofType?: PaymentProofType;
  proofImageDataUrl?: string;
  counterpartyLabel?: string;
  proofNotes?: string;
}

export type NavTab =
  | 'dashboard'
  | 'stock'
  | 'gate'
  | 'purchases'
  | 'sales'
  | 'payments'
  | 'recovery'
  | 'parties'
  | 'payroll'
  | 'expenses'
  | 'reports'
  | 'guide'
  | 'settings';

export type StockBatchSource = 'Purchase' | 'Recovery' | 'Gate In' | 'Opening';
export type StockBatchStatus = 'Available' | 'Low Stock' | 'Depleted';

export interface StockBatchRecord {
  rowNumber: number;
  batchId: string;
  date: string;
  material: string;
  rackBox: string;
  initialKg: number;
  consumedKg: number;
  remainingKg: number;
  ratePerKg: number;
  stockValue: number;
  sourceType: StockBatchSource;
  gatePassNo: string;
  status: StockBatchStatus;
}

export type GateDirection = 'Gate In' | 'Gate Out';

export interface GateLogRecord {
  rowNumber: number;
  date: string;
  time: string;
  direction: GateDirection;
  gatePassNo: string;
  vehicleNo: string;
  driverName: string;
  partyName: string;
  material: string;
  grossKg: number;
  tareKg: number;
  netScaleKg: number;
  rackBox: string;
  batchId: string;
  photoId: string;
  notes: string;
}

export interface StoredGatePhoto {
  id: string;
  gatePassNo: string;
  direction: GateDirection;
  vehicleNo: string;
  partyName: string;
  material: string;
  grossKg: number;
  tareKg: number;
  netScaleKg: number;
  date: string;
  time: string;
  imageDataUrl: string;
  createdAt: string;
}

export interface PurchaseRecord {
  rowNumber: number;
  date: string;
  supplier: string;
  material: string;
  weightKg: number;
  ratePerKg: number;
  total: number;
  paid: number;
  balance: number;
  paymentMode: PaymentMode;
  paymentRef: string;
  proofId: string;
  batchId?: string;
  rackBox?: string;
}

export interface SaleRecord {
  rowNumber: number;
  date: string;
  buyer: string;
  material: string;
  weightKg: number;
  ratePerKg: number;
  total: number;
  received: number;
  balance: number;
  paymentMode: PaymentMode;
  paymentRef: string;
  proofId: string;
  batchId?: string;
  rackBox?: string;
}

export interface RecoveryRecord {
  rowNumber: number;
  date: string;
  inputMaterial: string;
  inputKg: number;
  copperOutputKg: number;
  recoveryPercent: number;
  recoveryCost: number;
  notes: string;
}

export interface PartyRecord {
  rowNumber: number;
  name: string;
  type: PartyType;
  phone: string;
  address: string;
  creditLimit: number;
  sheetBalance: number;
}

export interface ExpenseRecord {
  rowNumber: number;
  date: string;
  category: string;
  amount: number;
  notes: string;
  paymentMode: PaymentMode;
  paymentRef: string;
  proofId: string;
}

export interface PaymentRecord {
  rowNumber: number;
  date: string;
  direction: 'Received' | 'Paid';
  linkedType: 'Purchase' | 'Sale' | 'Expense' | 'Settlement';
  partyName: string;
  amount: number;
  paymentMode: ActivePaymentMode;
  referenceNo: string;
  proofType: PaymentProofType;
  proofId: string;
  notes: string;
}

export type SalaryPayType = 'Monthly' | 'Daily Wage' | 'Per-Kg Piece Rate';
export type EmployeeStatus = 'Active' | 'On Leave' | 'Inactive';
export type SalaryEntryType = 'Salary Payout' | 'Advance' | 'Bonus';

export interface EmployeeRecord {
  rowNumber: number;
  employeeId: string;
  name: string;
  role: string;
  department: string;
  phone: string;
  joiningDate: string;
  payType: SalaryPayType;
  basicRate: number; // Monthly basic salary, Daily wage rate, or Per-kg rate
  hraAllowance: number; // Monthly room / HRA allowance
  foodTravelAllowance: number; // Monthly food / travel allowance
  overtimeRatePerHr: number; // INR per OT hour
  pfEsiDeduction: number; // Fixed monthly PF / ESI deduction
  advanceBalance: number; // Running worker advance khata balance
  bankOrUpi: string;
  status: EmployeeStatus;
}

export interface SalaryRecord {
  rowNumber: number;
  date: string;
  salaryMonth: string; // YYYY-MM
  entryType: SalaryEntryType;
  employeeId: string;
  employeeName: string;
  role: string;
  payType: SalaryPayType;
  unitsWorked: number; // Present days or kg processed
  workingDays: number; // Standard month working days (e.g. 26 or 30)
  overtimeHours: number;
  grossEarned: number;
  bonus: number;
  advanceDeducted: number;
  otherDeduction: number;
  netPayable: number;
  paidAmount: number;
  paymentMode: PaymentMode;
  paymentRef: string;
  proofId: string;
  notes: string;
}

export type CapitalEntryType =
  | 'Capital Introduced'
  | 'Additional Working Capital'
  | 'Partner Loan In'
  | 'Drawing / Withdrawal'
  | 'Loan Repayment';

export interface CapitalRecord {
  rowNumber: number;
  date: string;
  entryType: CapitalEntryType;
  investorOrSource: string;
  amount: number;
  paymentMode: PaymentMode;
  paymentRef: string;
  notes: string;
}

export interface SettingRow {
  rowNumber: number;
  key: string;
  value: string;
}

export interface AppSettings {
  firmName: string;
  owner: string;
  mobile: string;
  email: string;
  targetRecoveryPercent: number;
  overdueDays: number;
}

export interface SheetConfig {
  webAppUrl: string;
  token: string;
  spreadsheetId?: string;
  spreadsheetTitle?: string;
}

export interface AllSheetData {
  purchases: PurchaseRecord[];
  sales: SaleRecord[];
  recovery: RecoveryRecord[];
  parties: PartyRecord[];
  expenses: ExpenseRecord[];
  payments: PaymentRecord[];
  stockBatches: StockBatchRecord[];
  gateLogs: GateLogRecord[];
  employees: EmployeeRecord[];
  salaryLedger: SalaryRecord[];
  capitalEntries: CapitalRecord[];
  settingRows: SettingRow[];
  settings: AppSettings;
}

export interface MaterialStockSummary {
  material: string;
  isCopperOutputBucket: boolean;
  purchasedKg: number;
  totalPurchaseCost: number;
  soldKg: number;
  recoveryInputKg: number;
  copperOutputKg: number;
  stockKg: number;
  avgCostPerKg: number;
  costSource: 'purchase' | 'recovery' | 'none';
  stockValue: number;
  cogs: number;
}

export interface PartyComputedBalance {
  party: PartyRecord;
  payableBalance: number;
  receivableBalance: number;
  displayBalance: number;
  netBalance: number;
  isOverCreditLimit: boolean;
  overdueCount: number;
  purchaseCount: number;
  saleCount: number;
}

export interface BusinessHealthInsight {
  id: string;
  severity: 'good' | 'warning' | 'alert' | 'info';
  title: string;
  categoryLabel: string;
  detail: string;
  actionLabel?: string;
  actionTab?: NavTab;
}

export interface DashboardMetrics {
  copperStockKg: number;
  copperStockValue: number;
  totalAllStockKg: number;
  totalAllStockValue: number;
  totalReceivable: number;
  pendingBuyersCount: number;
  totalPayable: number;
  pendingSuppliersCount: number;
  totalReceived: number;
  totalPaid: number;
  totalExpenses: number;
  cashPosition: number;
  totalSales: number;
  totalPurchases: number;
  totalCogs: number;
  totalRecoveryCost: number;
  estimatedProfit: number;
  profitMarginPercent: number;
  totalRecoveryInputKg: number;
  totalCopperOutputKg: number;
  averageRecoveryPercent: number;
  targetRecoveryPercent: number;
  isRecoveryOnTarget: boolean;
  hasRecoveryData: boolean;
  materialStocks: MaterialStockSummary[];
  partyBalances: PartyComputedBalance[];
  overdueSales: SaleRecord[];
  overduePurchases: PurchaseRecord[];
  healthInsights: BusinessHealthInsight[];
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
  detail?: string;
}
