const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5000"
).replace(/\/+$/, "");

const TOKEN_STORAGE_KEY = "ledgerguard_token";

export interface User {
  userId: string;
  name: string;
  email: string;
  organizationId: string;
  role: "owner" | "admin" | "member";
}

export interface LoginResponse {
  accessToken: string;
  user: User;
}

export type CompanySize = "1-10" | "11-50" | "51-200" | "201-500" | "500+";

export interface RegisterOrganizationInput {
  name: string;
  companyEmail: string;
  companyDomain: string;
  contactNumber: string;
  companySize: CompanySize;
  companyAddress: string;

  ownerName: string;
  ownerEmail: string;
  ownerPassword: string;
}

export interface RegisterOrganizationResponse {
  organizationId: string;
  organizationName: string;
  slug: string;
  databaseName: string;
  status: string;
  companyEmail?: string;
  companyDomain?: string;
  contactNumber?: string;
  companySize?: string;
  companyAddress?: string;
  owner: {
    userId: string;
    name: string;
    email: string;
    role: "owner";
  };
}

export interface DashboardResponse {
  organization: {
    id: string;
    name: string;
    slug: string;
    companyEmail: string;
    companyDomain: string;
    contactNumber: string;
    companySize: string;
    companyAddress: string;
    status: string;
    createdAt: string;
  };
  currentUser: {
    id: string;
    name: string;
    email: string;
    role: "owner" | "admin" | "member";
  };
  statistics?: {
    totalUsers: number;
    activeUsers: number;
    inactiveUsers: number;
  };
}

export interface TenantConnectionResponse {
  userId: string;
  organizationId: string;
  role: "owner" | "admin" | "member";
  databaseName: string;
  connectionState: number;
}

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  success: boolean;
  data: T[];
  pagination: PaginationMeta;
}

export type AccountStatus = "active" | "blocked" | "closed";

export interface Account {
  _id: string;
  userId: string;
  accountNumber: string;
  balancePaise: number;
  currency: string;
  status: AccountStatus;
  createdAt: string;
  updatedAt: string;
}

export interface AccountListResponse {
  success: boolean;
  count: number;
  data: Account[];
}

export type TransactionType = "credit" | "debit";
export type TransactionStatus =
  | "pending"
  | "completed"
  | "failed"
  | "reversed";

export interface TransactionReferenceDetails {
  referenceType?: string;
  referenceId?: string;
  description?: string;
}

export interface Transaction {
  _id: string;
  eventId: string;
  accountId: string;
  amountPaise: number;
  type: TransactionType;
  status: TransactionStatus;
  reversalOf?: string;
  reversedBy?: string;
  referenceDetails?: TransactionReferenceDetails;
  createdAt: string;
  updatedAt: string;
}

export interface TransactionFilters {
  page?: number;
  limit?: number;
  type?: TransactionType;
  status?: TransactionStatus;
  sort?: "newest" | "oldest";
}

export interface LedgerMutationInput {
  accountId: string;
  eventId: string;
  amountPaise: number;
  referenceDetails?: TransactionReferenceDetails;
}

export interface LedgerMutationResult {
  isDuplicate: boolean;
  account?: Account;
  transaction?: Transaction;
}

export interface ReverseTransactionInput {
  transactionId: string;
  eventId: string;
  referenceDetails?: {
    description?: string;
  };
}

export interface ReverseTransactionResult {
  isDuplicate: boolean;
  account?: Account;
  transaction?: Transaction;
  originalTransaction?: Transaction;
}

export type AuditAction =
  | "ACCOUNT_CREATED"
  | "MONEY_CREDITED"
  | "MONEY_DEBITED"
  | "TRANSACTION_REVERSED";

export type AuditTargetType = "account" | "transaction";

export interface AuditLogItem {
  _id: string;
  organizationId: string;
  userId: string;
  action: AuditAction | string;
  targetType: AuditTargetType;
  targetId: string;
  description: string;
  metadata: Record<string, unknown>;
  createdAt: string;
  user?: {
    name: string;
    email: string;
  } | null;
}

export interface AuditLogFilters {
  page?: number;
  limit?: number;
  action?: AuditAction;
  targetType?: AuditTargetType;
  targetId?: string;
  userId?: string;
  startDate?: string;
  endDate?: string;
}

export interface ReportDateFilters {
  startDate?: string;
  endDate?: string;
}

export interface AccountSummaryResponse {
  account: {
    accountId: string;
    accountNumber: string;
    balancePaise: number;
    currency: string;
    status: AccountStatus;
  };
  period: {
    startDate: string | null;
    endDate: string | null;
  };
  summary: {
    totalCreditsPaise: number;
    totalDebitsPaise: number;
    netAmountPaise: number;
    transactionCount: number;
    completedCount: number;
    reversedCount: number;
    failedCount: number;
    pendingCount: number;
  };
}

