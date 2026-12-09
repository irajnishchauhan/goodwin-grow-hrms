export type UserRole =
  | 'SUPER_ADMIN'
  | 'COMPANY_ADMIN'
  | 'HR_ADMIN'
  | 'MANAGER'
  | 'EMPLOYEE';

export type TenantStatus = 'ACTIVE' | 'TRIAL' | 'SUSPENDED';

export type SubscriptionPlanId = 'starter' | 'growth' | 'enterprise';

export interface SubscriptionPlan {
  id: SubscriptionPlanId;
  name: string;
  monthlyPriceUSD: number;
  maxEmployees: number;
  features: string[];
  isPopular?: boolean;
}

export interface OnboardingStep {
  id: string;
  title: string;
  description: string;
  completed: boolean;
  route: string;
  data?: any;
}

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  companyCode: string;
  logoUrl?: string;
  industry: string;
  businessEmail: string;
  businessPhone: string;
  registeredAddress: string;
  city: string;
  state: string;
  country: string;
  postalCode: string;
  website: string;
  timezone: string;
  currency: string;
  financialYear: string;
  primaryColor: string;
  status: TenantStatus;
  planId: SubscriptionPlanId;
  maxEmployees: number;
  domain?: string;
  enabledModules: string[];
  subscriptionStart: string;
  subscriptionRenewal: string;
  billingContact: string;
  trialStatus: boolean;
  onboardingChecklist: OnboardingStep[];
  orgTreeRootId?: string;
  workingDays?: string[]; // e.g. ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY']
  weeklyOffDays?: string[]; // e.g. [] for 7-day operation with no weekly off, or ['SUNDAY']
  lockedAttendanceMonths?: string[]; // e.g. ['2026-10'] when payroll cycle is closed
  sandwichLeavePolicy?: boolean; // Indian Labor Standard: weekend sandwiched between leaves counts as leave
  statutoryConfig?: {
    pfEnabled?: boolean;
    esiEnabled?: boolean;
    ptEnabled?: boolean;
    tdsEnabled?: boolean;
    ptState?: string;
  };
  compOffPolicy?: {
    enabled?: boolean;
    minHoursForFullDay?: number;
    minHoursForHalfDay?: number;
  };
  attendanceCutoffDay?: number; // e.g. 1 for calendar month or 26 for 26th-to-25th
  monthlyPaidLeaveLimit?: number; // Max paid leave days per month (default 1.5; excess treated as unpaid LOP)
  createdAt: string;
  updatedAt: string;
}

export interface TenantMembership {
  id: string;
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  role: UserRole;
  status: 'ACTIVE' | 'SUSPENDED';
}

export interface User {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  avatarUrl?: string;
  phone?: string;
  isSuperAdmin: boolean;
  memberships: TenantMembership[];
  activeTenantId?: string; // Currently selected company
  isActive: boolean;
  createdAt: string;
}

export interface Department {
  id: string;
  tenantId: string;
  name: string;
  code: string;
  headEmployeeId?: string;
}

export interface Designation {
  id: string;
  tenantId: string;
  title: string;
  departmentId: string;
  gradeLevel: string;
}

export type EmploymentType = 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'INTERN';
export type EmployeeStatus = 'ACTIVE' | 'PROBATION' | 'NOTICE_PERIOD' | 'TERMINATED' | 'EXITED' | 'ARCHIVED';
export type LoginActivationStatus = 'NOT_INVITED' | 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED';

