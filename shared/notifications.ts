export const NOTIFICATION_MODULE_LABELS = {
  system: "Sistema",
  time_clock: "Ponto",
  medications: "Medicações",
  finance: "Financeiro",
  billing: "Cobrança",
  crm: "CRM",
  clinical: "Prontuário",
  schedules: "Escalas",
  agenda: "Agenda",
} as const;

export const NOTIFICATION_TYPES = {
  billingPaymentOverdue: "billing_payment_overdue",
  billingGracePeriod: "billing_grace_period",
  billingAccessRestricted: "billing_access_restricted",
  timeClockPunchRegistered: "time_clock_punch_registered",
  timeClockEntryPendingApproval: "time_clock_entry_pending_approval",
  timeClockEntryReviewed: "time_clock_entry_reviewed",
  timeClockAdjustmentPending: "time_clock_adjustment_pending",
  timeClockAdjustmentReviewed: "time_clock_adjustment_reviewed",
  timeClockBreakReminder: "time_clock_break_reminder",
  timeClockBreakOverdue: "time_clock_break_overdue",
  timeClockClockOutMissing: "time_clock_clock_out_missing",
  medicationDoseReminder: "medication_dose_reminder",
  medicationDoseOverdue: "medication_dose_overdue",
  medicationDoseAttention: "medication_dose_attention",
  agendaReminder: "agenda_reminder",
} as const;

export type NotificationModule = keyof typeof NOTIFICATION_MODULE_LABELS;
export type NotificationType = (typeof NOTIFICATION_TYPES)[keyof typeof NOTIFICATION_TYPES];
