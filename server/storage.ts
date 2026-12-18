import { db, pool } from "./db";
import {
  staffDocuments, approvedProcesses, agendaReminders,
  type StaffDocument, type InsertStaffDocument,
  type ApprovedProcess, type InsertApprovedProcess, type UpdateApprovedProcessRequest,
  type AgendaReminder, type InsertAgendaReminder, type UpdateAgendaReminderRequest,
  users, organizations, notifications, pushSubscriptions, auditLogs, residents, medications, staff, occurrences, shiftAssignments,
  medicalRecords, comorbidities, familyMembers, patientDocuments, contracts, monthlyFees, accountsPayable, medicationAdministrations, crmOpportunities,
  commercialContacts, commercialActivities, commercialTasks, manualBillingCycles,
  timeClockLocations, timeClockEntries, timeClockAdjustmentRequests, timeClockAuditLogs, timeClockClosures,
  pharmacyItems, pharmacyLots, pharmacyMovements,
  servicePlans,
  referralPartners,
  promoCampaigns,
  type User, type InsertUser,
  type Organization, type InsertOrganization,
  type ReferralPartner, type InsertReferralPartner,
  type PromoCampaign, type InsertPromoCampaign,
  type AppNotification, type InsertNotification,
  type PushSubscriptionRecord, type InsertPushSubscription,
  type AuditLog, type InsertAuditLog,
  type Resident, type InsertResident, type UpdateResidentRequest,
  type Medication, type InsertMedication, type UpdateMedicationRequest,
  type StaffMember, type InsertStaff, type UpdateStaffRequest,
  type Occurrence, type InsertOccurrence, type UpdateOccurrenceRequest,
  type ShiftAssignment, type InsertShiftAssignment, type UpdateShiftAssignmentRequest,
  type MedicalRecord, type InsertMedicalRecord,
  type Comorbidity, type InsertComorbidity,
  type FamilyMember, type InsertFamilyMember,
  type PatientDocument, type InsertPatientDocument,
  type Contract, type InsertContract, type UpdateContractRequest,
  type MonthlyFee, type InsertMonthlyFee, type UpdateMonthlyFeeRequest,
  type AccountPayable, type InsertAccountPayable, type UpdateAccountPayableRequest,
  type MedicationAdministration, type InsertMedicationAdministration,
  type PharmacyItem, type InsertPharmacyItem, type UpdatePharmacyItemRequest,
  type PharmacyLot, type InsertPharmacyLot, type UpdatePharmacyLotRequest,
  type PharmacyMovement, type InsertPharmacyMovement,
  type ServicePlan, type InsertServicePlan, type UpdateServicePlanRequest,
  type CrmOpportunity, type InsertCrmOpportunity, type UpdateCrmOpportunityRequest,
  type CommercialContact, type InsertCommercialContact,
  type CommercialActivity, type InsertCommercialActivity,
  type CommercialTask, type InsertCommercialTask,
  type ManualBillingCycle, type InsertManualBillingCycle,
  type TimeClockLocation, type InsertTimeClockLocation, type UpdateTimeClockLocationRequest,
  type TimeClockEntry, type InsertTimeClockEntry, type UpdateTimeClockEntryRequest,
  type TimeClockAdjustmentRequest, type InsertTimeClockAdjustmentRequest, type UpdateTimeClockAdjustmentRequest,
  type TimeClockAuditLog, type InsertTimeClockAuditLog,
  type TimeClockClosure, type InsertTimeClockClosure, type UpdateTimeClockClosureRequest,
  type DashboardStats,
} from "@shared/schema";
import { eq, like, desc, sql, and, gte, lte, lt, ilike, asc, inArray, getTableColumns, isNull, isNotNull, or } from "drizzle-orm";
import { aliasedTable } from "drizzle-orm/alias";
import { hashPassword, isPasswordHash, omitImmutableResourceFields } from "./security";
import { syncPharmacyStockForAdministration } from "./pharmacy-stock";

const normalizePortalUsername = (username: string) => username.trim().toLowerCase();
const DEFAULT_PAYMENT_GRACE_DAYS = 10;
const STRIPE_CURRENT_STATUSES = new Set(["active", "trialing"]);
const STRIPE_GRACE_STATUSES = new Set(["past_due", "unpaid", "incomplete"]);
const getPaymentGraceDays = (value?: number | null) => {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) return DEFAULT_PAYMENT_GRACE_DAYS;
  return Math.min(parsed, 60);
};
const withinGracePeriod = (since?: Date | string | null, graceDays = DEFAULT_PAYMENT_GRACE_DAYS) => {
  if (!since) return false;
  const date = since instanceof Date ? new Date(since) : new Date(since);
  if (Number.isNaN(date.getTime())) return false;
  return Date.now() <= date.getTime() + graceDays * 24 * 60 * 60 * 1000;
};
const stripeAccessIsCurrent = (org: Partial<Organization>) => {
  const status = org.stripeSubscriptionStatus;
  if (status && STRIPE_CURRENT_STATUSES.has(status)) return true;
  if (status && STRIPE_GRACE_STATUSES.has(status)) {
    return withinGracePeriod(org.subscriptionUpdatedAt, getPaymentGraceDays(org.paymentGraceDays));
  }
  return false;
};
const manualAccessExpired = (value?: Date | string | null) => {
  if (!value) return false;
  const date = value instanceof Date ? new Date(value) : new Date(value);
  return !Number.isNaN(date.getTime()) && date.getTime() < Date.now();
};
const manualAccessIsCurrent = (value?: Date | string | null) => {
  if (!value) return false;
  const date = value instanceof Date ? new Date(value) : new Date(value);
  return !Number.isNaN(date.getTime()) && date.getTime() >= Date.now();
};
const normalizeOrganizationStatus = (org: Partial<Organization>): "active" | "inactive" | "restricted" => {
  const rawStatus = typeof org.status === "string" ? org.status.toLowerCase().trim() : "";
  const normalized = rawStatus === "active" || rawStatus === "inactive" || rawStatus === "restricted"
    ? rawStatus
    : org.active === false ? "inactive" : "active";
  if (normalized === "restricted" && (stripeAccessIsCurrent(org) || manualAccessIsCurrent(org.manualAccessUntil))) {
    return "active";
  }
  const hasStripeStatus = typeof org.stripeSubscriptionStatus === "string" && org.stripeSubscriptionStatus.trim().length > 0;
  if (
    normalized === "active"
    && !stripeAccessIsCurrent(org)
    && (manualAccessExpired(org.manualAccessUntil) || hasStripeStatus)
  ) {
    return "restricted";
  }
  return normalized;
};

const MEDICATION_TIME_REGEX = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const HOUR_IN_MS = 60 * 60 * 1000;
const MINUTE_IN_MS = 60 * 1000;

type ParsedMedicationTime = { hour: number; minute: number; label: string };
type CrmOpportunityQuery = {
  stage?: string;
  search?: string;
  ownerId?: number;
  ownerStaffId?: number;
  source?: string;
  expectedCloseFrom?: string;
  expectedCloseTo?: string;
  followUpStatus?: "pending" | "overdue" | "today" | "none";
};
type PaginatedCrmOpportunities = {
  items: (CrmOpportunity & { ownerName?: string | null; ownerStaffName?: string | null })[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  totalAmount: number;
  stageCounts: Array<{ stage: string; count: number; amount: number }>;
};

function parseDateOnly(value: string | Date | null | undefined, endOfDay = false): Date | null {
  if (!value) return null;
  if (value instanceof Date) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    date.setHours(endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0, endOfDay ? 999 : 0);
    return date;
  }
  const raw = String(value).trim();
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const parsed = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 0, 0, 0, 0);
  if (Number.isNaN(parsed.getTime())) return null;
  if (endOfDay) parsed.setHours(23, 59, 59, 999);
  return parsed;
}

function parseMedicationScheduleTimes(scheduleTime: string | null | undefined): ParsedMedicationTime[] {
  const parsedTimes: ParsedMedicationTime[] = [];
  if (scheduleTime && scheduleTime.trim().length > 0) {
    const tokens = scheduleTime
      .split(/[\n,;|]+/g)
      .map((token) => token.trim())
      .filter((token) => token.length > 0);

    for (const token of tokens) {
      const match = token.match(MEDICATION_TIME_REGEX);
      if (!match) continue;
      const hour = Number(match[1]);
      const minute = Number(match[2]);
      parsedTimes.push({
        hour,
        minute,
        label: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
      });
    }
  }

  const dedupMap = new Map<string, ParsedMedicationTime>();
  parsedTimes.forEach((item) => dedupMap.set(item.label, item));
  return Array.from(dedupMap.values()).sort((left, right) =>
    (left.hour * 60 + left.minute) - (right.hour * 60 + right.minute),
  );
}

function parseMedicationIntervalHours(frequency: string | null | undefined): number | null {
  const normalizedFrequency = (frequency ?? "").trim().toLowerCase();
  if (!normalizedFrequency) return null;
  if (normalizedFrequency.includes("sob demanda")) return null;
  if (normalizedFrequency.includes("semanal")) return 24 * 7;

  const legacyEveryHourMatch = normalizedFrequency.match(/^(\d{1,2})\s*h\s*\/\s*\d{1,2}\s*h$/);
  if (legacyEveryHourMatch) {
    const legacyHours = Number(legacyEveryHourMatch[1]);
    if (legacyHours >= 1 && legacyHours <= 24) return legacyHours;
  }

  const everyHourMatch = normalizedFrequency.match(/(?:a cada\s*)?(\d{1,2})\s*h/);
  if (everyHourMatch) {
    const everyHours = Number(everyHourMatch[1]);
    if (everyHours >= 1 && everyHours <= 24) return everyHours;
  }

  const timesPerDayMatch = normalizedFrequency.match(/(\d{1,2})\s*x\s*ao\s*dia/);
  if (timesPerDayMatch) {
    const timesPerDay = Number(timesPerDayMatch[1]);
    if (timesPerDay >= 1 && timesPerDay <= 24 && 24 % timesPerDay === 0) {
      return 24 / timesPerDay;
    }
  }

  return null;
}

function isOnDemandFrequency(frequency: string | null | undefined): boolean {
  return (frequency ?? "").trim().toLowerCase().includes("sob demanda");
}

function buildMedicationDoseKey(medicationId: number, scheduledFor: Date): string {
  const minuteBucket = Math.round(scheduledFor.getTime() / MINUTE_IN_MS);
  return `${medicationId}:${minuteBucket}`;
}

function countOverdueMedicationDoses(
  activeMedications: Medication[],
  administrations: Array<Pick<MedicationAdministration, "medicationId" | "scheduledFor" | "status">>,
  now = new Date(),
): number {
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const administrationByDoseKey = new Map<string, string | null>();

  administrations.forEach((admin) => {
    if (!admin.scheduledFor) return;
    const scheduledFor = new Date(admin.scheduledFor);
    if (Number.isNaN(scheduledFor.getTime())) return;
    administrationByDoseKey.set(buildMedicationDoseKey(admin.medicationId, scheduledFor), admin.status ?? null);
  });

  let overdueCount = 0;
  for (const medication of activeMedications) {
    if (isOnDemandFrequency(medication.frequency)) continue;

    const medicationStart = parseDateOnly(medication.startDate);
    const medicationEnd = parseDateOnly(medication.endDate, true);
    const effectiveStart = new Date(Math.max(todayStart.getTime(), medicationStart?.getTime() ?? todayStart.getTime()));
    const effectiveEnd = new Date(Math.min(now.getTime(), medicationEnd?.getTime() ?? now.getTime()));
    if (effectiveStart.getTime() > effectiveEnd.getTime()) continue;

    const scheduleTimes = parseMedicationScheduleTimes(medication.scheduleTime);
    const intervalHours = parseMedicationIntervalHours(medication.frequency);

    if (intervalHours !== null && scheduleTimes.length <= 1) {
      const baseScheduleTime = scheduleTimes[0] ?? { hour: 8, minute: 0, label: "08:00" };
      const stepInMs = intervalHours * HOUR_IN_MS;
      const anchorDate = medicationStart ?? effectiveStart;
      let occurrenceCursor = new Date(
        anchorDate.getFullYear(),
        anchorDate.getMonth(),
        anchorDate.getDate(),
        baseScheduleTime.hour,
        baseScheduleTime.minute,
        0,
        0,
      );

      if (occurrenceCursor.getTime() < effectiveStart.getTime()) {
        const diffInMs = effectiveStart.getTime() - occurrenceCursor.getTime();
        occurrenceCursor = new Date(occurrenceCursor.getTime() + Math.ceil(diffInMs / stepInMs) * stepInMs);
      }

      while (occurrenceCursor.getTime() <= effectiveEnd.getTime()) {
        const status = administrationByDoseKey.get(buildMedicationDoseKey(medication.id, occurrenceCursor));
        if (status !== "given" && status !== "skipped" && status !== "refused" && status !== "late") {
          overdueCount++;
        }
        occurrenceCursor = new Date(occurrenceCursor.getTime() + stepInMs);
      }
      continue;
    }

    const explicitTimes = scheduleTimes.length > 0 ? scheduleTimes : [{ hour: 8, minute: 0, label: "08:00" }];
    for (const scheduledTime of explicitTimes) {
      const scheduledFor = new Date(
        todayStart.getFullYear(),
        todayStart.getMonth(),
        todayStart.getDate(),
        scheduledTime.hour,
        scheduledTime.minute,
        0,
        0,
      );
      if (scheduledFor.getTime() < effectiveStart.getTime() || scheduledFor.getTime() > effectiveEnd.getTime()) {
        continue;
      }
      const status = administrationByDoseKey.get(buildMedicationDoseKey(medication.id, scheduledFor));
      if (status !== "given" && status !== "skipped" && status !== "refused" && status !== "late") {
        overdueCount++;
      }
    }
  }

  return overdueCount;
}

export interface IStorage {
  // Organizations
  getOrganizations(includeInactive?: boolean): Promise<Organization[]>;
  getOrganization(id: number): Promise<Organization | undefined>;
  getOrganizationsOnboardingSummariesBatch(): Promise<Array<{
    organizationId: number;
    completed: number;
    total: number;
    percent: number;
    checks: Record<string, boolean>;
  }>>;
  getOrganizationByCnpj(cnpj: string): Promise<Organization | undefined>;
  getOrganizationByStripeCustomerId(customerId: string): Promise<Organization | undefined>;
  getOrganizationByStripeSubscriptionId(subscriptionId: string): Promise<Organization | undefined>;
  createOrganization(org: InsertOrganization): Promise<Organization>;
  updateOrganization(id: number, updates: Partial<InsertOrganization>): Promise<Organization>;
  deleteOrganization(id: number): Promise<void>;
  getOrganizationsByReferralPartner(partnerId: number): Promise<Organization[]>;

  // Referral partners
  listReferralPartners(): Promise<Array<ReferralPartner & { signupCount: number }>>;
  getReferralPartner(id: number): Promise<ReferralPartner | undefined>;
  getReferralPartnerByCode(code: string): Promise<ReferralPartner | undefined>;
  createReferralPartner(partner: InsertReferralPartner): Promise<ReferralPartner>;
  updateReferralPartner(id: number, updates: Partial<InsertReferralPartner>): Promise<ReferralPartner>;

  // Promo campaigns
  getPromoCampaign(key: string): Promise<PromoCampaign | undefined>;
  ensurePromoCampaign(key: string): Promise<PromoCampaign>;
  updatePromoCampaign(key: string, updates: Partial<InsertPromoCampaign>): Promise<PromoCampaign>;
  tryReservePromoSlot(key: string, organizationId: number): Promise<{ ok: boolean; campaign: PromoCampaign }>;
  consumePromoSlot(key: string, organizationId: number): Promise<{ ok: boolean; campaign: PromoCampaign }>;
  releasePromoReservation(key: string, organizationId: number): Promise<PromoCampaign | undefined>;
  releaseExpiredPromoReservations(key: string, maxAgeHours?: number): Promise<{ released: number; campaign?: PromoCampaign }>;

  // Users
  getSuperAdminByUsername(username: string): Promise<User | undefined>;
  getUserById(id: number): Promise<User | undefined>;
  getUserByPasswordResetTokenHash(tokenHash: string): Promise<User | undefined>;
  findOrganizationUserForPasswordReset(input: {
    organizationCnpj: string;
    username: string;
    email: string;
  }): Promise<{ user: User; organization: Organization } | undefined>;
  getUserByUsernameAndOrganization(username: string, organizationId: number): Promise<User | undefined>;
  getUsersByOrganization(orgId: number): Promise<User[]>;
  createUser(user: InsertUser): Promise<User>;
  updateUser(id: number, updates: Partial<InsertUser>): Promise<User>;
  deleteUser(id: number): Promise<void>;

