export type InterestMethod = 'Flat Rate' | 'Reducing Balance';

export type InstallmentPeriod = 12 | 24 | 36 | 48 | 60;

export type TransactionStatus =
  | 'Draft'
  | 'Approved'
  | 'Rejected'
  | 'Revision Required'
  | 'Deleted';

export type RiskControlReviewStatus = 'Approved' | 'Pending' | 'Not Approved';

export interface RiskControlStatusHistoryEntry {
  rhpContractId: string;
  oldStatus: RiskControlReviewStatus | 'New';
  newStatus: RiskControlReviewStatus;
  remarks: string;
  reviewedAt: string;
  reviewedBy: string;
  reviewedByName?: string;
}

export type DownPaymentMode = 'percentage' | 'amount';

export type UserRole = 'Super Admin' | 'Risk Control' | 'Approver' | 'Viewer';

export type AccountStatus =
  | 'Pending Verification'
  | 'Pending Approval'
  | 'Approved'
  | 'Rejected'
  | 'Suspended';

export interface CustomerInfo {
  customerId: string;
  customerName: string;
  machineSerialNumber: string;
  originalContractNumber: string;
}

export interface FinancialInput {
  machineCost: number;
  processingFee: number;
  arOverride: number | null;
  arOverrideReason: string;
  interestRate: number;
  interestMethod: InterestMethod;
  installmentPeriod: InstallmentPeriod;
  downPaymentMode: DownPaymentMode;
  downPaymentPercentage: number;
  downPaymentAmount: number;
}

export interface FinancialSummary {
  computedAr: number;
  ar: number;
  isArOverridden: boolean;
  downPaymentPercentage: number;
  downPaymentAmount: number;
  financedPrincipal: number;
  totalInterest: number;
  totalRepayment: number;
  monthlyInstallment: number;
  monthlyInterestRate: number;
}

export interface AmortizationRow {
  installmentNo: number;
  beginningPrincipal: number;
  principalPaid: number;
  interestPaid: number;
  monthlyPayment: number;
  endingPrincipal: number;
}

export interface DuplicateMatch {
  rhpContractId: string;
  customerId: string;
  customerName: string;
  machineSerialNumber: string;
  originalContractNumber: string;
  transactionDate: string;
  transactionStatus: TransactionStatus;
  matchedFields: ('machineSerialNumber' | 'originalContractNumber')[];
}

export interface RhpTransaction {
  timestamp: string;
  transactionDate: string;
  rhpContractId: string;
  customerId: string;
  customerName: string;
  machineSerialNumber: string;
  originalContractNumber: string;
  machineCost: number;
  processingFee: number;
  ar: number;
  interestRate: number;
  interestMethod: InterestMethod;
  installmentPeriod: InstallmentPeriod;
  downPaymentPercentage: number;
  downPaymentAmount: number;
  financedPrincipal: number;
  totalInterest: number;
  totalRepayment: number;
  monthlyInstallment: number;
  transactionStatus: TransactionStatus;
  createdBy: string;
  approvedBy: string;
  lastUpdated: string;
  duplicateReason?: string;
  arOverrideReason?: string;
  isDeleted?: boolean;
  deletedAt?: string;
  deletedBy?: string;
  deletionReason?: string;
  previousStatus?: 'Draft' | 'Approved';
  riskControlStatus?: RiskControlReviewStatus;
  riskControlRemarks?: string;
  riskControlReviewedAt?: string;
  riskControlReviewedBy?: string;
  riskControlReviewedByName?: string;
  riskControlHistory?: RiskControlStatusHistoryEntry[];
}

export interface AuditLogEntry {
  timestamp: string;
  actor: string;
  targetContractId: string;
  fieldChanged: string;
  oldValue: string;
  newValue: string;
  reason: string;
}

