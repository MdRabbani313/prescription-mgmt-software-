export type Role = "super_admin" | "doctor" | "receptionist" | "assistant";

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  defaultClinicId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Clinic {
  id: string;
  name: string;
  address?: string;
  phone?: string;
  email?: string;
  tagline?: string;
  registrationPrefix?: string;
  ownerUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClinicMember {
  uid: string;
  name: string;
  email: string;
  role: Role;
  qualifications?: string;
  registrationNumber?: string;
  specialization?: string;
  phone?: string;
  signatureText?: string;
  inviteId?: string;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClinicInvite {
  id: string;
  clinicId: string;
  clinicName?: string;
  email: string;
  name?: string;
  role: Role;
  qualifications?: string;
  registrationNumber?: string;
  specialization?: string;
  status: "pending" | "claimed" | "revoked";
  createdBy: string;
  createdAt?: unknown;
}

export interface Patient {
  id: string;
  patientCode: string;
  fullName: string;
  age: number;
  dob?: string;
  gender: "Male" | "Female" | "Other";
  mobile: string;
  email?: string;
  address?: string;
  bloodGroup?: string;
  allergies?: string[];
  medicalHistory?: string;
  existingConditions?: string;
  emergencyContact?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AppointmentStatus = "Pending" | "Confirmed" | "Completed" | "Cancelled";

export interface Appointment {
  id: string;
  patientId: string;
  patientName?: string;
  patientCode?: string;
  doctorUid: string;
  doctorName?: string;
  appointmentDate: string;
  appointmentTime: string;
  consultationType?: string;
  reason?: string;
  status: AppointmentStatus;
  prescriptionId?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Vitals {
  bp?: string;
  pulse?: string;
  temp?: string;
  weight?: string;
  height?: string;
  spo2?: string;
}

export interface MedicineItem {
  id: string;
  medicineName: string;
  genericName?: string;
  brand?: string;
  strength?: string;
  dosage?: string;
  route?: string;
  frequency?: string;
  duration?: string;
  quantity?: string;
  foodTiming?: string;
  instructions?: string;
}

export interface SafetyAlert {
  severity: "high" | "moderate" | "info";
  category: string;
  title: string;
  detail: string;
  source: string;
  recommendation: string;
}

export type PrescriptionStatus = "draft" | "approved" | "amended";

export interface Prescription {
  id: string;
  rxNumber: string;
  patientId: string;
  patientCode?: string;
  patientName?: string;
  patientAge?: number;
  patientGender?: string;
  patientMobile?: string;
  doctorUid: string;
  doctorName?: string;
  doctorQualifications?: string;
  doctorRegNumber?: string;
  appointmentId?: string;
  chiefComplaints?: string;
  symptoms?: string;
  medicalHistorySnapshot?: string;
  clinicalExamination?: string;
  vitals?: Vitals;
  diagnosis?: string;
  icd10Code?: string;
  medicines?: MedicineItem[];
  investigations?: string[];
  clinicalAdvice?: string;
  dietInstructions?: string;
  followUpDate?: string;
  doctorNotes?: string;
  status: PrescriptionStatus;
  version: number;
  parentPrescriptionId?: string;
  safetyAlerts?: SafetyAlert[];
  consultationSummary?: string;
  approvedAt?: string;
  approvedByUid?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PrescriptionRevision {
  id: string;
  prescriptionId: string;
  version: number;
  changeReason?: string;
  snapshotSummary?: string;
  changedByUid: string;
  changedByName?: string;
  createdAt?: unknown;
}

export interface DrugMaster {
  id: string;
  brandName: string;
  genericName: string;
  strength?: string;
  formulation?: string;
  dosageForm?: string;
  route?: string;
  defaultFrequency?: string;
  defaultDuration?: string;
  defaultTiming?: string;
  isActive: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DiagnosisMaster {
  id: string;
  name: string;
  icd10Code: string;
  category?: string;
  notes?: string;
  isActive: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PrescriptionTemplate {
  id: string;
  name: string;
  pageSize: "A4" | "A5";
  pageColor?: string;
  textColor?: string;
  accentColor?: string;
  fontFamily?: string;
  fontSize?: number;
  headerText?: string;
  footerText?: string;
  showVitals?: boolean;
  showDiagnosis?: boolean;
  showInvestigations?: boolean;
  isDefault?: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttachmentMeta {
  id: string;
  patientId: string;
  prescriptionId?: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  storageKey: string;
  uploadedByUid: string;
  uploadedByName?: string;
  createdAt?: unknown;
}

export interface FollowUp {
  id: string;
  patientId: string;
  patientName?: string;
  patientMobile?: string;
  prescriptionId?: string;
  rxNumber?: string;
  doctorUid: string;
  doctorName?: string;
  dueDate: string;
  reason?: string;
  status: "Scheduled" | "Completed" | "Missed" | "Cancelled";
  reminderChannel?: string;
  reminderStatus?: string;
  notes?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorName?: string;
  actorRole?: string;
  action: string;
  targetType: string;
  targetId?: string;
  summary?: string;
  createdAt?: unknown;
}

export interface AIStructuredConsultation {
  chiefComplaints: string;
  symptoms: string;
  patientReportedHistory: string;
  doctorObservedFindings: string;
  vitals?: Vitals;
  mentionedDiagnosis: string;
  mentionedIcd10: string;
  investigations: string[];
  clinicalAdvice: string;
  dietInstructions: string;
  followUpSuggestion: string;
  doctorNotes?: string;
  consultationSummary?: string;
  uncertainties: string[];
  draftMedicines: Array<{
    medicineName: string;
    genericName: string;
    strength: string;
    dosage: string;
    route: string;
    frequency: string;
    duration: string;
    quantity?: string;
    foodTiming: string;
    instructions: string;
  }>;
}

export interface AISafetyCheckResult {
  checkStatus: "completed" | "partial";
  disclaimer: string;
  alerts: SafetyAlert[];
}

export interface PatientConsultationSummary {
  patientId: string;
  executiveSummary: string;
  activeDiagnoses: string[];
  currentMedications: string[];
  keyVitalsTrend: string;
  clinicalAlertsAndFollowUps: string;
  visitTimeline: Array<{
    date: string;
    rxNumber: string;
    headline: string;
    outcomeOrPlan: string;
  }>;
  prescriptionCountSnapshot: number;
  updatedAt: string;
}