  // Notifications
  getNotifications(orgId: number, userId: number, query?: { unreadOnly?: boolean; limit?: number }): Promise<AppNotification[]>;
  countUnreadNotifications(orgId: number, userId: number): Promise<number>;
  createNotification(notification: InsertNotification): Promise<AppNotification>;
  createNotifications(items: InsertNotification[]): Promise<AppNotification[]>;
  upsertPushSubscription(subscription: InsertPushSubscription): Promise<PushSubscriptionRecord>;
  getActivePushSubscriptions(orgId: number, userId: number): Promise<PushSubscriptionRecord[]>;
  deactivatePushSubscription(orgId: number, userId: number, endpoint: string): Promise<number>;
  deactivatePushSubscriptionByEndpoint(endpoint: string): Promise<number>;
  cancelScheduledNotifications(
    orgId: number,
    query: { types?: string[]; entityType?: string; entityId?: number; staffId?: number; futureOnly?: boolean },
  ): Promise<number>;
  markNotificationRead(orgId: number, userId: number, id: number): Promise<AppNotification | undefined>;
  markAllNotificationsRead(orgId: number, userId: number): Promise<number>;
  getDueWhatsappNotifications(query: {
    limit?: number;
    lookbackMinutes?: number;
    maxAttempts?: number;
    sourceModule?: string;
    types?: string[];
  }): Promise<(AppNotification & {
    userName?: string | null;
    userPhone?: string | null;
    staffName?: string | null;
    staffPhone?: string | null;
    organizationName?: string | null;
  })[]>;
  markNotificationWhatsappSent(id: number, messageId?: string | null): Promise<void>;
  markNotificationWhatsappFailed(id: number, error: string): Promise<void>;
  markNotificationWhatsappSkipped(id: number, reason: string): Promise<void>;
  getDuePushNotifications(query: {
    limit?: number;
    lookbackMinutes?: number;
    maxAttempts?: number;
    sourceModule?: string;
    types?: string[];
  }): Promise<AppNotification[]>;
  markNotificationPushSent(id: number): Promise<void>;
  markNotificationPushFailed(id: number, error: string): Promise<void>;
  markNotificationPushSkipped(id: number, reason: string): Promise<void>;

  // Audit Logs
  createAuditLog(log: InsertAuditLog): Promise<AuditLog>;
  getAuditLogs(query?: {
    organizationId?: number;
    action?: string;
    entityType?: string;
    limit?: number;
  }): Promise<(AuditLog & { organizationName?: string | null; userName?: string | null })[]>;

  // Residents
  getResidents(orgId: number, query?: { search: string; status?: string }): Promise<Resident[]>;
  getResident(orgId: number, id: number): Promise<Resident | undefined>;
  createResident(resident: InsertResident): Promise<Resident>;
  updateResident(orgId: number, id: number, updates: UpdateResidentRequest): Promise<Resident>;
  deleteResident(orgId: number, id: number): Promise<void>;

  // Family Members
  getFamilyMembers(orgId: number, residentId: number): Promise<FamilyMember[]>;
  getFamilyMember(orgId: number, id: number): Promise<FamilyMember | undefined>;
  getFamilyMemberByPortalUsername(username: string): Promise<FamilyMember | undefined>;
  getFamilyMembersByPortalUsername(username: string): Promise<FamilyMember[]>;
  getFamilyMembersByPortalLogin(login: string): Promise<FamilyMember[]>;
  getFamilyMemberByInviteTokenHash(tokenHash: string): Promise<FamilyMember | undefined>;
  createFamilyMember(member: InsertFamilyMember): Promise<FamilyMember>;
  updateFamilyMember(orgId: number, id: number, updates: Partial<InsertFamilyMember>): Promise<FamilyMember>;
  deleteFamilyMember(orgId: number, id: number): Promise<void>;

  // Patient Documents
  getPatientDocuments(orgId: number, residentId: number): Promise<PatientDocument[]>;
  createPatientDocument(document: InsertPatientDocument): Promise<PatientDocument>;
  deletePatientDocument(orgId: number, id: number): Promise<void>;

  // Staff documents
  getStaffDocuments(orgId: number, staffId: number): Promise<StaffDocument[]>;
  createStaffDocument(document: InsertStaffDocument): Promise<StaffDocument>;
  deleteStaffDocument(orgId: number, id: number): Promise<void>;

  // Approved processes
  listApprovedProcesses(orgId: number): Promise<ApprovedProcess[]>;
  getApprovedProcess(orgId: number, id: number): Promise<ApprovedProcess | undefined>;
  createApprovedProcess(process: InsertApprovedProcess): Promise<ApprovedProcess>;
  updateApprovedProcess(orgId: number, id: number, updates: UpdateApprovedProcessRequest): Promise<ApprovedProcess | undefined>;
  deleteApprovedProcess(orgId: number, id: number): Promise<void>;

  // Agenda reminders
  listAgendaReminders(orgId: number): Promise<AgendaReminder[]>;
  createAgendaReminder(reminder: InsertAgendaReminder): Promise<AgendaReminder>;
  updateAgendaReminder(orgId: number, id: number, updates: UpdateAgendaReminderRequest): Promise<AgendaReminder | undefined>;
  deleteAgendaReminder(orgId: number, id: number): Promise<void>;

  // Comorbidities
  getComorbidities(orgId: number, residentId: number): Promise<Comorbidity[]>;
  createComorbidity(comorbidity: InsertComorbidity): Promise<Comorbidity>;
  updateComorbidity(orgId: number, id: number, updates: Partial<InsertComorbidity>): Promise<Comorbidity>;
  deleteComorbidity(orgId: number, id: number): Promise<void>;

  // Medical Records / Prontuário
  getMedicalRecords(orgId: number, residentId: number, type?: string): Promise<(MedicalRecord & { staffName?: string | null })[]>;
  getMedicalRecord(orgId: number, id: number): Promise<MedicalRecord | undefined>;
  createMedicalRecord(record: InsertMedicalRecord): Promise<MedicalRecord>;
  updateMedicalRecord(orgId: number, id: number, updates: Partial<InsertMedicalRecord>): Promise<MedicalRecord>;
  deleteMedicalRecord(orgId: number, id: number): Promise<void>;

  // Medications
  getMedications(orgId: number, residentId?: number): Promise<(Medication & { residentName?: string })[]>;
  createMedication(medication: InsertMedication): Promise<Medication>;
  updateMedication(orgId: number, id: number, updates: UpdateMedicationRequest): Promise<Medication>;
  deleteMedication(orgId: number, id: number): Promise<void>;

  // Medication Administrations
  getMedicationAdministrations(orgId: number, residentId?: number, medicationId?: number): Promise<(MedicationAdministration & { medicationName?: string; residentName?: string; administeredByName?: string })[]>;
  createMedicationAdministration(admin: InsertMedicationAdministration): Promise<MedicationAdministration & { stockWarning?: string | null }>;
  upsertMedicationAdministrationForDose(input: {
    organizationId: number;
    medicationId: number;
    residentId: number;
    staffId: number | null;
    scheduledFor: Date;
    administeredAt: Date;
    status: "given" | "skipped" | "refused" | "late";
    notes: string | null;
  }): Promise<MedicationAdministration & { stockWarning?: string | null }>;

  // Pharmacy
  getPharmacyItems(orgId: number, opts?: { activeOnly?: boolean }): Promise<(PharmacyItem & { quantityOnHand: number })[]>;
  getPharmacyItem(orgId: number, id: number): Promise<PharmacyItem | undefined>;
  createPharmacyItem(item: InsertPharmacyItem): Promise<PharmacyItem>;
  updatePharmacyItem(orgId: number, id: number, updates: UpdatePharmacyItemRequest): Promise<PharmacyItem>;
  getPharmacyLots(orgId: number, opts?: { itemId?: number; scope?: string; residentId?: number; includeEmpty?: boolean }): Promise<(PharmacyLot & { itemName?: string; residentName?: string })[]>;
  createPharmacyEntry(input: {
    organizationId: number;
    itemId: number;
    scope: "org" | "resident";
    residentId?: number | null;
    quantity: number;
    lotCode?: string | null;
    expiryDate?: string | null;
    source?: string;
    notes?: string | null;
    lotId?: number | null;
    staffId?: number | null;
  }): Promise<{ lot: PharmacyLot; movement: PharmacyMovement }>;
  adjustPharmacyLot(input: {
    organizationId: number;
    lotId: number;
    quantityDelta: number;
    type: "adjust" | "waste";
    reason?: string | null;
    staffId?: number | null;
  }): Promise<{ lot: PharmacyLot; movement: PharmacyMovement }>;
  getPharmacyMovements(orgId: number, opts?: { itemId?: number; residentId?: number; limit?: number }): Promise<(PharmacyMovement & { itemName?: string; lotCode?: string | null; residentName?: string })[]>;
  getPharmacyAlerts(orgId: number): Promise<{
    belowMinimum: Array<{ itemId: number; name: string; minStock: number; quantityOnHand: number; unit: string }>;
    expiringSoon: Array<{ lotId: number; itemId: number; itemName: string; lotCode: string | null; expiryDate: string; quantityOnHand: number; scope: string; residentName?: string }>;
    expired: Array<{ lotId: number; itemId: number; itemName: string; lotCode: string | null; expiryDate: string; quantityOnHand: number; scope: string; residentName?: string }>;
  }>;

  // Staff
  getStaff(orgId: number): Promise<StaffMember[]>;
  getStaffMember(orgId: number, id: number): Promise<StaffMember | undefined>;
  createStaff(member: InsertStaff): Promise<StaffMember>;
  updateStaff(orgId: number, id: number, updates: UpdateStaffRequest): Promise<StaffMember>;
  deleteStaff(orgId: number, id: number): Promise<void>;

  // Occurrences
  getOccurrences(orgId: number, residentId?: number): Promise<(Occurrence & { residentName?: string })[]>;
  createOccurrence(occurrence: InsertOccurrence): Promise<Occurrence>;
  updateOccurrence(orgId: number, id: number, updates: UpdateOccurrenceRequest): Promise<Occurrence>;
  deleteOccurrence(orgId: number, id: number): Promise<boolean>;

  // Shift Assignments
  getShiftAssignments(orgId: number, query?: { residentId?: number; staffId?: number; start?: Date; end?: Date }): Promise<(ShiftAssignment & { residentName?: string; staffName?: string })[]>;
  createShiftAssignment(assignment: InsertShiftAssignment): Promise<ShiftAssignment>;
  updateShiftAssignment(orgId: number, id: number, updates: UpdateShiftAssignmentRequest): Promise<ShiftAssignment>;
  deleteShiftAssignment(orgId: number, id: number): Promise<void>;

  // Time Clock
  getTimeClockLocations(orgId: number): Promise<TimeClockLocation[]>;
  createTimeClockLocation(location: InsertTimeClockLocation): Promise<TimeClockLocation>;
  updateTimeClockLocation(orgId: number, id: number, updates: UpdateTimeClockLocationRequest): Promise<TimeClockLocation>;
  getTimeClockEntries(
    orgId: number,
    query?: { staffId?: number; start?: Date; end?: Date; status?: string },
  ): Promise<(TimeClockEntry & { staffName?: string | null; locationName?: string | null; locationAddress?: string | null })[]>;
  getTimeClockEntry(orgId: number, id: number): Promise<TimeClockEntry | undefined>;
  createTimeClockEntry(entry: InsertTimeClockEntry): Promise<TimeClockEntry>;
  updateTimeClockEntry(orgId: number, id: number, updates: UpdateTimeClockEntryRequest): Promise<TimeClockEntry | undefined>;
  getTimeClockAdjustmentRequests(
    orgId: number,
    query?: { staffId?: number; status?: string; start?: Date; end?: Date },
  ): Promise<(TimeClockAdjustmentRequest & { staffName?: string | null; requestedByName?: string | null; reviewedByName?: string | null })[]>;
  getTimeClockAdjustmentRequest(orgId: number, id: number): Promise<TimeClockAdjustmentRequest | undefined>;
  createTimeClockAdjustmentRequest(request: InsertTimeClockAdjustmentRequest): Promise<TimeClockAdjustmentRequest>;
  updateTimeClockAdjustmentRequest(orgId: number, id: number, updates: UpdateTimeClockAdjustmentRequest): Promise<TimeClockAdjustmentRequest>;
  createTimeClockAuditLog(log: InsertTimeClockAuditLog): Promise<TimeClockAuditLog>;
  getTimeClockAuditLogs(orgId: number, query?: { staffId?: number; start?: Date; end?: Date }): Promise<(TimeClockAuditLog & { staffName?: string | null; performedByName?: string | null })[]>;
  getTimeClockClosure(orgId: number, referenceMonth: string): Promise<TimeClockClosure | undefined>;
  createTimeClockClosure(closure: InsertTimeClockClosure): Promise<TimeClockClosure>;
  updateTimeClockClosure(orgId: number, id: number, updates: UpdateTimeClockClosureRequest): Promise<TimeClockClosure>;

  // Service plans
  listServicePlans(orgId: number): Promise<ServicePlan[]>;
  ensureDefaultServicePlans(orgId: number): Promise<ServicePlan[]>;
  createServicePlan(plan: InsertServicePlan): Promise<ServicePlan>;
  updateServicePlan(orgId: number, id: number, updates: UpdateServicePlanRequest): Promise<ServicePlan | undefined>;
  deleteServicePlan(orgId: number, id: number): Promise<void>;

  // Contracts
  getContracts(orgId: number, residentId?: number): Promise<(Contract & { residentName?: string })[]>;
  getContract(orgId: number, id: number): Promise<Contract | undefined>;
  createContract(contract: InsertContract): Promise<Contract>;
  updateContract(orgId: number, id: number, updates: UpdateContractRequest): Promise<Contract>;
  deleteContract(orgId: number, id: number): Promise<void>;

  // Monthly Fees
  getMonthlyFees(
    orgId: number,
    query?: { contractId?: number; residentId?: number; status?: string; referenceMonth: string },
  ): Promise<(MonthlyFee & { residentName?: string })[]>;
  createMonthlyFee(fee: InsertMonthlyFee): Promise<MonthlyFee>;
  updateMonthlyFee(orgId: number, id: number, updates: UpdateMonthlyFeeRequest): Promise<MonthlyFee>;
  deleteMonthlyFee(orgId: number, id: number): Promise<void>;

  // Accounts Payable
  getAccountsPayable(
    orgId: number,
    query?: { staffId?: number; status?: string; referenceMonth: string },
  ): Promise<(AccountPayable & { staffName?: string })[]>;
  getAccountPayable(orgId: number, id: number): Promise<(AccountPayable & { staffName?: string }) | undefined>;
  createAccountPayable(item: InsertAccountPayable): Promise<AccountPayable>;
  updateAccountPayable(orgId: number, id: number, updates: UpdateAccountPayableRequest): Promise<AccountPayable>;
  deleteAccountPayable(orgId: number, id: number): Promise<void>;

  // CRM Opportunities
  getCrmOpportunities(
    orgId: number,
    query?: CrmOpportunityQuery,
  ): Promise<(CrmOpportunity & { ownerName?: string | null; ownerStaffName?: string | null })[]>;
  getCrmOpportunitiesPaginated(
    orgId: number,
    query?: CrmOpportunityQuery & { page?: number; pageSize?: number },
  ): Promise<PaginatedCrmOpportunities>;
  getCrmOpportunity(orgId: number, id: number): Promise<(CrmOpportunity & { ownerName?: string | null; ownerStaffName?: string | null }) | undefined>;
  createCrmOpportunity(item: InsertCrmOpportunity): Promise<CrmOpportunity>;
  updateCrmOpportunity(orgId: number, id: number, updates: UpdateCrmOpportunityRequest): Promise<CrmOpportunity>;
  deleteCrmOpportunity(orgId: number, id: number): Promise<void>;
  reassignCrmOpportunityStages(orgId: number, fromStages: string[], toStage: string): Promise<number>;

  // Commercial hub (SaaS Contas)
  getCommercialContacts(orgId: number): Promise<CommercialContact[]>;
  createCommercialContact(item: InsertCommercialContact): Promise<CommercialContact>;
  updateCommercialContact(orgId: number, id: number, updates: Partial<InsertCommercialContact>): Promise<CommercialContact>;
  deleteCommercialContact(orgId: number, id: number): Promise<void>;
  getCommercialActivities(orgId: number, limit?: number): Promise<(CommercialActivity & { actorName?: string | null })[]>;
  createCommercialActivity(item: InsertCommercialActivity): Promise<CommercialActivity>;
  getCommercialTasks(orgId: number, query?: { status?: string }): Promise<CommercialTask[]>;
  getOpenCommercialTasksByDedupeKey(dedupeKey: string): Promise<CommercialTask | undefined>;
  createCommercialTask(item: InsertCommercialTask): Promise<CommercialTask>;
  updateCommercialTask(orgId: number, id: number, updates: Partial<InsertCommercialTask> & { completedAt?: Date | null }): Promise<CommercialTask>;
  getManualBillingCycles(orgId: number): Promise<ManualBillingCycle[]>;
  upsertManualBillingCycle(item: InsertManualBillingCycle): Promise<ManualBillingCycle>;
  updateManualBillingCycle(orgId: number, id: number, updates: Partial<InsertManualBillingCycle>): Promise<ManualBillingCycle>;
  getSuperAdminUsers(): Promise<User[]>;

  // Stats
  getDashboardStats(orgId: number): Promise<DashboardStats>;
}

export class DatabaseStorage implements IStorage {
  // --- Organizations ---
  async getOrganizations(includeInactive = false): Promise<Organization[]> {
    const allOrganizations = await db.select().from(organizations).orderBy(organizations.name);
    if (includeInactive) return allOrganizations;
    return allOrganizations.filter((org) => normalizeOrganizationStatus(org) !== "inactive");
  }
  async getOrganization(id: number): Promise<Organization | undefined> {
    const [org] = await db.select().from(organizations).where(eq(organizations.id, id));
    return org;
  }