export interface DailySeriesPoint {
  date: string;
  creditsPaise: number;
  debitsPaise: number;
  transactionCount: number;
}

export interface TransactionSummaryFilters extends ReportDateFilters {
  accountId?: string;
  type?: TransactionType;
  status?: TransactionStatus;
}

export interface TransactionSummaryResponse {
  totalTransactions: number;
  completedTransactions: number;
  reversedTransactions: number;
  failedTransactions: number;
  pendingTransactions: number;
  totalCreditsPaise: number;
  totalDebitsPaise: number;
  netAmountPaise: number;
  period: {
    startDate: string | null;
    endDate: string | null;
  };
  dailySeries: DailySeriesPoint[];
}

export interface TransactionReportFilters extends TransactionSummaryFilters {
  page?: number;
  limit?: number;
}

export interface TransactionReportResponse {
  success: boolean;
  count: number;
  transactions: Transaction[];
  pagination: PaginationMeta;
}

export interface StatementFilters extends ReportDateFilters {
  page?: number;
  limit?: number;
}

export interface StatementTransaction extends Transaction {
  runningBalancePaise: number;
}

export interface AccountStatementResponse {
  account: {
    accountId: string;
    accountNumber: string;
    currency: string;
    status: AccountStatus;
  };
  statementPeriod: {
    startDate: string | null;
    endDate: string | null;
    boundaryRule: string;
  };
  accountingRule: string;
  openingBalancePaise: number;
  totalCreditsPaise: number;
  totalDebitsPaise: number;
  netChangePaise: number;
  closingBalancePaise: number;
  currentBalancePaise: number;
  transactions: StatementTransaction[];
  pagination: PaginationMeta;
}

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export const setUnauthorizedHandler = (
  handler: (() => void) | null
): void => {
  unauthorizedHandler = handler;
};

const buildQueryString = (
  params: Record<string, string | number | undefined | null>
): string => {
  const searchParams = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      searchParams.set(key, String(value));
    }
  }

  const query = searchParams.toString();
  return query ? `?${query}` : "";
};

export const formatPaiseToInr = (paise: number): string => {
  const rupees = paise / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rupees);
};

async function request<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const token = sessionStorage.getItem(TOKEN_STORAGE_KEY);

  const headers = new Headers(options.headers);
  headers.set("Content-Type", "application/json");

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  let response: Response;

  try {
    response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError(
      "Unable to connect to LedgerGuard server.",
      0
    );
  }

  const result = (await response.json().catch(() => null)) as {
    message?: string;
    code?: string;
  } | null;

  if (!response.ok) {
    if (
      response.status === 401 &&
      endpoint !== "/api/auth/login" &&
      endpoint !== "/api/auth/me" &&
      sessionStorage.getItem(TOKEN_STORAGE_KEY)
    ) {
      logoutUser();
      unauthorizedHandler?.();
    }

    throw new ApiError(
      result?.message || "Something went wrong.",
      response.status,
      result?.code
    );
  }

  return result as T;
}

export const loginUser = async (
  email: string,
  password: string
): Promise<LoginResponse> => {
  const response = await request<ApiResponse<LoginResponse>>(
    "/api/auth/login",
    {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }
  );

  sessionStorage.setItem(
    TOKEN_STORAGE_KEY,
    response.data.accessToken
  );

  return response.data;
};

export const getCurrentUser = async (): Promise<ApiResponse<User>> => {
  return request<ApiResponse<User>>("/api/auth/me");
};

export const getDashboardOverview = async (): Promise<ApiResponse<DashboardResponse>> => {
  return request<ApiResponse<DashboardResponse>>(
    "/api/dashboard/overview"
  );
};

export const getTenantConnection = async (): Promise<
  ApiResponse<TenantConnectionResponse>
> => {
  return request<ApiResponse<TenantConnectionResponse>>(
    "/api/tenant-test/connection"
  );
};

export const registerOrganization = async (
  data: RegisterOrganizationInput
): Promise<ApiResponse<RegisterOrganizationResponse>> => {
  return request<ApiResponse<RegisterOrganizationResponse>>(
    "/api/organizations/register",
    {
      method: "POST",
      body: JSON.stringify(data),
    }
  );
};

export const logoutUser = (): void => {
  sessionStorage.removeItem(TOKEN_STORAGE_KEY);
};

// Accounts
export const getAccounts = async (): Promise<AccountListResponse> => {
  return request<AccountListResponse>("/api/accounts");
};