export interface UserPermissionEntry {
  email: string;
  uid?: string;
  role: UserRole;
  accountStatus: AccountStatus;
  emailVerified: boolean;
  emailVerifiedAt?: string;
  registeredAt?: string;
  department?: string;
  requestNote?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  reviewNote?: string;
  mfaEnabled?: boolean;
  mfaEnrolledAt?: string;
  authProvider?: string;
  canOverrideAr: boolean;
  canApprove: boolean;
  canDelete?: boolean;
  canUpdateMachineStatus?: boolean;
  disabled?: boolean;
  displayName?: string;
}

export interface SystemConfig {
  contractIdPrefix: string;
  runningNumbers: Record<string, number>;
  defaultInterestMethod: InterestMethod;
  availableInstallmentPeriods: InstallmentPeriod[];
  downPaymentOptions: number[];
  companyName: string;
  companyAddress: string;
  companyLogoDataUrl: string | null;
  authorizedUsers: UserPermissionEntry[];
}

export interface SignatureNames {
  preparedByName: string;
  preparedByPosition: string;
  preparedDate: string;
  reviewedByName: string;
  reviewedByPosition: string;
  reviewedDate: string;
  approvedByName: string;
  approvedByPosition: string;
  approvedDate: string;
}

export type SheetsAuthMode = 'oauth' | 'service_account';

export type SheetsAuthStatus =
  | 'active'
  | 'refreshing'
  | 'needs_reauth'
  | 'revoked'
  | 'service_account'
  | 'disconnected'
  | 'error';

export type AuthErrorCode =
  | 'PORTAL_AUTH_REQUIRED'
  | 'PORTAL_SESSION_EXPIRED'
  | 'EMAIL_VERIFICATION_REQUIRED'
  | 'ACCOUNT_NOT_REGISTERED'
  | 'ACCOUNT_PENDING_APPROVAL'
  | 'ACCOUNT_REJECTED'
  | 'MFA_REQUIRED'
  | 'INITIAL_SETUP_CLOSED'
  | 'USER_DISABLED'
  | 'ACCESS_TOKEN_EXPIRED'
  | 'INVALID_TOKEN'
  | 'REFRESH_TOKEN_REVOKED'
  | 'INSUFFICIENT_PERMISSION'
  | 'SHEETS_API_UNAVAILABLE'
  | 'DUPLICATE_CONTRACT_ID'
  | 'DUPLICATE_MACHINE_SERIAL'
  | 'NETWORK_ERROR'
  | 'UNKNOWN_ERROR';

export interface ConnectionStatus {
  connected: boolean;
  spreadsheetId: string | null;
  spreadsheetUrl: string | null;
  spreadsheetTitle: string | null;
  sheetsPresent: string[];
  lastSyncedAt: string | null;
  error: string | null;
  authMode?: SheetsAuthMode;
  sheetsAuthStatus?: SheetsAuthStatus;
  serviceAccountEmail?: string | null;
  oauthExpiresAt?: number | null;
  offlineOAuthConfigured?: boolean;
  hasRefreshToken?: boolean;
}

export const INSTALLMENT_PERIODS: InstallmentPeriod[] = [12, 24, 36, 48, 60];
export const DOWN_PAYMENT_PRESETS: number[] = [0, 5, 10, 15];
export const DEFAULT_INTEREST_RATES: number[] = [2.99, 3.5, 4.5, 5.0];
export const ALL_USER_ROLES: UserRole[] = [
  'Super Admin',
  'Risk Control',
  'Approver',
  'Viewer',
];

export const ALL_RISK_CONTROL_STATUSES: RiskControlReviewStatus[] = [
  'Approved',
  'Pending',
  'Not Approved',
];

// ============================================================================
// Phase 2: Machine Tracking & Repossession Management Types
// ============================================================================

export type MachineIntakeType =
  | 'Repossessed due to Payment Default'
  | 'Voluntary Return by Customer';

export type MachineCondition =
  | 'Normal'
  | 'Minor Damage'
  | 'Major Damage'
  | 'Pending Inspection';

export type MachineStatus =
  | 'Received'
  | 'In Storage'
  | 'Under Inspection'
  | 'Redemption Processing'
  | 'Redeemed / Released'
  | 'Other Disposition';