  async getOrganizationsOnboardingSummariesBatch(): Promise<Array<{
    organizationId: number;
    completed: number;
    total: number;
    percent: number;
    checks: Record<string, boolean>;
  }>> {
    const orgs = await this.getOrganizations(true);
    if (orgs.length === 0) return [];

    const [
      staffRows,
      residentRows,
      shiftRows,
      locationRows,
      medicationRows,
      contractRows,
      familyRows,
    ] = await Promise.all([
      db.select({
        organizationId: staff.organizationId,
        count: sql<number>`count(*)::int`,
      }).from(staff)
        .where(sql`${staff.active} IS DISTINCT FROM false`)
        .groupBy(staff.organizationId),
      db.select({
        organizationId: residents.organizationId,
        count: sql<number>`count(*)::int`,
      }).from(residents)
        .where(eq(residents.status, "active"))
        .groupBy(residents.organizationId),
      db.select({
        organizationId: shiftAssignments.organizationId,
        count: sql<number>`count(*)::int`,
      }).from(shiftAssignments)
        .groupBy(shiftAssignments.organizationId),
      db.select({
        organizationId: timeClockLocations.organizationId,
        count: sql<number>`count(*)::int`,
      }).from(timeClockLocations)
        .groupBy(timeClockLocations.organizationId),
      db.select({
        organizationId: medications.organizationId,
        count: sql<number>`count(*)::int`,
      }).from(medications)
        .where(eq(medications.status, "active"))
        .groupBy(medications.organizationId),
      db.select({
        organizationId: contracts.organizationId,
        count: sql<number>`count(*)::int`,
      }).from(contracts)
        .where(eq(contracts.status, "active"))
        .groupBy(contracts.organizationId),
      db.select({
        organizationId: familyMembers.organizationId,
        count: sql<number>`count(*)::int`,
      }).from(familyMembers)
        .where(sql`${familyMembers.portalAccess} = true OR ${familyMembers.portalInvitedAt} IS NOT NULL`)
        .groupBy(familyMembers.organizationId),
    ]);

    const toMap = (rows: { organizationId: number; count: number }[]) =>
      new Map(rows.map((row) => [row.organizationId, Number(row.count) || 0]));

    const staffMap = toMap(staffRows);
    const residentsMap = toMap(residentRows);
    const shiftsMap = toMap(shiftRows);
    const locationsMap = toMap(locationRows);
    const medsMap = toMap(medicationRows);
    const contractsMap = toMap(contractRows);
    const familyMap = toMap(familyRows);

    return orgs.map((org) => {
      const checks = {
        billing: org.status === "active",
        staff: (staffMap.get(org.id) ?? 0) > 0,
        residents: (residentsMap.get(org.id) ?? 0) > 0,
        shifts: (shiftsMap.get(org.id) ?? 0) > 0,
        timeClock: (locationsMap.get(org.id) ?? 0) > 0,
        clinical: (medsMap.get(org.id) ?? 0) > 0,
        finance: (contractsMap.get(org.id) ?? 0) > 0,
        familyPortal: (familyMap.get(org.id) ?? 0) > 0,
      };
      const total = Object.keys(checks).length;
      const completed = Object.values(checks).filter(Boolean).length;
      return {
        organizationId: org.id,
        completed,
        total,
        percent: Math.round((completed / total) * 100),
        checks,
      };
    });
  }

  async getOrganizationByCnpj(cnpj: string): Promise<Organization | undefined> {
    const trimmed = cnpj.trim();
    if (!trimmed) return undefined;

    const [directMatch] = await db.select().from(organizations).where(eq(organizations.cnpj, trimmed));
    if (directMatch) return directMatch;

    const normalized = trimmed.replace(/\D/g, "");
    if (!normalized) return undefined;

    const [normalizedMatch] = await db
      .select()
      .from(organizations)
      .where(sql`regexp_replace(coalesce(${organizations.cnpj}, ''), '\D', '', 'g') = ${normalized}`);

    return normalizedMatch;
  }
  async getOrganizationByStripeCustomerId(customerId: string): Promise<Organization | undefined> {
    const normalized = customerId.trim();
    if (!normalized) return undefined;
    const [org] = await db.select().from(organizations).where(eq(organizations.stripeCustomerId, normalized));
    return org;
  }
  async getOrganizationByStripeSubscriptionId(subscriptionId: string): Promise<Organization | undefined> {
    const normalized = subscriptionId.trim();
    if (!normalized) return undefined;
    const [org] = await db.select().from(organizations).where(eq(organizations.stripeSubscriptionId, normalized));
    return org;
  }
  async createOrganization(org: InsertOrganization): Promise<Organization> {
    const [newOrg] = await db.insert(organizations).values(org).returning();
    return newOrg;
  }
  async updateOrganization(id: number, updates: Partial<InsertOrganization>): Promise<Organization> {
    const safeUpdates = omitImmutableResourceFields(updates as Record<string, unknown>) as Partial<InsertOrganization>;
    const [updated] = await db.update(organizations).set(safeUpdates).where(eq(organizations.id, id)).returning();
    return updated;
  }
  async deleteOrganization(id: number): Promise<void> {
    await db.delete(organizations).where(eq(organizations.id, id));
  }

  async getOrganizationsByReferralPartner(partnerId: number): Promise<Organization[]> {
    return await db
      .select()
      .from(organizations)
      .where(eq(organizations.referralPartnerId, partnerId))
      .orderBy(desc(organizations.createdAt));
  }

  // --- Referral partners ---
  async listReferralPartners(): Promise<Array<ReferralPartner & { signupCount: number }>> {
    const partners = await db
      .select()
      .from(referralPartners)
      .orderBy(asc(referralPartners.name));
    if (partners.length === 0) return [];

    const counts = await db
      .select({
        partnerId: organizations.referralPartnerId,
        signupCount: sql<number>`count(*)::int`,
      })
      .from(organizations)
      .where(sql`${organizations.referralPartnerId} is not null`)
      .groupBy(organizations.referralPartnerId);

    const countByPartner = new Map<number, number>();
    for (const row of counts) {
      if (row.partnerId != null) countByPartner.set(row.partnerId, Number(row.signupCount) || 0);
    }

    return partners.map((partner) => ({
      ...partner,
      signupCount: countByPartner.get(partner.id) ?? 0,
    }));
  }

  async getReferralPartner(id: number): Promise<ReferralPartner | undefined> {
    const [partner] = await db.select().from(referralPartners).where(eq(referralPartners.id, id));
    return partner;
  }

  async getReferralPartnerByCode(code: string): Promise<ReferralPartner | undefined> {
    const normalized = code.trim().toLowerCase();
    if (!normalized) return undefined;
    const [partner] = await db.select().from(referralPartners).where(eq(referralPartners.code, normalized));
    return partner;
  }

  async createReferralPartner(partner: InsertReferralPartner): Promise<ReferralPartner> {
    const [created] = await db.insert(referralPartners).values(partner).returning();
    return created;
  }

  async updateReferralPartner(id: number, updates: Partial<InsertReferralPartner>): Promise<ReferralPartner> {
    const safeUpdates = omitImmutableResourceFields(updates as Record<string, unknown>) as Partial<InsertReferralPartner>;
    delete (safeUpdates as { code?: unknown }).code;
    const [updated] = await db
      .update(referralPartners)
      .set(safeUpdates)
      .where(eq(referralPartners.id, id))
      .returning();
    return updated;
  }

  // --- Promo campaigns ---
  async getPromoCampaign(key: string): Promise<PromoCampaign | undefined> {
    const normalized = key.trim();
    if (!normalized) return undefined;
    const [campaign] = await db.select().from(promoCampaigns).where(eq(promoCampaigns.key, normalized));
    return campaign;
  }

  async ensurePromoCampaign(key: string): Promise<PromoCampaign> {
    const existing = await this.getPromoCampaign(key);
    if (existing) return existing;
    const [created] = await db.insert(promoCampaigns).values({
      key,
      active: false,
      limit: 50,
      consumed: 0,
      reserved: 0,
    }).returning();
    return created;
  }

  async updatePromoCampaign(key: string, updates: Partial<InsertPromoCampaign>): Promise<PromoCampaign> {
    const safeUpdates = omitImmutableResourceFields(updates as Record<string, unknown>) as Partial<InsertPromoCampaign>;
    delete (safeUpdates as { key?: unknown }).key;
    const [updated] = await db
      .update(promoCampaigns)
      .set(safeUpdates)
      .where(eq(promoCampaigns.key, key))
      .returning();
    if (!updated) {
      throw new Error("Campanha promocional não encontrada.");
    }
    return updated;
  }

  async tryReservePromoSlot(key: string, organizationId: number): Promise<{ ok: boolean; campaign: PromoCampaign }> {
    const campaign = await this.ensurePromoCampaign(key);
    const organization = await this.getOrganization(organizationId);
    if (!organization) {
      return { ok: false, campaign };
    }
    if (organization.promoConsumedAt) {
      return { ok: false, campaign };
    }
    if (organization.promoCampaignKey === key && organization.promoReservedAt) {
      const reservedAt = new Date(organization.promoReservedAt).getTime();
      // Alinhado a PROMO_RESERVATION_TTL_HOURS (24h) em server/promo.ts
      const maxAgeMs = 24 * 60 * 60 * 1000;
      if (Number.isFinite(reservedAt) && Date.now() - reservedAt < maxAgeMs) {
        return { ok: true, campaign };
      }
      await this.releasePromoReservation(key, organizationId);
    }

    const reserved = await pool.query(
      `UPDATE promo_campaigns
       SET reserved = reserved + 1
       WHERE key = $1
         AND active = true
         AND (consumed + reserved) < "limit"
       RETURNING *`,
      [key],
    );
    if ((reserved.rowCount ?? 0) < 1) {
      return { ok: false, campaign: await this.ensurePromoCampaign(key) };
    }

    await db.update(organizations).set({
      promoCampaignKey: key,
      promoReservedAt: new Date(),
    }).where(eq(organizations.id, organizationId));

    return { ok: true, campaign: await this.ensurePromoCampaign(key) };
  }

  async consumePromoSlot(key: string, organizationId: number): Promise<{ ok: boolean; campaign: PromoCampaign }> {
    const organization = await this.getOrganization(organizationId);
    const campaign = await this.ensurePromoCampaign(key);
    if (!organization) return { ok: false, campaign };
    if (organization.promoConsumedAt) {
      return { ok: true, campaign };
    }

    const hadReservation = Boolean(organization.promoReservedAt && organization.promoCampaignKey === key);

    if (hadReservation) {
      await pool.query(
        `UPDATE promo_campaigns
         SET reserved = GREATEST(reserved - 1, 0),
             consumed = consumed + 1
         WHERE key = $1`,
        [key],
      );
    } else {
      const consumed = await pool.query(
        `UPDATE promo_campaigns
         SET consumed = consumed + 1
         WHERE key = $1
           AND active = true
           AND consumed < "limit"
         RETURNING *`,
        [key],
      );
      if ((consumed.rowCount ?? 0) < 1) {
        return { ok: false, campaign: await this.ensurePromoCampaign(key) };
      }
    }

    await db.update(organizations).set({
      promoCampaignKey: key,
      promoConsumedAt: new Date(),
      promoReservedAt: null,
    }).where(eq(organizations.id, organizationId));

    return { ok: true, campaign: await this.ensurePromoCampaign(key) };
  }

  async releasePromoReservation(key: string, organizationId: number): Promise<PromoCampaign | undefined> {
    const organization = await this.getOrganization(organizationId);
    if (!organization) return this.getPromoCampaign(key);
    if (organization.promoConsumedAt) return this.getPromoCampaign(key);
    if (!(organization.promoCampaignKey === key && organization.promoReservedAt)) {
      return this.getPromoCampaign(key);
    }

    await pool.query(
      `UPDATE promo_campaigns
       SET reserved = GREATEST(reserved - 1, 0)
       WHERE key = $1`,
      [key],
    );
    await db.update(organizations).set({
      promoReservedAt: null,
    }).where(eq(organizations.id, organizationId));

    return this.getPromoCampaign(key);
  }

  async releaseExpiredPromoReservations(
    key: string,
    maxAgeHours = 24,
  ): Promise<{ released: number; campaign?: PromoCampaign }> {
    const cutoff = new Date(Date.now() - Math.max(1, maxAgeHours) * 60 * 60 * 1000);
    const expired = await db.select({
      id: organizations.id,
    }).from(organizations).where(and(
      eq(organizations.promoCampaignKey, key),
      isNull(organizations.promoConsumedAt),
      isNotNull(organizations.promoReservedAt),
      lt(organizations.promoReservedAt, cutoff),
    ));

    let released = 0;
    for (const row of expired) {
      await this.releasePromoReservation(key, row.id);
      released += 1;
    }
    return {
      released,
      campaign: await this.getPromoCampaign(key),
    };
  }

