import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type {
  Appointment,
  AttachmentMeta,
  Clinic,
  ClinicMember,
  DiagnosisMaster,
  DrugMaster,
  FollowUp,
  Patient,
  PatientConsultationSummary,
  Prescription,
  PrescriptionRevision,
  PrescriptionTemplate,
} from "../src/types";

export interface AdminAuthRecord {
  username: string;
  salt: string;
  passwordHash: string;
  updatedAt: string;
}

export interface ClinicDb {
  adminAuth: AdminAuthRecord | null;
  clinic: Clinic;
  doctor: ClinicMember;
  patients: Patient[];
  appointments: Appointment[];
  prescriptions: Prescription[];
  revisions: PrescriptionRevision[];
  drugs: DrugMaster[];
  diagnoses: DiagnosisMaster[];
  templates: PrescriptionTemplate[];
  attachments: AttachmentMeta[];
  followUps: FollowUp[];
  patientSummaries: Record<string, PatientConsultationSummary>;
}

export function getDataDir(): string {
  if (process.env.DATA_DIR) {
    return path.resolve(process.env.DATA_DIR);
  }
  if (process.env.VERCEL) {
    return path.resolve("/tmp", "evd_rx_data");
  }
  return path.resolve(process.cwd(), "data");
}

export function getUploadDir(): string {
  const dir = path.join(getDataDir(), "private_uploads");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getDbFilePath(): string {
  const dir = getDataDir();
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, "clinic_db.json");
}