export interface Employee {
  id: string;
  tenantId: string;
  userId?: string; // Linked when account is activated
  employeeCode: string;
  firstName: string;
  lastName: string;
  workEmail: string;
  personalEmail?: string;
  phone: string;
  dateOfBirth?: string;
  gender: 'MALE' | 'FEMALE' | 'OTHER';
  joiningDate: string;
  departmentId: string;
  designationId: string;
  departmentName?: string;
  designationTitle?: string;
  reportingManagerId?: string;
  reportingManagerName?: string;
  employmentType: EmploymentType;
  status: EmployeeStatus;
  monthlySalary: number;
  panOrTaxId?: string;
  bankAccountNumber?: string;
  bankName?: string;
  ifscCode?: string;
  uan?: string;
  aadhaarNumber?: string;
  taxRegime?: 'NEW' | 'OLD';
  workLocation?: string;
  shiftName?: string;
  avatarUrl?: string;
  loginStatus: LoginActivationStatus;
  invitationId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Invitation {
  id: string;
  tenantId: string;
  tenantName: string;
  employeeId: string;
  employeeName: string;
  email: string;
  role: UserRole;
  token: string;
  tokenHash: string;
  status: LoginActivationStatus;
  createdAt: string;
  expiresAt: string;
  acceptedAt?: string;
  lastSentAt?: string;
}

export interface ImportBatch {
  id: string;
  tenantId: string;
  fileName: string;
  totalRows: number;
  importedCount: number;
  failedCount: number;
  errors: { row: number; email: string; reason: string }[];
  importedAt: string;
}

export interface EmployeeDocument {
  id: string;
  tenantId: string;
  employeeId: string;
  employeeName: string;
  title: string;
  documentType: 'CONTRACT' | 'OFFER_LETTER' | 'IDENTITY_PROOF' | 'TAX_DECLARATION' | 'CERTIFICATE';
  fileName: string;
  fileSize: string;
  uploadedAt: string;
}

// Attendance & Shifts
export type AttendanceStatus =
  | 'PRESENT'
  | 'ABSENT'
  | 'HALF_DAY'
  | 'ON_LEAVE'
  | 'LATE_ENTRY'
  | 'NOT_PUNCHED_IN'
  | 'HOLIDAY';

export interface Shift {
  id: string;
  tenantId: string;
  name: string;
  startTime: string;
  endTime: string;
  graceMinutes: number;
  isDefault: boolean;
  color: string;
}

export interface AttendanceRecord {
  id: string;
  tenantId: string;
  employeeId: string;
  employeeName?: string;
  date: string; // YYYY-MM-DD
  clockInTime?: string;
  clockOutTime?: string;
  workingHours: number;
  totalHours?: number;
  status: AttendanceStatus;
  notes?: string;
  shiftName?: string;
}

export interface RegularizationRequest {
  id: string;
  tenantId: string;
  employeeId: string;
  employeeName: string;
  attendanceDate: string;
  requestedClockIn: string;
  requestedClockOut: string;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  requestedAt: string;
  reviewedBy?: string;
  managerId?: string;
  managerName?: string;
  comment?: string;
}

export interface Holiday {
  id: string;
  tenantId: string;
  name: string;
  date: string;
  dayOfWeek: string;
  isOptional: boolean;
}

// Leaves
export type LeaveStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export interface LeaveType {
  id: string;
  tenantId: string;
  name: string;
  code: string; // CL, SL, PL
  daysPerYear: number;
  color: string;
  isPaid: boolean;
}

export interface LeaveApplication {
  id: string;
  tenantId: string;
  employeeId: string;
  employeeName?: string;
  leaveTypeId: string;
  leaveTypeName?: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  isHalfDay?: boolean;
  halfDayPeriod?: 'FIRST_HALF' | 'SECOND_HALF';
  reason: string;
  status: LeaveStatus;
  appliedAt: string;
  reviewedBy?: string;
  reviewComment?: string;
}

// Notifications
export type NotificationType =
  | 'LEAVE_SUBMITTED'
  | 'LEAVE_APPROVED'
  | 'LEAVE_REJECTED'
  | 'REGULARIZATION_SUBMITTED'
  | 'REGULARIZATION_APPROVED'
  | 'REGULARIZATION_REJECTED'
  | 'SALARY_PAID'
  | 'ATTENDANCE_MISSED';

export interface AppNotification {
  id: string;
  tenantId: string;
  userId?: string;
  employeeId?: string;
  recipientEmail?: string;
  title: string;
  message: string;
  type: NotificationType;
  isRead: boolean;
  linkUrl?: string;
  createdAt: string;
}

// Payroll
export interface SalaryComponentConfig {
  id: string;
  tenantId: string;
  name: string;
  code: string;
  type: 'EARNING' | 'DEDUCTION';
  percentageOfBasic?: number;
  isTaxable: boolean;
  isMandatory: boolean;
}

export interface SalarySlip {
  id: string;
  tenantId: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  departmentName: string;
  month: string; // '2026-10'
  basicPay: number;
  hra: number;
  specialAllowance: number;
  grossSalary: number;
  providentFund: number;
  esi: number;
  professionalTax: number;
  taxDeduction: number;
  totalDeductions: number;
  netPay: number;
  paymentStatus: 'PAID' | 'PENDING' | 'PROCESSING';
  paymentConfirmedAt?: string;
  paymentConfirmedBy?: string;
  paymentReference?: string;
  generatedDate: string;
  // Keka Standard Payroll Metrics
  totalCalendarDays?: number;
  payableDays?: number;
  lopDays?: number;
  paidLeaveDays?: number;
  unpaidLeaveDays?: number;
  designationTitle?: string;
  bankName?: string;
  bankAccountNumber?: string;
  ifscCode?: string;
  panOrTaxId?: string;
  uan?: string;
  taxRegime?: 'NEW' | 'OLD';
  workLocation?: string;
  joiningDate?: string;
  paymentMode?: string;
}

// Recruitment & ATS
export type CandidateStage =
  | 'APPLIED'
  | 'SCREENING'
  | 'TECHNICAL_INTERVIEW'
  | 'HR_ROUND'
  | 'OFFERED'
  | 'HIRED'
  | 'REJECTED';

export interface JobOpening {
  id: string;
  tenantId: string;
  title: string;
  departmentId: string;
  departmentName: string;
  experienceLevel: string;
  employmentType: EmploymentType;
  openingsCount: number;
  location: string;
  salaryRange: string;
  status: 'OPEN' | 'ON_HOLD' | 'CLOSED';
  description: string;
  createdAt: string;
}

export interface JobApplicant {
  id: string;
  tenantId: string;
  jobOpeningId: string;
  jobTitle: string;
  fullName: string;
  email: string;
  phone: string;
  stage: CandidateStage;
  experienceYears: number;
  currentCompany?: string;
  expectedSalary: string;
  rating?: number; // 1-5
  notes?: string;
  appliedDate: string;
}

export interface AuditLogEntry {
  id: string;
  tenantId: string | null;
  tenantName?: string;
  actorEmail: string;
  actorRole: UserRole;
  action: string;
  resource: string;
  resourceId?: string;
  ipAddress: string;
  timestamp: string;
  details?: Record<string, unknown>;
}

// Expense Claims & Reimbursements (Frappe / Keka Parity)
export type ExpenseStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'REIMBURSED';
export type ExpenseCategory = 'TRAVEL' | 'FUEL_FLEET' | 'MEALS' | 'LODGING' | 'SUPPLIES' | 'MEDICAL' | 'OTHER';

export interface ExpenseClaim {
  id: string;
  tenantId: string;
  employeeId: string;
  employeeName: string;
  employeeCode?: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  expenseDate: string;
  receiptRef?: string;
  description: string;
  status: ExpenseStatus;
  submittedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewComment?: string;
}

// Company Asset Management (Horilla / Frappe Parity)
export type AssetStatus = 'AVAILABLE' | 'ASSIGNED' | 'MAINTENANCE' | 'RETIRED';
export type AssetCategory = 'LAPTOP' | 'MOBILE' | 'VEHICLE' | 'SIM_CARD' | 'ID_BADGE' | 'TOOLS' | 'OTHER';

export interface CompanyAsset {
  id: string;
  tenantId: string;
  assetCode: string;
  name: string;
  category: AssetCategory;
  serialNumber?: string;
  purchaseDate?: string;
  purchaseCost?: number;
  condition: 'NEW' | 'GOOD' | 'FAIR' | 'DAMAGED';
  status: AssetStatus;
  assignedEmployeeId?: string;
  assignedEmployeeName?: string;
  assignedDate?: string;
  notes?: string;
  updatedAt: string;
}

// Employee Lifecycle: Onboarding & Exit Checklists (Frappe / Horilla Parity)
export interface LifecycleTaskItem {
  id: string;
  label: string;
  category: string;
  completed: boolean;
  completedAt?: string;
  completedBy?: string;
}

export interface EmployeeLifecycleRecord {
  id: string;
  tenantId: string;
  employeeId: string;
  employeeName: string;
  employeeCode?: string;
  departmentName?: string;
  type: 'ONBOARDING' | 'EXIT';
  status: 'IN_PROGRESS' | 'COMPLETED';
  targetDate: string; // Joining date or Last working day
  exitReason?: string;
  noticePeriodDays?: number;
  tasks: LifecycleTaskItem[];
  createdAt: string;
  updatedAt: string;
}

// Performance Goals / KRA Appraisals (Frappe / Horilla / OrangeHRM Parity)
export interface PerformanceGoal {
  id: string;
  tenantId: string;
  employeeId: string;
  employeeName: string;
  departmentName?: string;
  cycle: string; // e.g. '2026 Q4' or 'FY 2026-27'
  title: string;
  kpiTarget: string;
  weightage: number; // %
  progress: number; // 0 - 100
  selfRating?: number; // 1 - 5
  managerRating?: number; // 1 - 5
  managerFeedback?: string;
  status: 'IN_PROGRESS' | 'SUBMITTED' | 'REVIEWED';
  updatedAt: string;
}