export type RhpLinkStatus =
  | 'Not Linked'
  | 'Pending Confirmation'
  | 'Linked';

export interface MachineRecord {
  machineRecordId: string;
  machineSerialNumber: string;
  machineModel: string;
  brand: string;
  originalContractNumber: string;
  customerId: string;
  customerName: string;
  currentProvince: string;
  currentBranch: string;
  currentMachineStatus: MachineStatus;
  currentRhpLinkStatus: RhpLinkStatus;
  latestIntakeType: MachineIntakeType;
  latestDateReceived: string;
  latestCondition: MachineCondition;
  intakeCount: number;
  duplicateOverride?: boolean;
  duplicateOverrideReason?: string;
  remarks: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface MachineReturnHistoryEntry {
  intakeId: string;
  machineRecordId: string;
  machineSerialNumber: string;
  customerId: string;
  customerName: string;
  originalContractNumber: string;
  intakeType: MachineIntakeType;
  actualDateReceived: string;
  receivedBy: string;
  machineCondition: MachineCondition;
  province: string;
  branch: string;
  remarks: string;
  isRepeatReturn: boolean;
  createdAt: string;
  createdBy: string;
}

export interface MachineLocationHistoryEntry {
  movementId: string;
  machineRecordId: string;
  machineSerialNumber: string;
  fromProvince: string;
  fromBranch: string;
  toProvince: string;
  toBranch: string;
  movedAt: string;
  movementReason: string;
  movedBy: string;
  receivedBy: string;
  remarks: string;
  correctionOfMovementId?: string;
  createdAt: string;
  createdBy: string;
}

export interface MachineRhpLinkEntry {
  linkId: string;
  machineRecordId: string;
  machineSerialNumber: string;
  rhpContractId: string;
  originalContractNumber: string;
  customerId: string;
  customerName: string;
  rhpReviewStatusSnapshot: RiskControlReviewStatus;
  linkStatus: 'Pending Confirmation' | 'Linked' | 'Unlinked';
  confirmedBy: string;
  confirmedAt: string;
  remarks: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface MachineStatusHistoryEntry {
  statusHistoryId: string;
  machineRecordId: string;
  machineSerialNumber: string;
  oldStatus: MachineStatus | 'New';
  newStatus: MachineStatus;
  reason: string;
  changedAt: string;
  changedBy: string;
  changedByRole: UserRole | string;
}

export interface BranchMasterEntry {
  branchId: string;
  province: string;
  branchName: string;
  active: boolean;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface RhpCandidateContractMatch {
  rhpContractId: string;
  originalContractNumber: string;
  customerId: string;
  customerName: string;
  machineSerialNumber: string;
  transactionDate: string;
  transactionStatus: TransactionStatus;
  riskControlStatus: RiskControlReviewStatus;
  matchedBy: Array<'customerId' | 'machineSerialNumber' | 'originalContractNumber'>;
}

export interface MachineTrackingSnapshot {
  records: MachineRecord[];
  returnHistory: MachineReturnHistoryEntry[];
  locationHistory: MachineLocationHistoryEntry[];
  rhpLinks: MachineRhpLinkEntry[];
  statusHistory: MachineStatusHistoryEntry[];
  branches: BranchMasterEntry[];
  runningNumbers: Record<string, number>;
}

export const ALL_MACHINE_INTAKE_TYPES: MachineIntakeType[] = [
  'Repossessed due to Payment Default',
  'Voluntary Return by Customer',
];

export const ALL_MACHINE_CONDITIONS: MachineCondition[] = [
  'Normal',
  'Minor Damage',
  'Major Damage',
  'Pending Inspection',
];

export const ALL_MACHINE_STATUSES: MachineStatus[] = [
  'Received',
  'In Storage',
  'Under Inspection',
  'Redemption Processing',
  'Redeemed / Released',
  'Other Disposition',
];

export const ALL_RHP_LINK_STATUSES: RhpLinkStatus[] = [
  'Not Linked',
  'Pending Confirmation',
  'Linked',
];