function createInitialDb(): ClinicDb {
  const now = new Date().toISOString();
  const makeId = (prefix: string) =>
    `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;

  const starterDrugs: DrugMaster[] = [
    { id: makeId("drug"), brandName: "Dolo 650", genericName: "Paracetamol", strength: "650 mg", formulation: "Tablet", dosageForm: "Tablet", route: "Oral", defaultFrequency: "1-0-1 (SOS)", defaultDuration: "3 days", defaultTiming: "After food", isActive: true, createdBy: "admin", createdAt: now, updatedAt: now },
    { id: makeId("drug"), brandName: "Augmentin 625 Duo", genericName: "Amoxicillin + Clavulanic Acid", strength: "500mg + 125mg", formulation: "Tablet", dosageForm: "Tablet", route: "Oral", defaultFrequency: "1-0-1", defaultDuration: "5 days", defaultTiming: "After food", isActive: true, createdBy: "admin", createdAt: now, updatedAt: now },
    { id: makeId("drug"), brandName: "Azithral 500", genericName: "Azithromycin", strength: "500 mg", formulation: "Tablet", dosageForm: "Tablet", route: "Oral", defaultFrequency: "1-0-0", defaultDuration: "3 days", defaultTiming: "Before food", isActive: true, createdBy: "admin", createdAt: now, updatedAt: now },
    { id: makeId("drug"), brandName: "Pan-D", genericName: "Pantoprazole + Domperidone", strength: "40mg + 30mg", formulation: "Capsule SR", dosageForm: "Capsule", route: "Oral", defaultFrequency: "1-0-0", defaultDuration: "7 days", defaultTiming: "Before breakfast", isActive: true, createdBy: "admin", createdAt: now, updatedAt: now },
    { id: makeId("drug"), brandName: "Cetzine 10", genericName: "Cetirizine", strength: "10 mg", formulation: "Tablet", dosageForm: "Tablet", route: "Oral", defaultFrequency: "0-0-1", defaultDuration: "5 days", defaultTiming: "After food", isActive: true, createdBy: "admin", createdAt: now, updatedAt: now },
    { id: makeId("drug"), brandName: "Glycomet-GP 1", genericName: "Metformin + Glimepiride", strength: "500mg + 1mg", formulation: "Tablet SR", dosageForm: "Tablet", route: "Oral", defaultFrequency: "1-0-0", defaultDuration: "30 days", defaultTiming: "Before breakfast", isActive: true, createdBy: "admin", createdAt: now, updatedAt: now },
    { id: makeId("drug"), brandName: "Amlokind 5", genericName: "Amlodipine", strength: "5 mg", formulation: "Tablet", dosageForm: "Tablet", route: "Oral", defaultFrequency: "1-0-0", defaultDuration: "30 days", defaultTiming: "After food", isActive: true, createdBy: "admin", createdAt: now, updatedAt: now },
    { id: makeId("drug"), brandName: "Brufen 400", genericName: "Ibuprofen", strength: "400 mg", formulation: "Tablet", dosageForm: "Tablet", route: "Oral", defaultFrequency: "1-0-1", defaultDuration: "3 days", defaultTiming: "After food", isActive: true, createdBy: "admin", createdAt: now, updatedAt: now },
  ];

  const starterDiagnoses: DiagnosisMaster[] = [
    { id: makeId("dx"), name: "Acute Upper Respiratory Tract Infection", icd10Code: "J06.9", category: "Respiratory", notes: "Viral or bacterial URI", isActive: true, createdBy: "admin", createdAt: now, updatedAt: now },
    { id: makeId("dx"), name: "Essential (Primary) Hypertension", icd10Code: "I10", category: "Cardiovascular", notes: "Monitor BP regularly", isActive: true, createdBy: "admin", createdAt: now, updatedAt: now },
    { id: makeId("dx"), name: "Type 2 Diabetes Mellitus without complications", icd10Code: "E11.9", category: "Endocrine", notes: "Fasting & PPBS monitoring", isActive: true, createdBy: "admin", createdAt: now, updatedAt: now },
    { id: makeId("dx"), name: "Gastritis, unspecified / Acid Peptic Disease", icd10Code: "K29.7", category: "Gastrointestinal", notes: "Dietary & PPI management", isActive: true, createdBy: "admin", createdAt: now, updatedAt: now },
    { id: makeId("dx"), name: "Fever of unknown origin", icd10Code: "R50.9", category: "General", notes: "Evaluate if persistent > 3 days", isActive: true, createdBy: "admin", createdAt: now, updatedAt: now },
    { id: makeId("dx"), name: "Allergic Rhinitis, unspecified", icd10Code: "J30.9", category: "ENT / Allergy", notes: "Avoid triggers", isActive: true, createdBy: "admin", createdAt: now, updatedAt: now },
    { id: makeId("dx"), name: "Bronchial Asthma, unspecified", icd10Code: "J45.9", category: "Respiratory", notes: "Inhaler technique counseling", isActive: true, createdBy: "admin", createdAt: now, updatedAt: now },
  ];

  const starterTemplates: PrescriptionTemplate[] = [
    {
      id: makeId("tpl"),
      name: "Clinical Standard A4",
      pageSize: "A4",
      pageColor: "#ffffff",
      textColor: "#0f172a",
      accentColor: "#0f766e",
      fontFamily: "Plus Jakarta Sans",
      fontSize: 11,
      headerText: "OPD Digital Prescription",
      footerText: "Valid for 30 days unless specified. Bring previous records on follow-up.",
      showVitals: true,
      showDiagnosis: true,
      showInvestigations: true,
      isDefault: true,
      createdBy: "admin",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: makeId("tpl"),
      name: "Compact A5 Slip",
      pageSize: "A5",
      pageColor: "#ffffff",
      textColor: "#0f172a",
      accentColor: "#0284c7",
      fontFamily: "Public Sans",
      fontSize: 10,
      headerText: "OPD Consultation Slip",
      footerText: "In case of emergency, visit nearest casualty department.",
      showVitals: true,
      showDiagnosis: true,
      showInvestigations: true,
      isDefault: false,
      createdBy: "admin",
      createdAt: now,
      updatedAt: now,
    },
  ];

  return {
    adminAuth: null,
    clinic: {
      id: "default_clinic",
      name: "EVD Medical Clinic",
      address: "104 Medical Plaza, Sector 14, Bengaluru",
      phone: "+91 98450 11223",
      email: "clinic@evdtechnology.com",
      tagline: "Outpatient Consultation & Digital Prescription Unit",
      registrationPrefix: "EVD",
      ownerUid: "admin",
      createdAt: now,
      updatedAt: now,
    },
    doctor: {
      uid: "admin",
      name: "Dr. Clinic Physician",
      email: "clinic@evdtechnology.com",
      role: "super_admin",
      qualifications: "MBBS, MD (General Medicine)",
      registrationNumber: "REG-2026-001",
      specialization: "General & Internal Medicine",
      phone: "+91 98450 11223",
      signatureText: "Dr. Clinic Physician",
      isActive: true,
      createdAt: now,
      updatedAt: now,
    },
    patients: [],
    appointments: [],
    prescriptions: [],
    revisions: [],
    drugs: starterDrugs,
    diagnoses: starterDiagnoses,
    templates: starterTemplates,
    attachments: [],
    followUps: [],
    patientSummaries: {},
  };
}

let memoryFallback: ClinicDb | null = null;

export function readDb(): ClinicDb {
  const filePath = getDbFilePath();
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, "utf8");
      const parsed = JSON.parse(raw) as ClinicDb;
      if (!parsed.patientSummaries) {
        parsed.patientSummaries = {};
      }
      memoryFallback = parsed;
      return parsed;
    }
  } catch {
    if (memoryFallback) return memoryFallback;
  }
  const initial = memoryFallback ?? createInitialDb();
  writeDb(initial);
  return initial;
}

export function writeDb(db: ClinicDb): void {
  memoryFallback = db;
  try {
    const filePath = getDbFilePath();
    fs.writeFileSync(filePath, JSON.stringify(db, null, 2), "utf8");
  } catch {
    // Keep memoryFallback if filesystem is read-only
  }
}
