export type UserRole = 'ADMIN' | 'SMT' | 'DISPLAY';

export type StandbySlotCode = 'L1-A' | 'L1-B' | 'L2-A';

export type EntranceName = 'Gate Entrance 1, Floor 1' | 'Gate Entrance 2, Floor 2';

export type QueueStatus = 'WAITING' | 'BUDDY' | 'PAUSED' | 'FROZEN' | 'OFFLINE';

export type SessionStatus = 'ACTIVE' | 'COMPLETED' | 'CANCELLED' | 'UNFINISHED';

export type TransactionOutcome = 'PENDING' | 'SUCCESS' | 'NO_TRANSACTION';

export type SystemOperationalStatus = 'OPEN' | 'CLOSING' | 'CLOSED';

export type DailyReportStatus = 'IN_PROGRESS' | 'PENDING_RECONCILIATION' | 'FINALIZED';

export interface StandbySlotConfig {
  slotCode: StandbySlotCode;
  floor: 1 | 2;
  entranceName: EntranceName;
  shortLabel: string;
  active: boolean;
}

export interface SmtMasterRecord {
  employeeId: string;
  smtName: string;
  photoUrl: string;
  activeStatus: 'ACTIVE' | 'INACTIVE';
  role: 'SMT' | 'SENIOR_SMT' | 'LEAD_SMT';
  specialty?: string;
  whatsappNumber?: string; // Column G of SMT_MASTER
}

export interface ReminderAccountConfig {
  storeName: string; // Column A of REMINDER_AKUN
  whatsappNumber: string; // Column B of REMINDER_AKUN
}

export interface WhatsAppReminderLog {
  reminderId: string;
  type: 'NEXT_QUEUE' | 'OTP_LOGIN';
  senderStore: string;
  senderWhatsapp: string;
  recipientEmployeeId: string;
  recipientName: string;
  recipientWhatsapp: string;
  standbySlot?: StandbySlotCode;
  message: string;
  status: 'SENT' | 'PENDING_MANUAL' | 'FAILED' | 'SKIPPED_NO_PHONE';
  provider: string;
  waLink: string;
  error?: string;
  createdAt: string;
}

export interface SmtSalesDeptItem {
  dept: string;
  sales: number;
}

export interface SmtSalesMtdRecord {
  employeeId: string;
  smtName: string;
  targetMtd: number;
  actualMtd: number;
  gap: number;
  achievementPercent: number;
  category: string; // Column G of SMT_SALES
  updatedDate: string; // Column J of SMT_SALES
  deptBreakdown: SmtSalesDeptItem[]; // Columns Q–T of SMT_SALES
}

export interface DailyQueueEntry {
  queueId: string;
  date: string; // YYYY-MM-DD (WIB)
  employeeId: string;
  smtName: string;
  queueNumber: number;
  queueStatus: QueueStatus;
  createdAt: string; // ISO WIB string
  updatedAt: string; // ISO WIB string
}

export interface BuddySessionRecord {
  sessionId: string;
  date: string;
  employeeId: string;
  smtName: string;
  entrance: EntranceName;
  standbySlot: StandbySlotCode;
  startTime: string;
  endTime: string | null;
  durationSeconds: number;
  sessionStatus: SessionStatus;
  transactionStatus: TransactionOutcome;
  transactionValue: number;
  fproCount?: number;
  comserValue?: number;
  pendingValue?: number;
  pendingReason?: string;
  notes?: string;
}

export interface TransactionRecord {
  transactionId: string;
  sessionId: string;
  date: string;
  employeeId: string;
  smtName: string;
  transactionValue: number;
  fproCount?: number;
  comserValue?: number;
  transactionTime: string;
  entrance: EntranceName;
  standbySlot: StandbySlotCode;
}

export interface DailyReportRecord {
  date: string;
  totalSmt: number;
  totalBuddy: number;
  successfulTransactions: number;
  noTransactions: number;
  unfinishedSessions: number;
  totalSales: number;
  totalFpro?: number;
  totalComser?: number;
  totalPendingValue?: number;
  averageDurationSeconds: number;
  closingTime: string;
  reportStatus: DailyReportStatus;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  user: string;
  action: string;
  previousValue: string;
  newValue: string;
}

export interface AnnouncementEvent {
  eventId: string;
  sequence: number;
  employeeId: string;
  smtName: string;
  entrance: EntranceName;
  floor: 1 | 2;
  standbySlot: StandbySlotCode;
  message: string;
  createdAt: string;
}

export interface SystemSettingsState {
  storeName: string;
  closingTimeWib: string; // "22:10"
  nextDispatchIndex: number; // 0 => L1-A, 1 => L1-B, 2 => L2-A
  systemStatus: SystemOperationalStatus;
  reportStatus: DailyReportStatus;
  operationalDate: string; // YYYY-MM-DD in Asia/Jakarta
  lastClosingTimestamp: string | null;
  storeLatitude: number;
  storeLongitude: number;
  checkInRadiusMeters: number;
  slots: StandbySlotConfig[];
}

export interface BuddyQueueDatabase {
  settings: SystemSettingsState;
  smtMaster: SmtMasterRecord[];
  reminderAccount: ReminderAccountConfig;
  reminderLogs: WhatsAppReminderLog[];
  smtSalesMtd: SmtSalesMtdRecord[];
  dailyQueue: DailyQueueEntry[];
  buddySessions: BuddySessionRecord[];
  transactions: TransactionRecord[];
  dailyReports: DailyReportRecord[];
  auditLog: AuditLogEntry[];
  announcements: AnnouncementEvent[];
  processedOpIds: string[];
  nextQueueSequence: number;
  announcementSequence: number;
  stateVersion: number;
}

export interface AuthSessionUser {
  role: UserRole;
  displayName: string;
  employeeId?: string;
}

export interface PublicQueueSnapshot {
  settings: SystemSettingsState;
  smtMaster: SmtMasterRecord[];
  reminderAccount: ReminderAccountConfig;
  reminderLogs: WhatsAppReminderLog[];
  smtSalesMtd: SmtSalesMtdRecord[];
  waGatewayConfigured: boolean;
  waitingQueue: DailyQueueEntry[];
  pausedQueue: DailyQueueEntry[];
  frozenQueue: DailyQueueEntry[];
  activeSessions: BuddySessionRecord[];
  todaySessions: BuddySessionRecord[];
  todayTransactions: TransactionRecord[];
  allTransactions: TransactionRecord[];
  allSessions: BuddySessionRecord[];
  dailyReports: DailyReportRecord[];
  auditLog: AuditLogEntry[];
  latestAnnouncement: AnnouncementEvent | null;
  latestReminder: WhatsAppReminderLog | null;
  serverTimeWib: string;
  serverDateWib: string;
  isClosingTimePassed: boolean;
  stateVersion: number;
  persistenceMode: 'google_sheets' | 'gas_lockservice' | 'local_atomic_store';
}