  // --- Users ---
  async getSuperAdminByUsername(username: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(and(eq(users.username, username), eq(users.isSuperAdmin, true)));
    return user;
  }
  async getUserById(id: number): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }
  async getUserByPasswordResetTokenHash(tokenHash: string): Promise<User | undefined> {
    const normalized = tokenHash.trim();
    if (!normalized) return undefined;
    const [user] = await db.select().from(users).where(eq(users.passwordResetTokenHash, normalized));
    return user;
  }
  async findOrganizationUserForPasswordReset(input: {
    organizationCnpj: string;
    username: string;
    email: string;
  }): Promise<{ user: User; organization: Organization } | undefined> {
    const organization = await this.getOrganizationByCnpj(input.organizationCnpj);
    if (!organization) return undefined;

    const username = input.username.trim().toLowerCase();
    const email = input.email.trim().toLowerCase();
    const [user] = await db.select().from(users).where(and(
      eq(users.organizationId, organization.id),
      eq(users.isSuperAdmin, false),
      sql`lower(${users.username}) = ${username}`,
      sql`lower(coalesce(${users.email}, '')) = ${email}`,
    ));
    if (!user || user.active === false) return undefined;
    return { user, organization };
  }
  async getUserByUsernameAndOrganization(username: string, organizationId: number): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(and(
      eq(users.username, username),
      eq(users.organizationId, organizationId),
      eq(users.isSuperAdmin, false),
    ));
    return user;
  }
  async getUsersByOrganization(orgId: number): Promise<User[]> {
    try {
      return await db
        .select({
          id: users.id,
          organizationId: users.organizationId,
          username: users.username,
          password: users.password,
          role: users.role,
          name: users.name,
          email: users.email,
          phone: users.phone,
          active: users.active,
          isSuperAdmin: users.isSuperAdmin,
          lastLoginAt: users.lastLoginAt,
          passwordResetTokenHash: users.passwordResetTokenHash,
          passwordResetExpiresAt: users.passwordResetExpiresAt,
        })
        .from(users)
        .where(eq(users.organizationId, orgId))
        .orderBy(asc(users.name));
    } catch (error) {
      console.error("[storage] getUsersByOrganization failed, fallback sem lastLoginAt", error);
      return await db
        .select({
          id: users.id,
          organizationId: users.organizationId,
          username: users.username,
          password: users.password,
          role: users.role,
          name: users.name,
          email: users.email,
          phone: users.phone,
          active: users.active,
          isSuperAdmin: users.isSuperAdmin,
        })
        .from(users)
        .where(eq(users.organizationId, orgId))
        .orderBy(asc(users.name)) as User[];
    }
  }
  async createUser(user: InsertUser): Promise<User> {
    const normalizedPassword = user.password.trim();
    if (!normalizedPassword) throw new Error("Senha do usuário não pode ser vazia");

    const payload: InsertUser = {
      ...user,
      password: isPasswordHash(normalizedPassword) ? normalizedPassword : hashPassword(normalizedPassword),
    };

    const [newUser] = await db.insert(users).values(payload).returning();
    return newUser;
  }
  async updateUser(id: number, updates: Partial<InsertUser>): Promise<User> {
    const payload: Partial<InsertUser> = { ...updates };
    if (typeof payload.password === "string") {
      const normalizedPassword = payload.password.trim();
      if (!normalizedPassword) {
        delete payload.password;
      } else if (!isPasswordHash(normalizedPassword)) {
        payload.password = hashPassword(normalizedPassword);
      } else {
        payload.password = normalizedPassword;
      }
    }

    const [updated] = await db.update(users).set(payload).where(eq(users.id, id)).returning();
    return updated;
  }
  async deleteUser(id: number): Promise<void> {
    await db.delete(users).where(eq(users.id, id));
  }

  // --- Notifications ---
  async getNotifications(
    orgId: number,
    userId: number,
    query?: { unreadOnly?: boolean; limit?: number },
  ): Promise<AppNotification[]> {
    const now = new Date();
    const filters: any[] = [
      eq(notifications.organizationId, orgId),
      eq(notifications.userId, userId),
      isNull(notifications.cancelledAt),
      or(isNull(notifications.scheduledFor), lte(notifications.scheduledFor, now)),
    ];
    if (query?.unreadOnly) filters.push(isNull(notifications.readAt));
    const limit = Math.min(Math.max(query?.limit ?? 30, 1), 100);
    return await db
      .select()
      .from(notifications)
      .where(and(...filters))
      .orderBy(desc(notifications.createdAt))
      .limit(limit);
  }

  async countUnreadNotifications(orgId: number, userId: number): Promise<number> {
    const now = new Date();
    const [row] = await db
      .select({ count: sql<number>`count(*)` })
      .from(notifications)
      .where(and(
        eq(notifications.organizationId, orgId),
        eq(notifications.userId, userId),
        isNull(notifications.readAt),
        isNull(notifications.cancelledAt),
        or(isNull(notifications.scheduledFor), lte(notifications.scheduledFor, now)),
      ));
    return Number(row?.count ?? 0);
  }

  async createNotification(notification: InsertNotification): Promise<AppNotification> {
    const [created] = await db.insert(notifications).values(notification).returning();
    return created;
  }

  async createNotifications(items: InsertNotification[]): Promise<AppNotification[]> {
    if (items.length === 0) return [];
    return await db.insert(notifications).values(items).onConflictDoNothing().returning();
  }

  async upsertPushSubscription(subscription: InsertPushSubscription): Promise<PushSubscriptionRecord> {
    const now = new Date();
    const payload: InsertPushSubscription = {
      ...subscription,
      active: true,
      lastSeenAt: now,
      updatedAt: now,
    };

    const [existing] = await db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, subscription.endpoint));

    if (existing) {
      // Não permite sequestrar endpoint de outro usuário/tenant.
      if (
        existing.userId !== subscription.userId
        || existing.organizationId !== subscription.organizationId
      ) {
        throw new Error("Endpoint Push já registrado para outro usuário.");
      }
      const [updated] = await db
        .update(pushSubscriptions)
        .set(payload)
        .where(and(
          eq(pushSubscriptions.id, existing.id),
          eq(pushSubscriptions.userId, subscription.userId),
          eq(pushSubscriptions.organizationId, subscription.organizationId),
        ))
        .returning();
      return updated;
    }

    const [created] = await db.insert(pushSubscriptions).values(payload).returning();
    return created;
  }

  async getActivePushSubscriptions(orgId: number, userId: number): Promise<PushSubscriptionRecord[]> {
    return await db
      .select()
      .from(pushSubscriptions)
      .where(and(
        eq(pushSubscriptions.organizationId, orgId),
        eq(pushSubscriptions.userId, userId),
        eq(pushSubscriptions.active, true),
      ))
      .orderBy(desc(pushSubscriptions.lastSeenAt));
  }

  async deactivatePushSubscription(orgId: number, userId: number, endpoint: string): Promise<number> {
    const updated = await db
      .update(pushSubscriptions)
      .set({ active: false, updatedAt: new Date() })
      .where(and(
        eq(pushSubscriptions.organizationId, orgId),
        eq(pushSubscriptions.userId, userId),
        eq(pushSubscriptions.endpoint, endpoint),
      ))
      .returning({ id: pushSubscriptions.id });
    return updated.length;
  }

  async deactivatePushSubscriptionByEndpoint(endpoint: string): Promise<number> {
    const updated = await db
      .update(pushSubscriptions)
      .set({ active: false, updatedAt: new Date() })
      .where(eq(pushSubscriptions.endpoint, endpoint))
      .returning({ id: pushSubscriptions.id });
    return updated.length;
  }

  async cancelScheduledNotifications(
    orgId: number,
    query: { types?: string[]; entityType?: string; entityId?: number; staffId?: number; futureOnly?: boolean },
  ): Promise<number> {
    const filters: any[] = [
      eq(notifications.organizationId, orgId),
      isNull(notifications.cancelledAt),
    ];
    if (query.types && query.types.length > 0) filters.push(inArray(notifications.type, query.types));
    if (query.entityType) filters.push(eq(notifications.entityType, query.entityType));
    if (query.entityId) filters.push(eq(notifications.entityId, query.entityId));
    if (query.staffId) filters.push(eq(notifications.staffId, query.staffId));
    if (query.futureOnly !== false) filters.push(gte(notifications.scheduledFor, new Date()));
    const updated = await db
      .update(notifications)
      .set({ cancelledAt: new Date() })
      .where(and(...filters))
      .returning({ id: notifications.id });
    return updated.length;
  }

  async markNotificationRead(orgId: number, userId: number, id: number): Promise<AppNotification | undefined> {
    const [updated] = await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(
        eq(notifications.id, id),
        eq(notifications.organizationId, orgId),
        eq(notifications.userId, userId),
        isNull(notifications.cancelledAt),
      ))
      .returning();
    return updated;
  }

  async markAllNotificationsRead(orgId: number, userId: number): Promise<number> {
    const updated = await db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(
        eq(notifications.organizationId, orgId),
        eq(notifications.userId, userId),
        isNull(notifications.readAt),
        isNull(notifications.cancelledAt),
      ))
      .returning({ id: notifications.id });
    return updated.length;
  }

  async getDueWhatsappNotifications(query: {
    limit?: number;
    lookbackMinutes?: number;
    maxAttempts?: number;
    sourceModule?: string;
    types?: string[];
  }): Promise<(AppNotification & {
    userName?: string | null;
    userPhone?: string | null;
    staffName?: string | null;
    staffPhone?: string | null;
    organizationName?: string | null;
  })[]> {
    const now = new Date();
    const lookbackMinutes = Math.min(Math.max(query.lookbackMinutes ?? 1440, 1), 60 * 24 * 30);
    const lookbackStart = new Date(now.getTime() - lookbackMinutes * 60 * 1000);
    const maxAttempts = Math.min(Math.max(query.maxAttempts ?? 3, 1), 10);
    const limit = Math.min(Math.max(query.limit ?? 25, 1), 100);
    const filters: any[] = [
      isNull(notifications.cancelledAt),
      or(isNull(notifications.scheduledFor), lte(notifications.scheduledFor, now)),
      or(isNull(notifications.scheduledFor), gte(notifications.scheduledFor, lookbackStart)),
      or(isNull(notifications.whatsappStatus), inArray(notifications.whatsappStatus, ["pending", "failed"])),
      sql`coalesce(${notifications.whatsappAttempts}, 0) < ${maxAttempts}`,
    ];
    if (query.sourceModule) filters.push(eq(notifications.sourceModule, query.sourceModule));
    if (query.types && query.types.length > 0) filters.push(inArray(notifications.type, query.types));

    return await db
      .select({
        ...getTableColumns(notifications),
        userName: users.name,
        userPhone: users.phone,
        staffName: staff.name,
        staffPhone: staff.phone,
        organizationName: organizations.name,
      })
      .from(notifications)
      .leftJoin(users, eq(notifications.userId, users.id))
      .leftJoin(staff, eq(notifications.staffId, staff.id))
      .leftJoin(organizations, eq(notifications.organizationId, organizations.id))
      .where(and(...filters))
      .orderBy(asc(notifications.scheduledFor), asc(notifications.id))
      .limit(limit) as any;
  }

  async markNotificationWhatsappSent(id: number, messageId?: string | null): Promise<void> {
    await db
      .update(notifications)
      .set({
        whatsappStatus: "sent",
        whatsappSentAt: new Date(),
        whatsappMessageId: messageId ?? null,
        whatsappError: null,
      })
      .where(eq(notifications.id, id));
  }

  async markNotificationWhatsappFailed(id: number, error: string): Promise<void> {
    await db
      .update(notifications)
      .set({
        whatsappStatus: "failed",
        whatsappAttempts: sql`${notifications.whatsappAttempts} + 1` as any,
        whatsappError: error.slice(0, 1000),
      })
      .where(eq(notifications.id, id));
  }

  async markNotificationWhatsappSkipped(id: number, reason: string): Promise<void> {
    await db
      .update(notifications)
      .set({
        whatsappStatus: "skipped",
        whatsappError: reason.slice(0, 1000),
      })
      .where(eq(notifications.id, id));
  }

  async getDuePushNotifications(query: {
    limit?: number;
    lookbackMinutes?: number;
    maxAttempts?: number;
    sourceModule?: string;
    types?: string[];
  }): Promise<AppNotification[]> {
    const now = new Date();
    const lookbackMinutes = Math.min(Math.max(query.lookbackMinutes ?? 1440, 1), 60 * 24 * 30);
    const lookbackStart = new Date(now.getTime() - lookbackMinutes * 60 * 1000);
    const maxAttempts = Math.min(Math.max(query.maxAttempts ?? 3, 1), 10);
    const limit = Math.min(Math.max(query.limit ?? 50, 1), 200);
    const filters: any[] = [
      isNull(notifications.cancelledAt),
      or(isNull(notifications.scheduledFor), lte(notifications.scheduledFor, now)),
      or(isNull(notifications.scheduledFor), gte(notifications.scheduledFor, lookbackStart)),
      or(isNull(notifications.pushStatus), inArray(notifications.pushStatus, ["pending", "failed"])),
      sql`coalesce(${notifications.pushAttempts}, 0) < ${maxAttempts}`,
      sql`${notifications.userId} IS NOT NULL`,
    ];
    if (query.sourceModule) filters.push(eq(notifications.sourceModule, query.sourceModule));
    if (query.types && query.types.length > 0) filters.push(inArray(notifications.type, query.types));

    return await db
      .select()
      .from(notifications)
      .where(and(...filters))
      .orderBy(asc(notifications.scheduledFor), asc(notifications.id))
      .limit(limit);
  }

  async markNotificationPushSent(id: number): Promise<void> {
    await db
      .update(notifications)
      .set({
        pushStatus: "sent",
        pushSentAt: new Date(),
        pushError: null,
      })
      .where(eq(notifications.id, id));
  }

  async markNotificationPushFailed(id: number, error: string): Promise<void> {
    await db
      .update(notifications)
      .set({
        pushStatus: "failed",
        pushAttempts: sql`${notifications.pushAttempts} + 1` as any,
        pushError: error.slice(0, 1000),
      })
      .where(eq(notifications.id, id));
  }

  async markNotificationPushSkipped(id: number, reason: string): Promise<void> {
    await db
      .update(notifications)
      .set({
        pushStatus: "skipped",
        pushError: reason.slice(0, 1000),
      })
      .where(eq(notifications.id, id));
  }

  // --- Audit Logs ---
  async createAuditLog(log: InsertAuditLog): Promise<AuditLog> {
    const [created] = await db.insert(auditLogs).values(log).returning();
    return created;
  }

  async getAuditLogs(query?: {
    organizationId?: number;
    action?: string;
    entityType?: string;
    limit?: number;
  }): Promise<(AuditLog & { organizationName?: string | null; userName?: string | null })[]> {
    const filters: any[] = [];
    if (query?.organizationId) filters.push(eq(auditLogs.organizationId, query.organizationId));
    if (query?.action) filters.push(eq(auditLogs.action, query.action));
    if (query?.entityType) filters.push(eq(auditLogs.entityType, query.entityType));

    const rows = await db
      .select({
        ...getTableColumns(auditLogs),
        organizationName: organizations.name,
        userName: users.name,
      })
      .from(auditLogs)
      .leftJoin(organizations, eq(auditLogs.organizationId, organizations.id))
      .leftJoin(users, eq(auditLogs.userId, users.id))
      .where(filters.length > 0 ? and(...filters) : undefined)
      .orderBy(desc(auditLogs.createdAt))
      .limit(Math.min(Math.max(query?.limit ?? 100, 1), 500));

    return rows;
  }

  // --- Residents ---
  async getResidents(orgId: number, query?: { search: string; status?: string }): Promise<Resident[]> {
    const filters: any[] = [eq(residents.organizationId, orgId)];
    if (query?.search) filters.push(ilike(residents.name, `%${query.search}%`));
    if (query?.status) filters.push(eq(residents.status, query.status));
    return await db.select().from(residents).where(and(...filters)).orderBy(residents.name);
  }
  async getResident(orgId: number, id: number): Promise<Resident | undefined> {
    const [resident] = await db.select().from(residents).where(and(eq(residents.id, id), eq(residents.organizationId, orgId)));
    return resident;
  }
  async createResident(resident: InsertResident): Promise<Resident> {
    const [newResident] = await db.insert(residents).values(resident).returning();
    return newResident;
  }
  async updateResident(orgId: number, id: number, updates: UpdateResidentRequest): Promise<Resident> {
    const safeUpdates = omitImmutableResourceFields(updates as Record<string, unknown>) as UpdateResidentRequest;
    const [updated] = await db.update(residents).set(safeUpdates).where(and(eq(residents.id, id), eq(residents.organizationId, orgId))).returning();
    return updated;
  }
  async deleteResident(orgId: number, id: number): Promise<void> {
    await db.delete(residents).where(and(eq(residents.id, id), eq(residents.organizationId, orgId)));
  }

  // --- Family Members ---
  async getFamilyMembers(orgId: number, residentId: number): Promise<FamilyMember[]> {
    return await db.select().from(familyMembers)
      .where(and(eq(familyMembers.organizationId, orgId), eq(familyMembers.residentId, residentId)))
      .orderBy(desc(familyMembers.isPrimary), familyMembers.name);
  }
  async getFamilyMember(orgId: number, id: number): Promise<FamilyMember | undefined> {
    const [member] = await db
      .select()
      .from(familyMembers)
      .where(and(eq(familyMembers.organizationId, orgId), eq(familyMembers.id, id)));
    return member;
  }
  async getFamilyMembersByPortalUsername(username: string): Promise<FamilyMember[]> {
    const normalized = normalizePortalUsername(username);
    if (!normalized) return [];

    return await db
      .select()
      .from(familyMembers)
      .where(and(
        sql`lower(coalesce(${familyMembers.portalUsername}, '')) = ${normalized}`,
        eq(familyMembers.portalAccess, true),
      ));
  }
  async getFamilyMembersByPortalLogin(login: string): Promise<FamilyMember[]> {
    const normalizedUsername = normalizePortalUsername(login);
    const normalizedDigits = login.replace(/\D/g, "");
    if (!normalizedUsername && !normalizedDigits) return [];

    const loginConditions = [
      sql`lower(coalesce(${familyMembers.portalUsername}, '')) = ${normalizedUsername}`,
    ];
    if (normalizedDigits.length >= 8) {
      loginConditions.push(
        sql`regexp_replace(coalesce(${familyMembers.phone}, ''), '\D', '', 'g') = ${normalizedDigits}`,
        sql`regexp_replace(coalesce(${familyMembers.phone2}, ''), '\D', '', 'g') = ${normalizedDigits}`,
      );
      if (normalizedDigits.length === 11) {
        loginConditions.push(
          sql`regexp_replace(coalesce(${familyMembers.cpf}, ''), '\D', '', 'g') = ${normalizedDigits}`,
        );
      }
    }

    return await db
      .select()
      .from(familyMembers)
      .where(and(
        eq(familyMembers.portalAccess, true),
        or(...loginConditions),
      ));
  }
  async getFamilyMemberByPortalUsername(username: string): Promise<FamilyMember | undefined> {
    const [member] = await this.getFamilyMembersByPortalUsername(username);
    return member;
  }
  async getFamilyMemberByInviteTokenHash(tokenHash: string): Promise<FamilyMember | undefined> {
    const normalized = tokenHash.trim();
    if (!normalized) return undefined;
    const [member] = await db
      .select()
      .from(familyMembers)
      .where(eq(familyMembers.portalInviteTokenHash, normalized));
    return member;
  }
  async createFamilyMember(member: InsertFamilyMember): Promise<FamilyMember> {
    const payload: InsertFamilyMember = { ...member };
    if (typeof payload.portalUsername === "string") {
      const normalizedUsername = normalizePortalUsername(payload.portalUsername);
      payload.portalUsername = normalizedUsername || null;
    }
    if (typeof payload.portalPassword === "string") {
      const normalizedPassword = payload.portalPassword.trim();
      payload.portalPassword = normalizedPassword ? hashPassword(normalizedPassword) : null;
    }

    const [newMember] = await db.insert(familyMembers).values(payload).returning();
    return newMember;
  }
  async updateFamilyMember(orgId: number, id: number, updates: Partial<InsertFamilyMember>): Promise<FamilyMember> {
    const payload: Partial<InsertFamilyMember> = omitImmutableResourceFields(
      updates as Record<string, unknown>,
    ) as Partial<InsertFamilyMember>;
    if (typeof payload.portalUsername === "string") {
      const normalizedUsername = normalizePortalUsername(payload.portalUsername);
      payload.portalUsername = normalizedUsername || null;
    }
    if (typeof payload.portalPassword === "string") {
      const normalizedPassword = payload.portalPassword.trim();
      payload.portalPassword = normalizedPassword ? hashPassword(normalizedPassword) : null;
    }
    // residentId só é aceito se pertencer à mesma organização.
    if (payload.residentId != null) {
      const residentId = Number(payload.residentId);
      if (!Number.isInteger(residentId) || residentId <= 0) {
        delete payload.residentId;
      } else {
        const [resident] = await db
          .select({ id: residents.id })
          .from(residents)
          .where(and(eq(residents.id, residentId), eq(residents.organizationId, orgId)))
          .limit(1);
        if (!resident) {
          throw new Error("Paciente inválido para esta organização.");
        }
        payload.residentId = residentId;
      }
    }

    const [updated] = await db.update(familyMembers).set(payload).where(and(eq(familyMembers.id, id), eq(familyMembers.organizationId, orgId))).returning();
    return updated;
  }
  async deleteFamilyMember(orgId: number, id: number): Promise<void> {
    await db.delete(familyMembers).where(and(eq(familyMembers.id, id), eq(familyMembers.organizationId, orgId)));
  }

  // --- Patient Documents ---
  async getPatientDocuments(orgId: number, residentId: number): Promise<PatientDocument[]> {
    return await db
      .select()
      .from(patientDocuments)
      .where(and(
        eq(patientDocuments.organizationId, orgId),
        eq(patientDocuments.residentId, residentId),
      ))
      .orderBy(desc(patientDocuments.createdAt), desc(patientDocuments.id));
  }

  async createPatientDocument(document: InsertPatientDocument): Promise<PatientDocument> {
    const [created] = await db.insert(patientDocuments).values(document).returning();
    return created;
  }

  async deletePatientDocument(orgId: number, id: number): Promise<void> {
    await db
      .delete(patientDocuments)
      .where(and(eq(patientDocuments.id, id), eq(patientDocuments.organizationId, orgId)));
  }

  // --- Staff Documents ---
  async getStaffDocuments(orgId: number, staffId: number): Promise<StaffDocument[]> {
    return await db
      .select()
      .from(staffDocuments)
      .where(and(
        eq(staffDocuments.organizationId, orgId),
        eq(staffDocuments.staffId, staffId),
      ))
      .orderBy(desc(staffDocuments.createdAt), desc(staffDocuments.id));
  }

  async createStaffDocument(document: InsertStaffDocument): Promise<StaffDocument> {
    const [created] = await db.insert(staffDocuments).values(document).returning();
    return created;
  }

  async deleteStaffDocument(orgId: number, id: number): Promise<void> {
    await db
      .delete(staffDocuments)
      .where(and(eq(staffDocuments.id, id), eq(staffDocuments.organizationId, orgId)));
  }

  // --- Approved Processes ---
  async listApprovedProcesses(orgId: number): Promise<ApprovedProcess[]> {
    return db.select().from(approvedProcesses).where(eq(approvedProcesses.organizationId, orgId)).orderBy(desc(approvedProcesses.approvedAt));
  }

  async getApprovedProcess(orgId: number, id: number): Promise<ApprovedProcess | undefined> {
    const [row] = await db.select().from(approvedProcesses).where(and(eq(approvedProcesses.organizationId, orgId), eq(approvedProcesses.id, id)));
    return row;
  }

  async createApprovedProcess(process: InsertApprovedProcess): Promise<ApprovedProcess> {
    const [row] = await db.insert(approvedProcesses).values(process).returning();
    return row;
  }

  async updateApprovedProcess(orgId: number, id: number, updates: UpdateApprovedProcessRequest): Promise<ApprovedProcess | undefined> {
    const [row] = await db.update(approvedProcesses).set(updates).where(and(eq(approvedProcesses.organizationId, orgId), eq(approvedProcesses.id, id))).returning();
    return row;
  }

  async deleteApprovedProcess(orgId: number, id: number): Promise<void> {
    await db.delete(approvedProcesses).where(and(eq(approvedProcesses.organizationId, orgId), eq(approvedProcesses.id, id)));
  }

  // --- Agenda Reminders ---
  async listAgendaReminders(orgId: number): Promise<AgendaReminder[]> {
    return db.select().from(agendaReminders).where(eq(agendaReminders.organizationId, orgId)).orderBy(asc(agendaReminders.dueAt));
  }

  async createAgendaReminder(reminder: InsertAgendaReminder): Promise<AgendaReminder> {
    const [row] = await db.insert(agendaReminders).values(reminder).returning();
    return row;
  }

  async updateAgendaReminder(orgId: number, id: number, updates: UpdateAgendaReminderRequest): Promise<AgendaReminder | undefined> {
    const [row] = await db.update(agendaReminders).set(updates).where(and(eq(agendaReminders.organizationId, orgId), eq(agendaReminders.id, id))).returning();
    return row;
  }

  async deleteAgendaReminder(orgId: number, id: number): Promise<void> {
    await db.delete(agendaReminders).where(and(eq(agendaReminders.organizationId, orgId), eq(agendaReminders.id, id)));
  }

  // --- Comorbidities ---
  async getComorbidities(orgId: number, residentId: number): Promise<Comorbidity[]> {
    return await db.select().from(comorbidities)
      .where(and(eq(comorbidities.organizationId, orgId), eq(comorbidities.residentId, residentId)))
      .orderBy(comorbidities.name);
  }
  async createComorbidity(comorbidity: InsertComorbidity): Promise<Comorbidity> {
    const [newC] = await db.insert(comorbidities).values(comorbidity).returning();
    return newC;
  }
  async updateComorbidity(orgId: number, id: number, updates: Partial<InsertComorbidity>): Promise<Comorbidity> {
    const safeUpdates = omitImmutableResourceFields(updates as Record<string, unknown>) as Partial<InsertComorbidity>;
    delete (safeUpdates as { residentId?: unknown }).residentId;
    const [updated] = await db.update(comorbidities).set(safeUpdates).where(and(eq(comorbidities.id, id), eq(comorbidities.organizationId, orgId))).returning();
    return updated;
  }
  async deleteComorbidity(orgId: number, id: number): Promise<void> {
    await db.delete(comorbidities).where(and(eq(comorbidities.id, id), eq(comorbidities.organizationId, orgId)));
  }

  // --- Medical Records ---
  async getMedicalRecords(orgId: number, residentId: number, type?: string): Promise<(MedicalRecord & { staffName?: string | null })[]> {
    const filters: any[] = [eq(medicalRecords.organizationId, orgId), eq(medicalRecords.residentId, residentId)];
    if (type) filters.push(eq(medicalRecords.type, type));
    return await db
      .select({
        ...getTableColumns(medicalRecords),
        staffName: staff.name,
      })
      .from(medicalRecords)
      .leftJoin(staff, and(eq(medicalRecords.staffId, staff.id), eq(staff.organizationId, orgId)))
      .where(and(...filters))
      .orderBy(desc(medicalRecords.date), desc(medicalRecords.createdAt));
  }
  async getMedicalRecord(orgId: number, id: number): Promise<MedicalRecord | undefined> {
    const [record] = await db.select().from(medicalRecords).where(and(eq(medicalRecords.id, id), eq(medicalRecords.organizationId, orgId)));
    return record;
  }
  async createMedicalRecord(record: InsertMedicalRecord): Promise<MedicalRecord> {
    const [newRecord] = await db.insert(medicalRecords).values(record).returning();
    return newRecord;
  }
  async updateMedicalRecord(orgId: number, id: number, updates: Partial<InsertMedicalRecord>): Promise<MedicalRecord> {
    const safeUpdates = omitImmutableResourceFields(updates as Record<string, unknown>) as Partial<InsertMedicalRecord>;
    delete (safeUpdates as { residentId?: unknown }).residentId;
    const [updated] = await db.update(medicalRecords).set(safeUpdates).where(and(eq(medicalRecords.id, id), eq(medicalRecords.organizationId, orgId))).returning();
    return updated;
  }
  async deleteMedicalRecord(orgId: number, id: number): Promise<void> {
    await db.delete(medicalRecords).where(and(eq(medicalRecords.id, id), eq(medicalRecords.organizationId, orgId)));
  }

  // --- Medications ---
  async getMedications(orgId: number, residentId?: number): Promise<(Medication & { residentName?: string })[]> {
    const filters: any[] = [eq(medications.organizationId, orgId)];
    if (residentId) filters.push(eq(medications.residentId, residentId));
    return await db.select({
      id: medications.id,
      organizationId: medications.organizationId,
      residentId: medications.residentId,
      name: medications.name,
      dosage: medications.dosage,
      frequency: medications.frequency,
      route: medications.route,
      scheduleTime: medications.scheduleTime,
      startDate: medications.startDate,
      endDate: medications.endDate,
      prescribedBy: medications.prescribedBy,
      notes: medications.notes,
      status: medications.status,
      nextDue: medications.nextDue,
      pharmacyItemId: medications.pharmacyItemId,
      unitsPerDose: medications.unitsPerDose,
      stockScope: medications.stockScope,
      residentName: residents.name,
    }).from(medications)
      .leftJoin(residents, and(eq(medications.residentId, residents.id), eq(residents.organizationId, orgId)))
      .where(and(...filters)).orderBy(medications.name) as any;
  }
  async createMedication(medication: InsertMedication): Promise<Medication> {
    const [newMed] = await db.insert(medications).values(medication).returning();
    return newMed;
  }
  async updateMedication(orgId: number, id: number, updates: UpdateMedicationRequest): Promise<Medication> {
    const safeUpdates = omitImmutableResourceFields(updates as Record<string, unknown>) as UpdateMedicationRequest;
    const [updated] = await db.update(medications).set(safeUpdates).where(and(eq(medications.id, id), eq(medications.organizationId, orgId))).returning();
    return updated;
  }
  async deleteMedication(orgId: number, id: number): Promise<void> {
    await db.delete(medications).where(and(eq(medications.id, id), eq(medications.organizationId, orgId)));
  }

  // --- Medication Administrations ---
  async getMedicationAdministrations(orgId: number, residentId?: number, medicationId?: number): Promise<(MedicationAdministration & { medicationName?: string; residentName?: string; administeredByName?: string })[]> {
    const filters: any[] = [eq(medicationAdministrations.organizationId, orgId)];
    if (residentId) filters.push(eq(medicationAdministrations.residentId, residentId));
    if (medicationId) filters.push(eq(medicationAdministrations.medicationId, medicationId));
    return await db.select({
      id: medicationAdministrations.id,
      organizationId: medicationAdministrations.organizationId,
      medicationId: medicationAdministrations.medicationId,
      residentId: medicationAdministrations.residentId,
      staffId: medicationAdministrations.staffId,
      scheduledFor: medicationAdministrations.scheduledFor,
      administeredAt: medicationAdministrations.administeredAt,
      status: medicationAdministrations.status,
      notes: medicationAdministrations.notes,
      medicationName: medications.name,
      residentName: residents.name,
      administeredByName: sql<string>`coalesce(${staff.name}, ${users.name})`,
    }).from(medicationAdministrations)
      .leftJoin(medications, eq(medicationAdministrations.medicationId, medications.id))
      .leftJoin(residents, and(eq(medicationAdministrations.residentId, residents.id), eq(residents.organizationId, orgId)))
      .leftJoin(users, eq(medicationAdministrations.staffId, users.id))
      .leftJoin(staff, and(eq(medicationAdministrations.staffId, staff.id), eq(staff.organizationId, orgId)))
      .where(and(...filters))
      .orderBy(desc(medicationAdministrations.administeredAt)) as any;
  }
  async createMedicationAdministration(admin: InsertMedicationAdministration): Promise<MedicationAdministration & { stockWarning?: string | null }> {
    const [newAdmin] = await db.insert(medicationAdministrations).values(admin).returning();
    const stock = await syncPharmacyStockForAdministration({ administration: newAdmin });
    return { ...newAdmin, stockWarning: stock.stockWarning ?? null };
  }
  async upsertMedicationAdministrationForDose(input: {
    organizationId: number;
    medicationId: number;
    residentId: number;
    staffId: number | null;
    scheduledFor: Date;
    administeredAt: Date;
    status: "given" | "skipped" | "refused" | "late";
    notes: string | null;
  }): Promise<MedicationAdministration & { stockWarning?: string | null }> {
    const toleranceInMs = 30 * 1000;
    const scheduledFrom = new Date(input.scheduledFor.getTime() - toleranceInMs);
    const scheduledTo = new Date(input.scheduledFor.getTime() + toleranceInMs);

    const existingMatches = await db.select()
      .from(medicationAdministrations)
      .where(and(
        eq(medicationAdministrations.organizationId, input.organizationId),
        eq(medicationAdministrations.medicationId, input.medicationId),
        eq(medicationAdministrations.residentId, input.residentId),
        gte(medicationAdministrations.scheduledFor, scheduledFrom),
        lte(medicationAdministrations.scheduledFor, scheduledTo),
      ))
      .orderBy(desc(medicationAdministrations.id));

    const existing = existingMatches[0];
    if (existing) {
      const previousStatus = existing.status;
      const [updated] = await db.update(medicationAdministrations)
        .set({
          staffId: input.staffId,
          scheduledFor: input.scheduledFor,
          administeredAt: input.administeredAt,
          status: input.status,
          notes: input.notes,
        })
        .where(and(
          eq(medicationAdministrations.id, existing.id),
          eq(medicationAdministrations.organizationId, input.organizationId),
        ))
        .returning();
      const stock = await syncPharmacyStockForAdministration({
        administration: updated,
        previousStatus,
      });
      return { ...updated, stockWarning: stock.stockWarning ?? null };
    }

    const [created] = await db.insert(medicationAdministrations)
      .values({
        organizationId: input.organizationId,
        medicationId: input.medicationId,
        residentId: input.residentId,
        staffId: input.staffId,
        scheduledFor: input.scheduledFor,
        administeredAt: input.administeredAt,
        status: input.status,
        notes: input.notes,
      })
      .returning();
    const stock = await syncPharmacyStockForAdministration({ administration: created });
    return { ...created, stockWarning: stock.stockWarning ?? null };
  }

  // --- Pharmacy ---
  async getPharmacyItems(orgId: number, opts?: { activeOnly?: boolean }): Promise<(PharmacyItem & { quantityOnHand: number })[]> {
    const filters: any[] = [eq(pharmacyItems.organizationId, orgId)];
    if (opts?.activeOnly) filters.push(eq(pharmacyItems.active, true));

    const items = await db.select().from(pharmacyItems).where(and(...filters)).orderBy(pharmacyItems.name);
    if (items.length === 0) return [];

    const totals = await db
      .select({
        itemId: pharmacyLots.itemId,
        quantityOnHand: sql<number>`coalesce(sum(${pharmacyLots.quantityOnHand}), 0)`,
      })
      .from(pharmacyLots)
      .where(and(eq(pharmacyLots.organizationId, orgId), inArray(pharmacyLots.itemId, items.map((i) => i.id))))
      .groupBy(pharmacyLots.itemId);

    const byItem = new Map(totals.map((row) => [row.itemId, Number(row.quantityOnHand) || 0]));
    return items.map((item) => ({
      ...item,
      quantityOnHand: byItem.get(item.id) ?? 0,
    }));
  }

  async getPharmacyItem(orgId: number, id: number): Promise<PharmacyItem | undefined> {
    const [item] = await db
      .select()
      .from(pharmacyItems)
      .where(and(eq(pharmacyItems.id, id), eq(pharmacyItems.organizationId, orgId)));
    return item;
  }

  async createPharmacyItem(item: InsertPharmacyItem): Promise<PharmacyItem> {
    const [created] = await db.insert(pharmacyItems).values(item).returning();
    return created;
  }

  async updatePharmacyItem(orgId: number, id: number, updates: UpdatePharmacyItemRequest): Promise<PharmacyItem> {
    const [updated] = await db
      .update(pharmacyItems)
      .set(updates)
      .where(and(eq(pharmacyItems.id, id), eq(pharmacyItems.organizationId, orgId)))
      .returning();
    return updated;
  }

  async getPharmacyLots(
    orgId: number,
    opts?: { itemId?: number; scope?: string; residentId?: number; includeEmpty?: boolean },
  ): Promise<(PharmacyLot & { itemName?: string; residentName?: string })[]> {
    const filters: any[] = [eq(pharmacyLots.organizationId, orgId)];
    if (opts?.itemId) filters.push(eq(pharmacyLots.itemId, opts.itemId));
    if (opts?.scope) filters.push(eq(pharmacyLots.scope, opts.scope));
    if (opts?.residentId) filters.push(eq(pharmacyLots.residentId, opts.residentId));
    if (!opts?.includeEmpty) filters.push(sql`${pharmacyLots.quantityOnHand} > 0`);

    return await db
      .select({
        id: pharmacyLots.id,
        organizationId: pharmacyLots.organizationId,
        itemId: pharmacyLots.itemId,
        scope: pharmacyLots.scope,
        residentId: pharmacyLots.residentId,
        lotCode: pharmacyLots.lotCode,
        expiryDate: pharmacyLots.expiryDate,
        quantityOnHand: pharmacyLots.quantityOnHand,
        receivedAt: pharmacyLots.receivedAt,
        source: pharmacyLots.source,
        notes: pharmacyLots.notes,
        createdAt: pharmacyLots.createdAt,
        itemName: pharmacyItems.name,
        residentName: residents.name,
      })
      .from(pharmacyLots)
      .leftJoin(pharmacyItems, eq(pharmacyLots.itemId, pharmacyItems.id))
      .leftJoin(residents, and(eq(pharmacyLots.residentId, residents.id), eq(residents.organizationId, orgId)))
      .where(and(...filters))
      .orderBy(
        sql`${pharmacyLots.expiryDate} ASC NULLS LAST`,
        asc(pharmacyLots.receivedAt),
      ) as any;
  }

  async createPharmacyEntry(input: {
    organizationId: number;
    itemId: number;
    scope: "org" | "resident";
    residentId?: number | null;
    quantity: number;
    lotCode?: string | null;
    expiryDate?: string | null;
    source?: string;
    notes?: string | null;
    lotId?: number | null;
    staffId?: number | null;
  }): Promise<{ lot: PharmacyLot; movement: PharmacyMovement }> {
    const quantity = Number(input.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error("Quantidade de entrada inválida.");
    }

    const item = await this.getPharmacyItem(input.organizationId, input.itemId);
    if (!item) throw new Error("Item de farmácia não encontrado.");

    if (input.scope === "resident" && (!input.residentId || input.residentId <= 0)) {
      throw new Error("Paciente obrigatório para caixa do residente.");
    }

    let lot: PharmacyLot | undefined;
    if (input.lotId) {
      const [existingLot] = await db
        .select()
        .from(pharmacyLots)
        .where(and(eq(pharmacyLots.id, input.lotId), eq(pharmacyLots.organizationId, input.organizationId)));
      if (!existingLot) throw new Error("Lote não encontrado.");
      if (existingLot.itemId !== input.itemId) throw new Error("Lote não pertence ao item informado.");
      const [updated] = await db
        .update(pharmacyLots)
        .set({ quantityOnHand: Number(existingLot.quantityOnHand) + quantity })
        .where(and(eq(pharmacyLots.id, existingLot.id), eq(pharmacyLots.organizationId, input.organizationId)))
        .returning();
      lot = updated;
    } else {
      const [created] = await db
        .insert(pharmacyLots)
        .values({
          organizationId: input.organizationId,
          itemId: input.itemId,
          scope: input.scope,
          residentId: input.scope === "resident" ? input.residentId ?? null : null,
          lotCode: input.lotCode?.trim() || null,
          expiryDate: input.expiryDate || null,
          quantityOnHand: quantity,
          receivedAt: new Date(),
          source: input.source || "purchase",
          notes: input.notes?.trim() || null,
        })
        .returning();
      lot = created;
    }

    const [movement] = await db
      .insert(pharmacyMovements)
      .values({
        organizationId: input.organizationId,
        type: "in",
        itemId: input.itemId,
        lotId: lot.id,
        quantity,
        scope: input.scope,
        residentId: input.scope === "resident" ? input.residentId ?? null : null,
        staffId: input.staffId ?? null,
        reason: input.notes?.trim() || "Entrada de estoque",
        stockShortage: false,
        occurredAt: new Date(),
      })
      .returning();

    return { lot, movement };
  }

  async adjustPharmacyLot(input: {
    organizationId: number;
    lotId: number;
    quantityDelta: number;
    type: "adjust" | "waste";
    reason?: string | null;
    staffId?: number | null;
  }): Promise<{ lot: PharmacyLot; movement: PharmacyMovement }> {
    const delta = Number(input.quantityDelta);
    if (!Number.isFinite(delta) || delta === 0) {
      throw new Error("Informe a quantidade do ajuste.");
    }
    if (input.type === "waste" && delta > 0) {
      throw new Error("Descarte deve reduzir o estoque (quantidade negativa).");
    }

    const [existingLot] = await db
      .select()
      .from(pharmacyLots)
      .where(and(eq(pharmacyLots.id, input.lotId), eq(pharmacyLots.organizationId, input.organizationId)));
    if (!existingLot) throw new Error("Lote não encontrado.");

    const nextQty = Number(existingLot.quantityOnHand) + delta;
    if (nextQty < 0) throw new Error("Saldo do lote insuficiente para este ajuste.");

    const [lot] = await db
      .update(pharmacyLots)
      .set({ quantityOnHand: nextQty })
      .where(and(eq(pharmacyLots.id, existingLot.id), eq(pharmacyLots.organizationId, input.organizationId)))
      .returning();

    const [movement] = await db
      .insert(pharmacyMovements)
      .values({
        organizationId: input.organizationId,
        type: input.type,
        itemId: existingLot.itemId,
        lotId: existingLot.id,
        quantity: Math.abs(delta),
        scope: existingLot.scope,
        residentId: existingLot.residentId,
        staffId: input.staffId ?? null,
        reason: input.reason?.trim() || (input.type === "waste" ? "Descarte" : "Ajuste de estoque"),
        stockShortage: false,
        occurredAt: new Date(),
      })
      .returning();

    return { lot, movement };
  }

  async getPharmacyMovements(
    orgId: number,
    opts?: { itemId?: number; residentId?: number; limit?: number },
  ): Promise<(PharmacyMovement & { itemName?: string; lotCode?: string | null; residentName?: string })[]> {
    const filters: any[] = [eq(pharmacyMovements.organizationId, orgId)];
    if (opts?.itemId) filters.push(eq(pharmacyMovements.itemId, opts.itemId));
    if (opts?.residentId) filters.push(eq(pharmacyMovements.residentId, opts.residentId));

    return await db
      .select({
        id: pharmacyMovements.id,
        organizationId: pharmacyMovements.organizationId,
        type: pharmacyMovements.type,
        itemId: pharmacyMovements.itemId,
        lotId: pharmacyMovements.lotId,
        quantity: pharmacyMovements.quantity,
        scope: pharmacyMovements.scope,
        residentId: pharmacyMovements.residentId,
        staffId: pharmacyMovements.staffId,
        medicationAdministrationId: pharmacyMovements.medicationAdministrationId,
        reason: pharmacyMovements.reason,
        stockShortage: pharmacyMovements.stockShortage,
        occurredAt: pharmacyMovements.occurredAt,
        createdAt: pharmacyMovements.createdAt,
        itemName: pharmacyItems.name,
        lotCode: pharmacyLots.lotCode,
        residentName: residents.name,
      })
      .from(pharmacyMovements)
      .leftJoin(pharmacyItems, eq(pharmacyMovements.itemId, pharmacyItems.id))
      .leftJoin(pharmacyLots, eq(pharmacyMovements.lotId, pharmacyLots.id))
      .leftJoin(residents, and(eq(pharmacyMovements.residentId, residents.id), eq(residents.organizationId, orgId)))
      .where(and(...filters))
      .orderBy(desc(pharmacyMovements.occurredAt), desc(pharmacyMovements.id))
      .limit(opts?.limit && opts.limit > 0 ? Math.min(opts.limit, 500) : 200) as any;
  }

  async getPharmacyAlerts(orgId: number) {
    const items = await this.getPharmacyItems(orgId, { activeOnly: true });
    const belowMinimum = items
      .filter((item) => Number(item.minStock) > 0 && Number(item.quantityOnHand) < Number(item.minStock))
      .map((item) => ({
        itemId: item.id,
        name: item.name,
        minStock: Number(item.minStock),
        quantityOnHand: Number(item.quantityOnHand),
        unit: item.unit,
      }));

    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const limit = new Date(today);
    limit.setDate(limit.getDate() + 30);
    const limitStr = `${limit.getFullYear()}-${String(limit.getMonth() + 1).padStart(2, "0")}-${String(limit.getDate()).padStart(2, "0")}`;

    const lots = await db
      .select({
        lotId: pharmacyLots.id,
        itemId: pharmacyLots.itemId,
        itemName: pharmacyItems.name,
        lotCode: pharmacyLots.lotCode,
        expiryDate: pharmacyLots.expiryDate,
        quantityOnHand: pharmacyLots.quantityOnHand,
        scope: pharmacyLots.scope,
        residentName: residents.name,
      })
      .from(pharmacyLots)
      .leftJoin(pharmacyItems, eq(pharmacyLots.itemId, pharmacyItems.id))
      .leftJoin(residents, and(eq(pharmacyLots.residentId, residents.id), eq(residents.organizationId, orgId)))
      .where(
        and(
          eq(pharmacyLots.organizationId, orgId),
          sql`${pharmacyLots.quantityOnHand} > 0`,
          sql`${pharmacyLots.expiryDate} is not null`,
        ),
      );

    const expired = lots
      .filter((lot) => lot.expiryDate && String(lot.expiryDate) < todayStr)
      .map((lot) => ({
        lotId: lot.lotId,
        itemId: lot.itemId,
        itemName: lot.itemName || "",
        lotCode: lot.lotCode,
        expiryDate: String(lot.expiryDate),
        quantityOnHand: Number(lot.quantityOnHand),
        scope: lot.scope,
        residentName: lot.residentName || undefined,
      }));

    const expiringSoon = lots
      .filter((lot) => {
        if (!lot.expiryDate) return false;
        const expiry = String(lot.expiryDate);
        return expiry >= todayStr && expiry <= limitStr;
      })
      .map((lot) => ({
        lotId: lot.lotId,
        itemId: lot.itemId,
        itemName: lot.itemName || "",
        lotCode: lot.lotCode,
        expiryDate: String(lot.expiryDate),
        quantityOnHand: Number(lot.quantityOnHand),
        scope: lot.scope,
        residentName: lot.residentName || undefined,
      }));

    return { belowMinimum, expiringSoon, expired };
  }

  // --- Staff ---
  async getStaff(orgId: number): Promise<StaffMember[]> {
    return await db.select().from(staff).where(eq(staff.organizationId, orgId)).orderBy(staff.name);
  }
  async getStaffMember(orgId: number, id: number): Promise<StaffMember | undefined> {
    const [member] = await db.select().from(staff).where(and(eq(staff.id, id), eq(staff.organizationId, orgId)));
    return member;
  }
  async createStaff(member: InsertStaff): Promise<StaffMember> {
    const [newStaff] = await db.insert(staff).values(member).returning();
    return newStaff;
  }
  async updateStaff(orgId: number, id: number, updates: UpdateStaffRequest): Promise<StaffMember> {
    const safeUpdates = omitImmutableResourceFields(updates as Record<string, unknown>) as UpdateStaffRequest;
    const [updated] = await db.update(staff).set(safeUpdates).where(and(eq(staff.id, id), eq(staff.organizationId, orgId))).returning();
    return updated;
  }
  async deleteStaff(orgId: number, id: number): Promise<void> {
    await db.delete(staff).where(and(eq(staff.id, id), eq(staff.organizationId, orgId)));
  }

  // --- Occurrences ---
  async getOccurrences(orgId: number, residentId?: number): Promise<(Occurrence & { residentName?: string })[]> {
    const filters: any[] = [eq(occurrences.organizationId, orgId)];
    if (residentId) filters.push(eq(occurrences.residentId, residentId));
    return await db.select({
      id: occurrences.id,
      organizationId: occurrences.organizationId,
      residentId: occurrences.residentId,
      authorId: occurrences.authorId,
      type: occurrences.type,
      description: occurrences.description,
      severity: occurrences.severity,
      status: occurrences.status,
      resolution: occurrences.resolution,
      resolvedAt: occurrences.resolvedAt,
      createdAt: occurrences.createdAt,
      residentName: residents.name,
    }).from(occurrences)
      .leftJoin(residents, and(eq(occurrences.residentId, residents.id), eq(residents.organizationId, orgId)))
      .where(and(...filters)).orderBy(desc(occurrences.createdAt)) as any;
  }
  async createOccurrence(occurrence: InsertOccurrence): Promise<Occurrence> {
    const [newOcc] = await db.insert(occurrences).values(occurrence).returning();
    return newOcc;
  }
  async updateOccurrence(orgId: number, id: number, updates: UpdateOccurrenceRequest): Promise<Occurrence> {
    const safeUpdates = omitImmutableResourceFields(updates as Record<string, unknown>) as UpdateOccurrenceRequest;
    delete (safeUpdates as { residentId?: unknown }).residentId;
    delete (safeUpdates as { authorId?: unknown }).authorId;
    const [updated] = await db.update(occurrences).set(safeUpdates).where(and(eq(occurrences.id, id), eq(occurrences.organizationId, orgId))).returning();
    return updated;
  }
  async deleteOccurrence(orgId: number, id: number): Promise<boolean> {
    const deleted = await db
      .delete(occurrences)
      .where(and(eq(occurrences.id, id), eq(occurrences.organizationId, orgId)))
      .returning({ id: occurrences.id });
    return deleted.length > 0;
  }

  // --- Shift Assignments ---
  async getShiftAssignments(orgId: number, query?: { residentId?: number; staffId?: number; start?: Date; end?: Date }): Promise<(ShiftAssignment & { residentName?: string; staffName?: string })[]> {
    const filters: any[] = [eq(shiftAssignments.organizationId, orgId)];
    if (query?.residentId) filters.push(eq(shiftAssignments.residentId, query.residentId));
    if (query?.staffId) filters.push(eq(shiftAssignments.staffId, query.staffId));
    if (query?.start && query?.end) {
      // Include any shift that overlaps the period.
      filters.push(lte(shiftAssignments.startTime, query.end));
      filters.push(gte(shiftAssignments.endTime, query.start));
    } else {
      if (query?.start) filters.push(gte(shiftAssignments.endTime, query.start));
      if (query?.end) filters.push(lte(shiftAssignments.startTime, query.end));
    }
    return await db.select({
      id: shiftAssignments.id,
      organizationId: shiftAssignments.organizationId,
      residentId: shiftAssignments.residentId,
      staffId: shiftAssignments.staffId,
      shiftType: shiftAssignments.shiftType,
      startTime: shiftAssignments.startTime,
      endTime: shiftAssignments.endTime,
      notes: shiftAssignments.notes,
      createdAt: shiftAssignments.createdAt,
      residentName: residents.name,
      staffName: staff.name,
    }).from(shiftAssignments)
      .leftJoin(residents, and(eq(shiftAssignments.residentId, residents.id), eq(residents.organizationId, orgId)))
      .leftJoin(staff, and(eq(shiftAssignments.staffId, staff.id), eq(staff.organizationId, orgId)))
      .where(and(...filters))
      .orderBy(desc(shiftAssignments.startTime)) as any;
  }
  async createShiftAssignment(assignment: InsertShiftAssignment): Promise<ShiftAssignment> {
    const [newAssignment] = await db.insert(shiftAssignments).values(assignment).returning();
    return newAssignment;
  }
  async updateShiftAssignment(orgId: number, id: number, updates: UpdateShiftAssignmentRequest): Promise<ShiftAssignment> {
    const [updated] = await db.update(shiftAssignments).set(updates).where(and(eq(shiftAssignments.id, id), eq(shiftAssignments.organizationId, orgId))).returning();
    return updated;
  }
  async deleteShiftAssignment(orgId: number, id: number): Promise<void> {
    await db.delete(shiftAssignments).where(and(eq(shiftAssignments.id, id), eq(shiftAssignments.organizationId, orgId)));
  }

  // --- Time Clock ---
  async getTimeClockLocations(orgId: number): Promise<TimeClockLocation[]> {
    return await db
      .select()
      .from(timeClockLocations)
      .where(eq(timeClockLocations.organizationId, orgId))
      .orderBy(desc(timeClockLocations.active), asc(timeClockLocations.name));
  }
  async createTimeClockLocation(location: InsertTimeClockLocation): Promise<TimeClockLocation> {
    const [created] = await db.insert(timeClockLocations).values(location).returning();
    return created;
  }
  async updateTimeClockLocation(orgId: number, id: number, updates: UpdateTimeClockLocationRequest): Promise<TimeClockLocation> {
    const [updated] = await db
      .update(timeClockLocations)
      .set(updates)
      .where(and(eq(timeClockLocations.id, id), eq(timeClockLocations.organizationId, orgId)))
      .returning();
    return updated;
  }
  async getTimeClockEntries(
    orgId: number,
    query?: { staffId?: number; start?: Date; end?: Date; status?: string },
  ): Promise<(TimeClockEntry & { staffName?: string | null; locationName?: string | null; locationAddress?: string | null })[]> {
    const filters: any[] = [eq(timeClockEntries.organizationId, orgId)];
    if (query?.staffId) filters.push(eq(timeClockEntries.staffId, query.staffId));
    if (query?.status) filters.push(eq(timeClockEntries.status, query.status));
    if (query?.start) filters.push(gte(timeClockEntries.eventTime, query.start));
    if (query?.end) filters.push(lte(timeClockEntries.eventTime, query.end));

    return await db
      .select({
        ...getTableColumns(timeClockEntries),
        staffName: staff.name,
        locationName: timeClockLocations.name,
        locationAddress: timeClockLocations.address,
      })
      .from(timeClockEntries)
      .leftJoin(staff, and(eq(timeClockEntries.staffId, staff.id), eq(staff.organizationId, orgId)))
      .leftJoin(timeClockLocations, eq(timeClockEntries.locationId, timeClockLocations.id))
      .where(and(...filters))
      .orderBy(desc(timeClockEntries.eventTime));
  }
  async createTimeClockEntry(entry: InsertTimeClockEntry): Promise<TimeClockEntry> {
    const [created] = await db.insert(timeClockEntries).values(entry).returning();
    return created;
  }
  async getTimeClockEntry(orgId: number, id: number): Promise<TimeClockEntry | undefined> {
    const [entry] = await db
      .select()
      .from(timeClockEntries)
      .where(and(eq(timeClockEntries.id, id), eq(timeClockEntries.organizationId, orgId)));
    return entry;
  }
  async updateTimeClockEntry(orgId: number, id: number, updates: UpdateTimeClockEntryRequest): Promise<TimeClockEntry | undefined> {
    const [updated] = await db
      .update(timeClockEntries)
      .set(updates)
      .where(and(eq(timeClockEntries.id, id), eq(timeClockEntries.organizationId, orgId)))
      .returning();
    return updated;
  }
  async getTimeClockAdjustmentRequests(
    orgId: number,
    query?: { staffId?: number; status?: string; start?: Date; end?: Date },
  ): Promise<(TimeClockAdjustmentRequest & { staffName?: string | null; requestedByName?: string | null; reviewedByName?: string | null })[]> {
    const requestedUsers = aliasedTable(users, "time_clock_requested_users");
    const reviewedUsers = aliasedTable(users, "time_clock_reviewed_users");
    const filters: any[] = [eq(timeClockAdjustmentRequests.organizationId, orgId)];
    if (query?.staffId) filters.push(eq(timeClockAdjustmentRequests.staffId, query.staffId));
    if (query?.status) filters.push(eq(timeClockAdjustmentRequests.status, query.status));
    if (query?.start) filters.push(gte(timeClockAdjustmentRequests.requestedEventTime, query.start));
    if (query?.end) filters.push(lte(timeClockAdjustmentRequests.requestedEventTime, query.end));

    return await db
      .select({
        ...getTableColumns(timeClockAdjustmentRequests),
        staffName: staff.name,
        requestedByName: requestedUsers.name,
        reviewedByName: reviewedUsers.name,
      })
      .from(timeClockAdjustmentRequests)
      .leftJoin(staff, and(eq(timeClockAdjustmentRequests.staffId, staff.id), eq(staff.organizationId, orgId)))
      .leftJoin(requestedUsers, eq(timeClockAdjustmentRequests.requestedByUserId, requestedUsers.id))
      .leftJoin(reviewedUsers, eq(timeClockAdjustmentRequests.reviewedByUserId, reviewedUsers.id))
      .where(and(...filters))
      .orderBy(desc(timeClockAdjustmentRequests.createdAt)) as any;
  }
  async getTimeClockAdjustmentRequest(orgId: number, id: number): Promise<TimeClockAdjustmentRequest | undefined> {
    const [request] = await db
      .select()
      .from(timeClockAdjustmentRequests)
      .where(and(eq(timeClockAdjustmentRequests.id, id), eq(timeClockAdjustmentRequests.organizationId, orgId)));
    return request;
  }
  async createTimeClockAdjustmentRequest(request: InsertTimeClockAdjustmentRequest): Promise<TimeClockAdjustmentRequest> {
    const [created] = await db.insert(timeClockAdjustmentRequests).values(request).returning();
    return created;
  }
  async updateTimeClockAdjustmentRequest(orgId: number, id: number, updates: UpdateTimeClockAdjustmentRequest): Promise<TimeClockAdjustmentRequest> {
    const [updated] = await db
      .update(timeClockAdjustmentRequests)
      .set(updates)
      .where(and(eq(timeClockAdjustmentRequests.id, id), eq(timeClockAdjustmentRequests.organizationId, orgId)))
      .returning();
    return updated;
  }
  async createTimeClockAuditLog(log: InsertTimeClockAuditLog): Promise<TimeClockAuditLog> {
    const [created] = await db.insert(timeClockAuditLogs).values(log).returning();
    return created;
  }
  async getTimeClockAuditLogs(
    orgId: number,
    query?: { staffId?: number; start?: Date; end?: Date },
  ): Promise<(TimeClockAuditLog & { staffName?: string | null; performedByName?: string | null })[]> {
    const filters: any[] = [eq(timeClockAuditLogs.organizationId, orgId)];
    if (query?.staffId) filters.push(eq(timeClockAuditLogs.staffId, query.staffId));
    if (query?.start) filters.push(gte(timeClockAuditLogs.createdAt, query.start));
    if (query?.end) filters.push(lte(timeClockAuditLogs.createdAt, query.end));

    return await db
      .select({
        ...getTableColumns(timeClockAuditLogs),
        staffName: staff.name,
        performedByName: users.name,
      })
      .from(timeClockAuditLogs)
      .leftJoin(staff, and(eq(timeClockAuditLogs.staffId, staff.id), eq(staff.organizationId, orgId)))
      .leftJoin(users, eq(timeClockAuditLogs.performedByUserId, users.id))
      .where(and(...filters))
      .orderBy(desc(timeClockAuditLogs.createdAt)) as any;
  }
  async getTimeClockClosure(orgId: number, referenceMonth: string): Promise<TimeClockClosure | undefined> {
    const [closure] = await db
      .select()
      .from(timeClockClosures)
      .where(and(eq(timeClockClosures.organizationId, orgId), eq(timeClockClosures.referenceMonth, referenceMonth)))
      .orderBy(desc(timeClockClosures.id));
    return closure;
  }
  async createTimeClockClosure(closure: InsertTimeClockClosure): Promise<TimeClockClosure> {
    const [created] = await db.insert(timeClockClosures).values(closure).returning();
    return created;
  }
  async updateTimeClockClosure(orgId: number, id: number, updates: UpdateTimeClockClosureRequest): Promise<TimeClockClosure> {
    const [updated] = await db
      .update(timeClockClosures)
      .set(updates)
      .where(and(eq(timeClockClosures.id, id), eq(timeClockClosures.organizationId, orgId)))
      .returning();
    return updated;
  }

  // --- Service plans ---
  async listServicePlans(orgId: number): Promise<ServicePlan[]> {
    return db
      .select()
      .from(servicePlans)
      .where(eq(servicePlans.organizationId, orgId))
      .orderBy(asc(servicePlans.sortOrder), asc(servicePlans.name));
  }

  async ensureDefaultServicePlans(orgId: number): Promise<ServicePlan[]> {
    const existing = await this.listServicePlans(orgId);
    if (existing.length > 0) return existing;
    const defaults: InsertServicePlan[] = [
      { organizationId: orgId, code: "standard", name: "Standard", description: "Plano padrão", recurrence: "recorrente", sortOrder: 0, active: true },
      { organizationId: orgId, code: "premium", name: "Premium", description: "Plano intermediário", recurrence: "recorrente", sortOrder: 1, active: true },
      { organizationId: orgId, code: "vip", name: "VIP", description: "Plano completo", recurrence: "recorrente", sortOrder: 2, active: true },
    ];
    await db.insert(servicePlans).values(defaults);
    return this.listServicePlans(orgId);
  }

  async createServicePlan(plan: InsertServicePlan): Promise<ServicePlan> {
    const [row] = await db.insert(servicePlans).values(plan).returning();
    return row;
  }

  async updateServicePlan(orgId: number, id: number, updates: UpdateServicePlanRequest): Promise<ServicePlan | undefined> {
    const [row] = await db
      .update(servicePlans)
      .set(updates)
      .where(and(eq(servicePlans.organizationId, orgId), eq(servicePlans.id, id)))
      .returning();
    return row;
  }

  async deleteServicePlan(orgId: number, id: number): Promise<void> {
    await db.delete(servicePlans).where(and(eq(servicePlans.organizationId, orgId), eq(servicePlans.id, id)));
  }

  // --- Contracts ---
  async getContracts(orgId: number, residentId?: number): Promise<(Contract & { residentName?: string })[]> {
    const filters: any[] = [eq(contracts.organizationId, orgId)];
    if (residentId) filters.push(eq(contracts.residentId, residentId));
    return await db.select({
      id: contracts.id,
      organizationId: contracts.organizationId,
      residentId: contracts.residentId,
      plan: contracts.plan,
      monthlyValue: contracts.monthlyValue,
      discount: contracts.discount,
      startDate: contracts.startDate,
      endDate: contracts.endDate,
      status: contracts.status,
      paymentDay: contracts.paymentDay,
      paymentMethod: contracts.paymentMethod,
      notes: contracts.notes,
      createdAt: contracts.createdAt,
      residentName: residents.name,
    }).from(contracts)
      .leftJoin(residents, and(eq(contracts.residentId, residents.id), eq(residents.organizationId, orgId)))
      .where(and(...filters)).orderBy(desc(contracts.createdAt)) as any;
  }
  async getContract(orgId: number, id: number): Promise<Contract | undefined> {
    const [contract] = await db.select().from(contracts).where(and(eq(contracts.id, id), eq(contracts.organizationId, orgId)));
    return contract;
  }
  async createContract(contract: InsertContract): Promise<Contract> {
    const [newContract] = await db.insert(contracts).values(contract).returning();
    return newContract;
  }
  async updateContract(orgId: number, id: number, updates: UpdateContractRequest): Promise<Contract> {
    const safeUpdates = omitImmutableResourceFields(updates as Record<string, unknown>) as UpdateContractRequest;
    delete (safeUpdates as { residentId?: unknown }).residentId;
    const [updated] = await db.update(contracts).set(safeUpdates).where(and(eq(contracts.id, id), eq(contracts.organizationId, orgId))).returning();
    return updated;
  }
  async deleteContract(orgId: number, id: number): Promise<void> {
    await db.delete(contracts).where(and(eq(contracts.id, id), eq(contracts.organizationId, orgId)));
  }

  // --- Monthly Fees ---
  async getMonthlyFees(
    orgId: number,
    query?: { contractId?: number; residentId?: number; status?: string; referenceMonth?: string },
  ): Promise<(MonthlyFee & { residentName?: string })[]> {
    const filters: any[] = [eq(monthlyFees.organizationId, orgId)];
    if (query?.contractId) filters.push(eq(monthlyFees.contractId, query.contractId));
    if (query?.residentId) filters.push(eq(monthlyFees.residentId, query.residentId));
    if (query?.status) filters.push(eq(monthlyFees.status, query.status));
    if (query?.referenceMonth) filters.push(eq(monthlyFees.referenceMonth, query.referenceMonth));
    return await db.select({
      id: monthlyFees.id,
      organizationId: monthlyFees.organizationId,
      contractId: monthlyFees.contractId,
      residentId: monthlyFees.residentId,
      referenceMonth: monthlyFees.referenceMonth,
      dueDate: monthlyFees.dueDate,
      amount: monthlyFees.amount,
      discount: monthlyFees.discount,
      fine: monthlyFees.fine,
      status: monthlyFees.status,
      paidAt: monthlyFees.paidAt,
      paymentMethod: monthlyFees.paymentMethod,
      receiptNumber: monthlyFees.receiptNumber,
      notes: monthlyFees.notes,
      createdAt: monthlyFees.createdAt,
      residentName: residents.name,
    }).from(monthlyFees)
      .leftJoin(residents, and(eq(monthlyFees.residentId, residents.id), eq(residents.organizationId, orgId)))
      .where(and(...filters)).orderBy(desc(monthlyFees.dueDate)) as any;
  }
  async createMonthlyFee(fee: InsertMonthlyFee): Promise<MonthlyFee> {
    const [newFee] = await db.insert(monthlyFees).values(fee).returning();
    return newFee;
  }
  async updateMonthlyFee(orgId: number, id: number, updates: UpdateMonthlyFeeRequest): Promise<MonthlyFee> {
    const safeUpdates = omitImmutableResourceFields(updates as Record<string, unknown>) as UpdateMonthlyFeeRequest;
    delete (safeUpdates as { residentId?: unknown }).residentId;
    delete (safeUpdates as { contractId?: unknown }).contractId;
    const [updated] = await db.update(monthlyFees).set(safeUpdates).where(and(eq(monthlyFees.id, id), eq(monthlyFees.organizationId, orgId))).returning();
    return updated;
  }
  async deleteMonthlyFee(orgId: number, id: number): Promise<void> {
    await db.delete(monthlyFees).where(and(eq(monthlyFees.id, id), eq(monthlyFees.organizationId, orgId)));
  }

  // --- Accounts Payable ---
  async getAccountsPayable(
    orgId: number,
    query?: { staffId?: number; status?: string; referenceMonth?: string },
  ): Promise<(AccountPayable & { staffName?: string; residentName?: string })[]> {
    const filters: any[] = [eq(accountsPayable.organizationId, orgId)];
    if (query?.staffId) filters.push(eq(accountsPayable.staffId, query.staffId));
    if (query?.status) filters.push(eq(accountsPayable.status, query.status));
    if (query?.referenceMonth) filters.push(eq(accountsPayable.referenceMonth, query.referenceMonth));

    return await db.select({
      id: accountsPayable.id,
      organizationId: accountsPayable.organizationId,
      staffId: accountsPayable.staffId,
      residentId: accountsPayable.residentId,
      title: accountsPayable.title,
      category: accountsPayable.category,
      referenceMonth: accountsPayable.referenceMonth,
      dueDate: accountsPayable.dueDate,
      amount: accountsPayable.amount,
      discount: accountsPayable.discount,
      extra: accountsPayable.extra,
      status: accountsPayable.status,
      paidAt: accountsPayable.paidAt,
      paymentMethod: accountsPayable.paymentMethod,
      notes: accountsPayable.notes,
      createdAt: accountsPayable.createdAt,
      staffName: staff.name,
      residentName: residents.name,
    }).from(accountsPayable)
      .leftJoin(staff, and(eq(accountsPayable.staffId, staff.id), eq(staff.organizationId, orgId)))
      .leftJoin(residents, and(eq(accountsPayable.residentId, residents.id), eq(residents.organizationId, orgId)))
      .where(and(...filters))
      .orderBy(desc(accountsPayable.dueDate)) as any;
  }
  async getAccountPayable(
    orgId: number,
    id: number,
  ): Promise<(AccountPayable & { staffName?: string; residentName?: string }) | undefined> {
    const [payable] = await db.select({
      id: accountsPayable.id,
      organizationId: accountsPayable.organizationId,
      staffId: accountsPayable.staffId,
      residentId: accountsPayable.residentId,
      title: accountsPayable.title,
      category: accountsPayable.category,
      referenceMonth: accountsPayable.referenceMonth,
      dueDate: accountsPayable.dueDate,
      amount: accountsPayable.amount,
      discount: accountsPayable.discount,
      extra: accountsPayable.extra,
      status: accountsPayable.status,
      paidAt: accountsPayable.paidAt,
      paymentMethod: accountsPayable.paymentMethod,
      notes: accountsPayable.notes,
      createdAt: accountsPayable.createdAt,
      staffName: staff.name,
      residentName: residents.name,
    }).from(accountsPayable)
      .leftJoin(staff, and(eq(accountsPayable.staffId, staff.id), eq(staff.organizationId, orgId)))
      .leftJoin(residents, and(eq(accountsPayable.residentId, residents.id), eq(residents.organizationId, orgId)))
      .where(and(eq(accountsPayable.organizationId, orgId), eq(accountsPayable.id, id))) as any;
    return payable;
  }
  async createAccountPayable(item: InsertAccountPayable): Promise<AccountPayable> {
    const [created] = await db.insert(accountsPayable).values(item).returning();
    return created;
  }
  async updateAccountPayable(
    orgId: number,
    id: number,
    updates: UpdateAccountPayableRequest,
  ): Promise<AccountPayable> {
    const safeUpdates = omitImmutableResourceFields(updates as Record<string, unknown>) as UpdateAccountPayableRequest;
    delete (safeUpdates as { residentId?: unknown }).residentId;
    delete (safeUpdates as { staffId?: unknown }).staffId;
    const [updated] = await db
      .update(accountsPayable)
      .set(safeUpdates)
      .where(and(eq(accountsPayable.id, id), eq(accountsPayable.organizationId, orgId)))
      .returning();
    return updated;
  }
  async deleteAccountPayable(orgId: number, id: number): Promise<void> {
    await db.delete(accountsPayable).where(and(eq(accountsPayable.id, id), eq(accountsPayable.organizationId, orgId)));
  }

  // --- CRM Opportunities ---
  private buildCrmOpportunityFilters(orgId: number, query?: CrmOpportunityQuery): any[] {
    const filters: any[] = [eq(crmOpportunities.organizationId, orgId)];
    if (query?.stage) filters.push(eq(crmOpportunities.stage, query.stage));
    if (query?.ownerId) filters.push(eq(crmOpportunities.ownerId, query.ownerId));
    if (query?.ownerStaffId) filters.push(eq(crmOpportunities.ownerStaffId, query.ownerStaffId));
    if (query?.source) {
      filters.push(sql`lower(coalesce(${crmOpportunities.source}, '')) = lower(${query.source})`);
    }
    if (query?.expectedCloseFrom) {
      filters.push(gte(crmOpportunities.expectedCloseDate, query.expectedCloseFrom));
    }
    if (query?.expectedCloseTo) {
      filters.push(lte(crmOpportunities.expectedCloseDate, query.expectedCloseTo));
    }
    if (query?.search) {
      const term = `%${query.search}%`;
      filters.push(sql`(
        ${crmOpportunities.title} ILIKE ${term}
        OR coalesce(${crmOpportunities.contactName}, '') ILIKE ${term}
        OR coalesce(${crmOpportunities.contactPhone}, '') ILIKE ${term}
        OR coalesce(${crmOpportunities.contactEmail}, '') ILIKE ${term}
        OR coalesce(${crmOpportunities.source}, '') ILIKE ${term}
      )`);
    }
    if (query?.followUpStatus) {
      const todayKey = this.todayDateKey();
      const followUpTasksJsonb = sql`
        CASE
          WHEN coalesce(${crmOpportunities.followUpTasks}, '') ~ '^\\s*\\['
            THEN ${crmOpportunities.followUpTasks}::jsonb
          ELSE '[]'::jsonb
        END
      `;
      const pendingFollowUpExists = sql`EXISTS (
        SELECT 1
        FROM jsonb_array_elements(${followUpTasksJsonb}) AS task(item)
        WHERE coalesce(task.item->>'done', 'false') <> 'true'
      )`;

      if (query.followUpStatus === "pending") {
        filters.push(pendingFollowUpExists);
      } else if (query.followUpStatus === "overdue") {
        filters.push(sql`EXISTS (
          SELECT 1
          FROM jsonb_array_elements(${followUpTasksJsonb}) AS task(item)
          WHERE coalesce(task.item->>'done', 'false') <> 'true'
            AND task.item->>'dueDate' < ${todayKey}
        )`);
      } else if (query.followUpStatus === "today") {
        filters.push(sql`EXISTS (
          SELECT 1
          FROM jsonb_array_elements(${followUpTasksJsonb}) AS task(item)
          WHERE coalesce(task.item->>'done', 'false') <> 'true'
            AND task.item->>'dueDate' = ${todayKey}
        )`);
      } else if (query.followUpStatus === "none") {
        filters.push(sql`NOT ${pendingFollowUpExists}`);
      }
    }
    return filters;
  }

  private todayDateKey(): string {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }

  async getCrmOpportunities(
    orgId: number,
    query?: CrmOpportunityQuery,
  ): Promise<(CrmOpportunity & { ownerName?: string | null; ownerStaffName?: string | null })[]> {
    const filters = this.buildCrmOpportunityFilters(orgId, query);

    return await db.select({
      id: crmOpportunities.id,
      organizationId: crmOpportunities.organizationId,
      title: crmOpportunities.title,
      contactName: crmOpportunities.contactName,
      contactPhone: crmOpportunities.contactPhone,
      contactEmail: crmOpportunities.contactEmail,
      source: crmOpportunities.source,
      stage: crmOpportunities.stage,
      amount: crmOpportunities.amount,
      expectedCloseDate: crmOpportunities.expectedCloseDate,
      ownerId: crmOpportunities.ownerId,
      ownerStaffId: crmOpportunities.ownerStaffId,
      notes: crmOpportunities.notes,
      followUpTasks: crmOpportunities.followUpTasks,
      lostReason: crmOpportunities.lostReason,
      position: crmOpportunities.position,
      createdAt: crmOpportunities.createdAt,
      updatedAt: crmOpportunities.updatedAt,
      ownerName: users.name,
      ownerStaffName: staff.name,
    }).from(crmOpportunities)
      .leftJoin(users, eq(crmOpportunities.ownerId, users.id))
      .leftJoin(staff, and(eq(crmOpportunities.ownerStaffId, staff.id), eq(staff.organizationId, orgId)))
      .where(and(...filters))
      .orderBy(asc(crmOpportunities.position), desc(crmOpportunities.createdAt)) as any;
  }
  async getCrmOpportunitiesPaginated(
    orgId: number,
    query?: CrmOpportunityQuery & { page?: number; pageSize?: number },
  ): Promise<PaginatedCrmOpportunities> {
    const filters = this.buildCrmOpportunityFilters(orgId, query);
    const page = Math.max(1, Math.trunc(Number(query?.page ?? 1)));
    const pageSize = Math.min(100, Math.max(1, Math.trunc(Number(query?.pageSize ?? 10))));
    const offset = (page - 1) * pageSize;

    const [summary] = await db.select({
      count: sql<number>`count(*)::int`,
      totalAmount: sql<number>`coalesce(sum(coalesce(${crmOpportunities.amount}, 0)), 0)::float8`,
    }).from(crmOpportunities)
      .where(and(...filters));

    const stageCounts = await db.select({
      stage: crmOpportunities.stage,
      count: sql<number>`count(*)::int`,
      amount: sql<number>`coalesce(sum(coalesce(${crmOpportunities.amount}, 0)), 0)::float8`,
    }).from(crmOpportunities)
      .where(and(...filters))
      .groupBy(crmOpportunities.stage);

    const items = await db.select({
      id: crmOpportunities.id,
      organizationId: crmOpportunities.organizationId,
      title: crmOpportunities.title,
      contactName: crmOpportunities.contactName,
      contactPhone: crmOpportunities.contactPhone,
      contactEmail: crmOpportunities.contactEmail,
      source: crmOpportunities.source,
      stage: crmOpportunities.stage,
      amount: crmOpportunities.amount,
      expectedCloseDate: crmOpportunities.expectedCloseDate,
      ownerId: crmOpportunities.ownerId,
      ownerStaffId: crmOpportunities.ownerStaffId,
      notes: crmOpportunities.notes,
      followUpTasks: crmOpportunities.followUpTasks,
      lostReason: crmOpportunities.lostReason,
      position: crmOpportunities.position,
      createdAt: crmOpportunities.createdAt,
      updatedAt: crmOpportunities.updatedAt,
      ownerName: users.name,
      ownerStaffName: staff.name,
    }).from(crmOpportunities)
      .leftJoin(users, eq(crmOpportunities.ownerId, users.id))
      .leftJoin(staff, and(eq(crmOpportunities.ownerStaffId, staff.id), eq(staff.organizationId, orgId)))
      .where(and(...filters))
      .orderBy(asc(crmOpportunities.position), desc(crmOpportunities.createdAt))
      .limit(pageSize)
      .offset(offset) as any;

    const total = Number(summary?.count ?? 0);
    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      totalAmount: Number(summary?.totalAmount ?? 0),
      stageCounts: stageCounts.map((item) => ({
        stage: item.stage,
        count: Number(item.count ?? 0),
        amount: Number(item.amount ?? 0),
      })),
    };
  }
  async getCrmOpportunity(
    orgId: number,
    id: number,
  ): Promise<(CrmOpportunity & { ownerName?: string | null; ownerStaffName?: string | null }) | undefined> {
    const [opportunity] = await db.select({
      id: crmOpportunities.id,
      organizationId: crmOpportunities.organizationId,
      title: crmOpportunities.title,
      contactName: crmOpportunities.contactName,
      contactPhone: crmOpportunities.contactPhone,
      contactEmail: crmOpportunities.contactEmail,
      source: crmOpportunities.source,
      stage: crmOpportunities.stage,
      amount: crmOpportunities.amount,
      expectedCloseDate: crmOpportunities.expectedCloseDate,
      ownerId: crmOpportunities.ownerId,
      ownerStaffId: crmOpportunities.ownerStaffId,
      notes: crmOpportunities.notes,
      followUpTasks: crmOpportunities.followUpTasks,
      lostReason: crmOpportunities.lostReason,
      position: crmOpportunities.position,
      createdAt: crmOpportunities.createdAt,
      updatedAt: crmOpportunities.updatedAt,
      ownerName: users.name,
      ownerStaffName: staff.name,
    }).from(crmOpportunities)
      .leftJoin(users, eq(crmOpportunities.ownerId, users.id))
      .leftJoin(staff, and(eq(crmOpportunities.ownerStaffId, staff.id), eq(staff.organizationId, orgId)))
      .where(and(eq(crmOpportunities.organizationId, orgId), eq(crmOpportunities.id, id))) as any;
    return opportunity;
  }
  async createCrmOpportunity(item: InsertCrmOpportunity): Promise<CrmOpportunity> {
    const [created] = await db.insert(crmOpportunities).values({
      ...item,
      updatedAt: new Date(),
    }).returning();
    return created;
  }
  async updateCrmOpportunity(
    orgId: number,
    id: number,
    updates: UpdateCrmOpportunityRequest,
  ): Promise<CrmOpportunity> {
    const safeUpdates = omitImmutableResourceFields(updates as Record<string, unknown>) as UpdateCrmOpportunityRequest;
    const [updated] = await db
      .update(crmOpportunities)
      .set({ ...safeUpdates, updatedAt: new Date() })
      .where(and(eq(crmOpportunities.id, id), eq(crmOpportunities.organizationId, orgId)))
      .returning();
    return updated;
  }
  async deleteCrmOpportunity(orgId: number, id: number): Promise<void> {
    await db.delete(crmOpportunities).where(and(eq(crmOpportunities.id, id), eq(crmOpportunities.organizationId, orgId)));
  }
  async reassignCrmOpportunityStages(orgId: number, fromStages: string[], toStage: string): Promise<number> {
    const sanitizedFromStages = fromStages
      .map((stage) => stage.trim().toLowerCase())
      .filter((stage) => stage.length > 0)
      .filter((stage, index, source) => source.indexOf(stage) === index);

    if (sanitizedFromStages.length === 0) return 0;

    const moved = await db.update(crmOpportunities)
      .set({
        stage: toStage,
        updatedAt: new Date(),
      })
      .where(and(
        eq(crmOpportunities.organizationId, orgId),
        inArray(crmOpportunities.stage, sanitizedFromStages),
      ))
      .returning({ id: crmOpportunities.id });

    return moved.length;
  }

  // --- Commercial hub ---
  async getCommercialContacts(orgId: number): Promise<CommercialContact[]> {
    return await db.select().from(commercialContacts)
      .where(eq(commercialContacts.organizationId, orgId))
      .orderBy(desc(commercialContacts.isPrimary), asc(commercialContacts.name));
  }

  async createCommercialContact(item: InsertCommercialContact): Promise<CommercialContact> {
    if (item.isPrimary) {
      await db.update(commercialContacts)
        .set({ isPrimary: false })
        .where(eq(commercialContacts.organizationId, item.organizationId));
    }
    const [created] = await db.insert(commercialContacts).values(item).returning();
    return created;
  }

  async updateCommercialContact(orgId: number, id: number, updates: Partial<InsertCommercialContact>): Promise<CommercialContact> {
    if (updates.isPrimary) {
      await db.update(commercialContacts)
        .set({ isPrimary: false })
        .where(eq(commercialContacts.organizationId, orgId));
    }
    const [updated] = await db.update(commercialContacts)
      .set(updates)
      .where(and(eq(commercialContacts.id, id), eq(commercialContacts.organizationId, orgId)))
      .returning();
    if (!updated) throw new Error("Contato comercial não encontrado.");
    return updated;
  }

  async deleteCommercialContact(orgId: number, id: number): Promise<void> {
    await db.delete(commercialContacts)
      .where(and(eq(commercialContacts.id, id), eq(commercialContacts.organizationId, orgId)));
  }

  async getCommercialActivities(orgId: number, limit = 50): Promise<(CommercialActivity & { actorName?: string | null })[]> {
    const rows = await db.select({
      id: commercialActivities.id,
      organizationId: commercialActivities.organizationId,
      type: commercialActivities.type,
      body: commercialActivities.body,
      actorUserId: commercialActivities.actorUserId,
      metadata: commercialActivities.metadata,
      createdAt: commercialActivities.createdAt,
      actorName: users.name,
    }).from(commercialActivities)
      .leftJoin(users, eq(commercialActivities.actorUserId, users.id))
      .where(eq(commercialActivities.organizationId, orgId))
      .orderBy(desc(commercialActivities.createdAt))
      .limit(Math.min(Math.max(limit, 1), 200));
    return rows;
  }

  async createCommercialActivity(item: InsertCommercialActivity): Promise<CommercialActivity> {
    const [created] = await db.insert(commercialActivities).values(item).returning();
    return created;
  }

  async getCommercialTasks(orgId: number, query?: { status?: string }): Promise<CommercialTask[]> {
    const filters = [eq(commercialTasks.organizationId, orgId)];
    if (query?.status) filters.push(eq(commercialTasks.status, query.status));
    return await db.select().from(commercialTasks)
      .where(and(...filters))
      .orderBy(asc(commercialTasks.status), asc(commercialTasks.dueAt), desc(commercialTasks.createdAt));
  }

  async getOpenCommercialTasksByDedupeKey(dedupeKey: string): Promise<CommercialTask | undefined> {
    const [row] = await db.select().from(commercialTasks)
      .where(and(eq(commercialTasks.dedupeKey, dedupeKey), eq(commercialTasks.status, "open")))
      .limit(1);
    return row;
  }

  async createCommercialTask(item: InsertCommercialTask): Promise<CommercialTask> {
    if (item.dedupeKey) {
      const existing = await this.getOpenCommercialTasksByDedupeKey(item.dedupeKey);
      if (existing) return existing;
    }
    const [created] = await db.insert(commercialTasks).values(item).returning();
    return created;
  }

  async updateCommercialTask(
    orgId: number,
    id: number,
    updates: Partial<InsertCommercialTask> & { completedAt?: Date | null },
  ): Promise<CommercialTask> {
    const [updated] = await db.update(commercialTasks)
      .set(updates)
      .where(and(eq(commercialTasks.id, id), eq(commercialTasks.organizationId, orgId)))
      .returning();
    if (!updated) throw new Error("Tarefa comercial não encontrada.");
    return updated;
  }

  async getManualBillingCycles(orgId: number): Promise<ManualBillingCycle[]> {
    return await db.select().from(manualBillingCycles)
      .where(eq(manualBillingCycles.organizationId, orgId))
      .orderBy(desc(manualBillingCycles.periodYm));
  }

  async upsertManualBillingCycle(item: InsertManualBillingCycle): Promise<ManualBillingCycle> {
    const existing = await db.select().from(manualBillingCycles)
      .where(and(
        eq(manualBillingCycles.organizationId, item.organizationId),
        eq(manualBillingCycles.periodYm, item.periodYm),
      ))
      .limit(1);
    if (existing[0]) {
      const [updated] = await db.update(manualBillingCycles)
        .set({
          dueDate: item.dueDate,
          amountCents: item.amountCents,
          status: item.status,
          paidAt: item.paidAt,
          note: item.note,
        })
        .where(eq(manualBillingCycles.id, existing[0].id))
        .returning();
      return updated;
    }
    const [created] = await db.insert(manualBillingCycles).values(item).returning();
    return created;
  }

  async updateManualBillingCycle(
    orgId: number,
    id: number,
    updates: Partial<InsertManualBillingCycle>,
  ): Promise<ManualBillingCycle> {
    const [updated] = await db.update(manualBillingCycles)
      .set(updates)
      .where(and(eq(manualBillingCycles.id, id), eq(manualBillingCycles.organizationId, orgId)))
      .returning();
    if (!updated) throw new Error("Ciclo de boleto não encontrado.");
    return updated;
  }

  async getSuperAdminUsers(): Promise<User[]> {
    return await db.select().from(users)
      .where(eq(users.isSuperAdmin, true))
      .orderBy(asc(users.name));
  }

  // --- Dashboard Stats ---
  async getDashboardStats(orgId: number): Promise<DashboardStats> {
    const [resCount] = await db.select({ count: sql<number>`count(*)` }).from(residents).where(and(eq(residents.organizationId, orgId), eq(residents.status, "active")));
    const [medCount] = await db.select({ count: sql<number>`count(*)` }).from(medications).where(and(eq(medications.organizationId, orgId), eq(medications.status, "active")));
    const [occCount] = await db.select({ count: sql<number>`count(*)` }).from(occurrences).where(and(eq(occurrences.organizationId, orgId), eq(occurrences.status, "open")));
    const [contractCount] = await db.select({ count: sql<number>`count(*)` }).from(contracts).where(and(eq(contracts.organizationId, orgId), eq(contracts.status, "active")));
    const [overdueCount] = await db.select({ count: sql<number>`count(*)` }).from(monthlyFees).where(and(eq(monthlyFees.organizationId, orgId), eq(monthlyFees.status, "overdue")));
    const [pendingAmt] = await db.select({ total: sql<number>`coalesce(sum(amount + coalesce(fine,0) - coalesce(discount,0)),0)` }).from(monthlyFees).where(and(eq(monthlyFees.organizationId, orgId), eq(monthlyFees.status, "pending")));
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const todayEnd = new Date(todayStart);
    todayEnd.setHours(23, 59, 59, 999);
    const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const activeMedicationRows = await db.select().from(medications).where(and(eq(medications.organizationId, orgId), eq(medications.status, "active")));
    const todayAdministrations = await db.select({
      medicationId: medicationAdministrations.medicationId,
      scheduledFor: medicationAdministrations.scheduledFor,
      status: medicationAdministrations.status,
    }).from(medicationAdministrations).where(and(
      eq(medicationAdministrations.organizationId, orgId),
      gte(medicationAdministrations.scheduledFor, todayStart),
      lte(medicationAdministrations.scheduledFor, now),
    ));
    const overdueMedicationDoses = countOverdueMedicationDoses(activeMedicationRows, todayAdministrations, now);

    const [timeClockPendingApprovalsCount] = await db
      .select({ count: sql<number>`count(*)` })
      .from(timeClockEntries)
      .where(and(
        eq(timeClockEntries.organizationId, orgId),
        eq(timeClockEntries.status, "pending_approval"),
        gte(timeClockEntries.eventTime, currentMonthStart),
      ));
    const [timeClockPendingAdjustmentsCount] = await db
      .select({ count: sql<number>`count(*)` })
      .from(timeClockAdjustmentRequests)
      .where(and(
        eq(timeClockAdjustmentRequests.organizationId, orgId),
        eq(timeClockAdjustmentRequests.status, "pending"),
        gte(timeClockAdjustmentRequests.requestedEventTime, currentMonthStart),
      ));
    const [timeClockOutOfRangeTodayCount] = await db
      .select({ count: sql<number>`count(*)` })
      .from(timeClockAuditLogs)
      .where(and(
        eq(timeClockAuditLogs.organizationId, orgId),
        eq(timeClockAuditLogs.action, "out_of_range_attempt"),
        gte(timeClockAuditLogs.createdAt, todayStart),
        lte(timeClockAuditLogs.createdAt, todayEnd),
      ));
    const todayShiftRows = await db
      .select({
        staffId: shiftAssignments.staffId,
        startTime: shiftAssignments.startTime,
        endTime: shiftAssignments.endTime,
      })
      .from(shiftAssignments)
      .where(and(
        eq(shiftAssignments.organizationId, orgId),
        lte(shiftAssignments.startTime, todayEnd),
        gte(shiftAssignments.endTime, todayStart),
      ));
    const entryWindowStart = todayShiftRows.reduce((earliest, shift) => {
      const start = new Date(shift.startTime);
      return start.getTime() < earliest.getTime() ? start : earliest;
    }, todayStart);
    const todayTimeClockEntries = await db
      .select({
        staffId: timeClockEntries.staffId,
        eventType: timeClockEntries.eventType,
        eventTime: timeClockEntries.eventTime,
        status: timeClockEntries.status,
      })
      .from(timeClockEntries)
      .where(and(
        eq(timeClockEntries.organizationId, orgId),
        gte(timeClockEntries.eventTime, entryWindowStart),
        lte(timeClockEntries.eventTime, now),
      ));
    const timeClockIncompleteToday = todayShiftRows.filter((shift) => {
      const shiftStart = new Date(shift.startTime);
      const shiftEnd = new Date(shift.endTime);
      if (shiftEnd.getTime() > now.getTime()) return false;
      return !todayTimeClockEntries.some((entry) => {
        const eventTime = new Date(entry.eventTime);
        return entry.staffId === shift.staffId
          && entry.eventType === "clock_out"
          && (entry.status === "valid" || entry.status === "manual_adjusted" || entry.status === "pending_approval")
          && eventTime.getTime() >= shiftStart.getTime()
          && eventTime.getTime() <= now.getTime();
      });
    }).length;

    // Birthdays this month
    const currentMonth = new Date().getMonth() + 1;
    const allResidents = await db.select({ birthDate: residents.birthDate }).from(residents).where(and(eq(residents.organizationId, orgId), eq(residents.status, "active")));
    const birthdaysThisMonth = allResidents.filter(r => {
      if (!r.birthDate) return false;
      const month = new Date(r.birthDate + "T00:00:00").getMonth() + 1;
      return month === currentMonth;
    }).length;

    const [org] = await db.select({ capacity: organizations.capacity }).from(organizations).where(eq(organizations.id, orgId));
    const capacity = org?.capacity ?? 50;
    const totalResidents = Number(resCount.count);
    return {
      totalResidents,
      capacity,
      occupancyRate: Math.round((totalResidents / capacity) * 100),
      activeMedications: Number(medCount.count),
      overdueMedicationDoses,
      pendingOccurrences: Number(occCount.count),
      birthdaysThisMonth,
      overdueFeesCount: Number(overdueCount.count),
      pendingFeesAmount: Number(pendingAmt.total ?? 0),
      activeContracts: Number(contractCount.count),
      timeClockPendingApprovals: Number(timeClockPendingApprovalsCount.count),
      timeClockPendingAdjustments: Number(timeClockPendingAdjustmentsCount.count),
      timeClockIncompleteToday,
      timeClockOutOfRangeToday: Number(timeClockOutOfRangeTodayCount.count),
    };
  }
}

export const storage = new DatabaseStorage();