export const getAccountById = async (
  accountId: string
): Promise<ApiResponse<Account>> => {
  return request<ApiResponse<Account>>(
    `/api/accounts/${encodeURIComponent(accountId)}`
  );
};

export const createAccount = async (): Promise<ApiResponse<Account>> => {
  return request<ApiResponse<Account>>("/api/accounts", {
    method: "POST",
    body: JSON.stringify({}),
  });
};

// Transactions
export const getTransactions = async (
  filters: TransactionFilters = {}
): Promise<PaginatedResponse<Transaction>> => {
  const qs = buildQueryString({
    page: filters.page,
    limit: filters.limit,
    type: filters.type,
    status: filters.status,
    sort: filters.sort,
  });
  return request<PaginatedResponse<Transaction>>(`/api/transactions${qs}`);
};

export const getAccountTransactions = async (
  accountId: string,
  filters: TransactionFilters = {}
): Promise<PaginatedResponse<Transaction>> => {
  const qs = buildQueryString({
    page: filters.page,
    limit: filters.limit,
    type: filters.type,
    status: filters.status,
    sort: filters.sort,
  });
  return request<PaginatedResponse<Transaction>>(
    `/api/transactions/account/${encodeURIComponent(accountId)}${qs}`
  );
};

export const getTransactionById = async (
  transactionId: string
): Promise<ApiResponse<Transaction>> => {
  return request<ApiResponse<Transaction>>(
    `/api/transactions/${encodeURIComponent(transactionId)}`
  );
};

// Ledger operations
export const creditAccount = async (
  payload: LedgerMutationInput
): Promise<ApiResponse<LedgerMutationResult>> => {
  return request<ApiResponse<LedgerMutationResult>>("/api/ledger/credit", {
    method: "POST",
    body: JSON.stringify(payload),
  });
};

export const debitAccount = async (
  payload: LedgerMutationInput
): Promise<ApiResponse<LedgerMutationResult>> => {
  return request<ApiResponse<LedgerMutationResult>>("/api/ledger/debit", {
    method: "POST",
    body: JSON.stringify(payload),
  });
};

export const reverseTransaction = async (
  payload: ReverseTransactionInput
): Promise<ApiResponse<ReverseTransactionResult>> => {
  return request<ApiResponse<ReverseTransactionResult>>("/api/ledger/reverse", {
    method: "POST",
    body: JSON.stringify(payload),
  });
};

// Audit logs
export const getAuditLogs = async (
  filters: AuditLogFilters = {}
): Promise<PaginatedResponse<AuditLogItem>> => {
  const qs = buildQueryString({
    page: filters.page,
    limit: filters.limit,
    action: filters.action,
    targetType: filters.targetType,
    targetId: filters.targetId,
    userId: filters.userId,
    startDate: filters.startDate,
    endDate: filters.endDate,
  });
  return request<PaginatedResponse<AuditLogItem>>(`/api/audit-logs${qs}`);
};

// Reports & statements
export const getAccountSummary = async (
  accountId: string,
  filters: ReportDateFilters = {}
): Promise<AccountSummaryResponse> => {
  const qs = buildQueryString({
    startDate: filters.startDate,
    endDate: filters.endDate,
  });
  return request<AccountSummaryResponse>(
    `/api/reports/accounts/${encodeURIComponent(accountId)}/summary${qs}`
  );
};

export const getTransactionSummary = async (
  filters: TransactionSummaryFilters = {}
): Promise<TransactionSummaryResponse> => {
  const qs = buildQueryString({
    startDate: filters.startDate,
    endDate: filters.endDate,
    accountId: filters.accountId,
    type: filters.type,
    status: filters.status,
  });
  return request<TransactionSummaryResponse>(
    `/api/reports/transactions/summary${qs}`
  );
};

export const getTransactionReport = async (
  filters: TransactionReportFilters = {}
): Promise<TransactionReportResponse> => {
  const qs = buildQueryString({
    page: filters.page,
    limit: filters.limit,
    startDate: filters.startDate,
    endDate: filters.endDate,
    accountId: filters.accountId,
    type: filters.type,
    status: filters.status,
  });
  return request<TransactionReportResponse>(
    `/api/reports/transactions${qs}`
  );
};

export const getAccountStatement = async (
  accountId: string,
  filters: StatementFilters = {}
): Promise<AccountStatementResponse> => {
  const qs = buildQueryString({
    page: filters.page,
    limit: filters.limit,
    startDate: filters.startDate,
    endDate: filters.endDate,
  });
  return request<AccountStatementResponse>(
    `/api/reports/accounts/${encodeURIComponent(accountId)}/statement${qs}`
  );
};
