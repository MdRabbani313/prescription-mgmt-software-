import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import express, { type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import { GoogleGenAI, Type } from "@google/genai";
import { getUploadDir, readDb, writeDb } from "./store.ts";
import type {
  AIStructuredConsultation,
  Appointment,
  DiagnosisMaster,
  DrugMaster,
  Patient,
  PatientConsultationSummary,
  Prescription,
  PrescriptionRevision,
  PrescriptionTemplate,
} from "../src/types";

const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");

function getConfiguredUsername(): string {
  return (process.env.ADMIN_USERNAME || "admin").trim();
}

function getConfiguredPassword(): string {
  return process.env.ADMIN_PASSWORD || "";
}

function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signToken(username: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: username,
      iat: Date.now(),
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    })
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

function verifyToken(token: string): { sub: string } | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(payload)
    .digest("base64url");
  if (!safeCompareStrings(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!parsed || typeof parsed.sub !== "string" || typeof parsed.exp !== "number") {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return { sub: parsed.sub };
  } catch {
    return null;
  }
}

interface AuthedRequest extends Request {
  username?: string;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Authentication required." });
    return;
  }
  const token = authHeader.slice(7).trim();
  const decoded = verifyToken(token);
  if (!decoded) {
    res.status(401).json({ error: "Invalid or expired session token." });
    return;
  }
  req.username = decoded.sub;
  next();
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured on the server.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

// Per-user rate limiter for AI endpoints
const aiRateMap = new Map<string, number[]>();
function rateLimitAi(req: AuthedRequest, res: Response, next: NextFunction) {
  const key = req.username ?? req.ip ?? "anon";
  const now = Date.now();
  const windowMs = 60_000;
  const timestamps = (aiRateMap.get(key) ?? []).filter((t) => now - t < windowMs);
  if (timestamps.length >= 25) {
    res.status(429).json({ error: "Rate limit exceeded. Please wait a moment." });
    return;
  }
  timestamps.push(now);
  aiRateMap.set(key, timestamps);
  next();
}

const ALLOWED_MIME_EXT: Record<string, string[]> = {
  "application/pdf": [".pdf"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "text/plain": [".txt"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
};

function verifyMagicBytes(mimeType: string, buf: Buffer): boolean {
  if (buf.length < 4) return mimeType === "text/plain";
  if (mimeType === "application/pdf") {
    return buf.subarray(0, 4).toString("ascii") === "%PDF";
  }
  if (mimeType === "image/png") {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mimeType === "image/jpeg") {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
    return buf[0] === 0x50 && buf[1] === 0x4b;
  }
  return mimeType === "text/plain";
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
}

async function structureConsultationWithGemini(
  ai: GoogleGenAI,
  params: {
    rawNotes: string;
    language?: string;
    todayIso?: string;
    patientContext?: {
      age?: number;
      gender?: string;
      allergies?: string[];
      existingConditions?: string;
    };
    drugsCatalog: DrugMaster[];
    diagnosesCatalog: DiagnosisMaster[];
  }
): Promise<AIStructuredConsultation> {
  const safeContext = {
    age: typeof params.patientContext?.age === "number" ? params.patientContext.age : undefined,
    gender:
      typeof params.patientContext?.gender === "string"
        ? params.patientContext.gender.slice(0, 20)
        : undefined,
    allergies: Array.isArray(params.patientContext?.allergies)
      ? params.patientContext.allergies.slice(0, 15)
      : [],
    existingConditions:
      typeof params.patientContext?.existingConditions === "string"
        ? params.patientContext.existingConditions.slice(0, 500)
        : "",
  };

  const today =
    typeof params.todayIso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.todayIso)
      ? params.todayIso
      : new Date().toISOString().slice(0, 10);

  const drugHints = params.drugsCatalog
    .filter((d) => d.isActive)
    .slice(0, 40)
    .map((d) => `${d.brandName} (${d.genericName} ${d.strength ?? ""})`)
    .join("; ");

  const dxHints = params.diagnosesCatalog
    .filter((d) => d.isActive)
    .slice(0, 30)
    .map((d) => `${d.name} [${d.icd10Code}]`)
    .join("; ");

  const systemInstruction = `You are a clinical documentation assistant for licensed doctors.
Your job is ONLY to structure the doctor's raw voice transcript or consultation notes into complete digital prescription fields.
STRICT RULES:
1. Never invent diagnoses, vitals, symptoms, examination findings, or medicines that the doctor did not mention.
2. Clearly distinguish patient-reported history/symptoms from doctor-observed clinical examination findings.
3. Extract any spoken/written vitals cleanly into vitals (bp e.g. "120/80", pulse e.g. "78", temp e.g. "99.4", weight e.g. "68", height e.g. "172", spo2 e.g. "98%"). Leave unmentioned vitals as empty strings.
4. Preserve clinical uncertainty (e.g., "rule out", "suspected", "possible") and list unclear points in uncertainties.
5. For draftMedicines, ONLY extract medicines explicitly dictated or written by the doctor. Match against the clinic Drug Master when clearly referring to a listed drug, filling genericName/strength/route if evident; if dose, frequency, duration, or timing is missing, leave that field empty string and note it in uncertainties.
6. If the doctor states a follow-up interval (e.g., "after 5 days", "in 2 weeks"), convert it into YYYY-MM-DD relative to today (${today}). Otherwise leave followUpSuggestion as "" or the exact phrasing if date cannot be computed.
7. Generate a crisp 1-2 sentence consultationSummary summarizing this encounter accurately without inventing facts.
8. Input may be English or Indian languages (Hindi, Hinglish, Marathi, Tamil, Telugu, Gujarati, Bengali, Kannada, Malayalam) — translate/normalize cleanly into clear English clinical documentation.`;

  const prompt = `Today's date: ${today}
Language hint: ${typeof params.language === "string" ? params.language.slice(0, 40) : "English / Mixed"}
De-identified patient context: ${JSON.stringify(safeContext)}
Clinic Drug Master reference: ${drugHints || "None"}
Clinic Diagnosis Master reference: ${dxHints || "None"}

Doctor's consultation speech / notes:
"""
${params.rawNotes.trim()}
"""`;

  const response = await ai.models.generateContent({
    model: "gemini-4-hydrogen",
    contents: prompt,
    config: {
      systemInstruction,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          chiefComplaints: { type: Type.STRING },
          symptoms: { type: Type.STRING },
          patientReportedHistory: { type: Type.STRING },
          doctorObservedFindings: { type: Type.STRING },
          vitals: {
            type: Type.OBJECT,
            properties: {
              bp: { type: Type.STRING },
              pulse: { type: Type.STRING },
              temp: { type: Type.STRING },
              weight: { type: Type.STRING },
              height: { type: Type.STRING },
              spo2: { type: Type.STRING },
            },
          },
          mentionedDiagnosis: { type: Type.STRING },
          mentionedIcd10: { type: Type.STRING },
          investigations: { type: Type.ARRAY, items: { type: Type.STRING } },
          clinicalAdvice: { type: Type.STRING },
          dietInstructions: { type: Type.STRING },
          followUpSuggestion: { type: Type.STRING },
          doctorNotes: { type: Type.STRING },
          consultationSummary: { type: Type.STRING },
          uncertainties: { type: Type.ARRAY, items: { type: Type.STRING } },
          draftMedicines: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                medicineName: { type: Type.STRING },
                genericName: { type: Type.STRING },
                strength: { type: Type.STRING },
                dosage: { type: Type.STRING },
                route: { type: Type.STRING },
                frequency: { type: Type.STRING },
                duration: { type: Type.STRING },
                quantity: { type: Type.STRING },
                foodTiming: { type: Type.STRING },
                instructions: { type: Type.STRING },
              },
            },
          },
        },
      },
    },
  });

  return JSON.parse((response.text ?? "{}").trim()) as AIStructuredConsultation;
}

export function createApiApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // ── Authentication Routes ────────────────────────────────────────────────
  app.get("/api/auth/status", (_req, res) => {
    const db = readDb();
    const envPassword = getConfiguredPassword();
    const needsSetup = !envPassword && !db.adminAuth;
    const defaultUsername = db.adminAuth?.username || getConfiguredUsername();
    res.json({ needsSetup, defaultUsername });
  });

  app.post("/api/auth/setup", (req, res) => {
    const db = readDb();
    const envPassword = getConfiguredPassword();
    if (envPassword || db.adminAuth) {
      res.status(403).json({ error: "Admin account is already configured." });
      return;
    }
    const username = String(req.body?.username ?? "").trim();
    const password = String(req.body?.password ?? "");
    if (!username || username.length > 64) {
      res.status(400).json({ error: "Please enter a valid username." });
      return;
    }
    if (password.length < 4 || password.length > 128) {
      res.status(400).json({ error: "Password must be between 4 and 128 characters." });
      return;
    }
    const salt = crypto.randomBytes(16).toString("hex");
    const passwordHash = hashPassword(password, salt);
    db.adminAuth = {
      username,
      salt,
      passwordHash,
      updatedAt: new Date().toISOString(),
    };
    writeDb(db);
    const token = signToken(username);
    res.json({ token, username });
  });

  app.post("/api/auth/login", (req, res) => {
    const db = readDb();
    const username = String(req.body?.username ?? "").trim();
    const password = String(req.body?.password ?? "");
    if (!username || !password) {
      res.status(400).json({ error: "Username and password are required." });
      return;
    }

    const envPassword = getConfiguredPassword();
    if (envPassword) {
      const expectedUser = getConfiguredUsername();
      if (
        safeCompareStrings(username, expectedUser) &&
        safeCompareStrings(password, envPassword)
      ) {
        const token = signToken(expectedUser);
        res.json({ token, username: expectedUser });
        return;
      }
      res.status(401).json({ error: "Invalid username or password." });
      return;
    }

    if (!db.adminAuth) {
      res.status(403).json({ error: "Admin password is not configured yet. Complete first-run setup." });
      return;
    }

    const candidateHash = hashPassword(password, db.adminAuth.salt);
    if (
      safeCompareStrings(username, db.adminAuth.username) &&
      safeCompareStrings(candidateHash, db.adminAuth.passwordHash)
    ) {
      const token = signToken(db.adminAuth.username);
      res.json({ token, username: db.adminAuth.username });
      return;
    }
    res.status(401).json({ error: "Invalid username or password." });
  });

  app.get("/api/auth/me", requireAuth, (req: AuthedRequest, res) => {
    res.json({ username: req.username });
  });

  // ── Clinic Data Bundle ───────────────────────────────────────────────────
  app.get("/api/clinic/bundle", requireAuth, (_req, res) => {
    const db = readDb();
    res.json({
      clinic: db.clinic,
      doctor: db.doctor,
      patients: db.patients,
      appointments: db.appointments,
      prescriptions: db.prescriptions,
      drugs: db.drugs,
      diagnoses: db.diagnoses,
      templates: db.templates,
      attachments: db.attachments,
      followUps: db.followUps,
      patientSummaries: db.patientSummaries ?? {},
    });
  });

  app.put("/api/clinic/settings", requireAuth, (req, res) => {
    const db = readDb();
    const { clinic, doctor } = req.body ?? {};
    const now = new Date().toISOString();
    if (clinic && typeof clinic === "object") {
      db.clinic = {
        ...db.clinic,
        name: String(clinic.name ?? db.clinic.name).slice(0, 160),
        address: String(clinic.address ?? db.clinic.address ?? "").slice(0, 400),
        phone: String(clinic.phone ?? db.clinic.phone ?? "").slice(0, 40),
        email: String(clinic.email ?? db.clinic.email ?? "").slice(0, 160),
        tagline: String(clinic.tagline ?? db.clinic.tagline ?? "").slice(0, 200),
        updatedAt: now,
      };
    }
    if (doctor && typeof doctor === "object") {
      db.doctor = {
        ...db.doctor,
        name: String(doctor.name ?? db.doctor.name).slice(0, 120),
        qualifications: String(doctor.qualifications ?? db.doctor.qualifications ?? "").slice(0, 160),
        registrationNumber: String(doctor.registrationNumber ?? db.doctor.registrationNumber ?? "").slice(0, 80),
        specialization: String(doctor.specialization ?? db.doctor.specialization ?? "").slice(0, 120),
        signatureText: String(doctor.signatureText ?? db.doctor.signatureText ?? "").slice(0, 120),
        updatedAt: now,
      };
    }
    writeDb(db);
    res.json({ clinic: db.clinic, doctor: db.doctor });
  });

  // ── Patients CRUD ────────────────────────────────────────────────────────
  app.post("/api/clinic/patients", requireAuth, (req, res) => {
    const db = readDb();
    const p = req.body ?? {};
    const fullName = String(p.fullName ?? "").trim();
    const mobile = String(p.mobile ?? "").trim();
    if (!fullName || !mobile) {
      res.status(400).json({ error: "Patient full name and mobile are required." });
      return;
    }
    const cleanMobile = mobile.replace(/\D/g, "");
    const dup = db.patients.find((x) => x.mobile.replace(/\D/g, "") === cleanMobile);
    if (dup) {
      res.status(409).json({
        error: `Duplicate patient: ${dup.fullName} (${dup.patientCode}) already uses this mobile number.`,
      });
      return;
    }
    const now = new Date().toISOString();
    const patient: Patient = {
      id: makeId("pat"),
      patientCode: `EVD-P-${Math.floor(10000 + Math.random() * 89999)}`,
      fullName,
      age: Number(p.age) || 0,
      dob: String(p.dob ?? ""),
      gender: (p.gender === "Female" || p.gender === "Other" ? p.gender : "Male"),
      mobile,
      email: String(p.email ?? ""),
      address: String(p.address ?? ""),
      bloodGroup: String(p.bloodGroup ?? ""),
      allergies: Array.isArray(p.allergies) ? p.allergies.slice(0, 20).map(String) : [],
      medicalHistory: String(p.medicalHistory ?? ""),
      existingConditions: String(p.existingConditions ?? ""),
      emergencyContact: String(p.emergencyContact ?? ""),
      createdBy: "admin",
      createdAt: now,
      updatedAt: now,
    };
    db.patients.unshift(patient);
    writeDb(db);
    res.json({ patient });
  });

  app.put("/api/clinic/patients/:id", requireAuth, (req, res) => {
    const db = readDb();
    const idx = db.patients.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: "Patient not found." });
      return;
    }
    const p = req.body ?? {};
    const existing = db.patients[idx];
    const updated: Patient = {
      ...existing,
      fullName: String(p.fullName ?? existing.fullName).trim(),
      age: Number(p.age ?? existing.age) || 0,
      dob: String(p.dob ?? existing.dob ?? ""),
      gender: p.gender === "Female" || p.gender === "Other" ? p.gender : "Male",
      mobile: String(p.mobile ?? existing.mobile).trim(),
      email: String(p.email ?? existing.email ?? ""),
      address: String(p.address ?? existing.address ?? ""),
      bloodGroup: String(p.bloodGroup ?? existing.bloodGroup ?? ""),
      allergies: Array.isArray(p.allergies) ? p.allergies.slice(0, 20).map(String) : existing.allergies,
      medicalHistory: String(p.medicalHistory ?? existing.medicalHistory ?? ""),
      existingConditions: String(p.existingConditions ?? existing.existingConditions ?? ""),
      emergencyContact: String(p.emergencyContact ?? existing.emergencyContact ?? ""),
      updatedAt: new Date().toISOString(),
    };
    db.patients[idx] = updated;
    writeDb(db);
    res.json({ patient: updated });
  });

  // ── Appointments CRUD ────────────────────────────────────────────────────
  app.post("/api/clinic/appointments", requireAuth, (req, res) => {
    const db = readDb();
    const a = req.body ?? {};
    const pat = db.patients.find((p) => p.id === a.patientId);
    if (!pat) {
      res.status(400).json({ error: "Valid patient required." });
      return;
    }
    const now = new Date().toISOString();
    const appt: Appointment = {
      id: makeId("appt"),
      patientId: pat.id,
      patientName: pat.fullName,
      patientCode: pat.patientCode,
      doctorUid: db.doctor.uid,
      doctorName: db.doctor.name,
      appointmentDate: String(a.appointmentDate ?? now.slice(0, 10)),
      appointmentTime: String(a.appointmentTime ?? "10:00"),
      consultationType: String(a.consultationType ?? "OPD Consultation"),
      reason: String(a.reason ?? ""),
      status: a.status ?? "Confirmed",
      prescriptionId: "",
      createdBy: "admin",
      createdAt: now,
      updatedAt: now,
    };
    db.appointments.unshift(appt);
    writeDb(db);
    res.json({ appointment: appt });
  });

  app.put("/api/clinic/appointments/:id", requireAuth, (req, res) => {
    const db = readDb();
    const idx = db.appointments.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: "Appointment not found." });
      return;
    }
    const existing = db.appointments[idx];
    const patch = req.body ?? {};
    const updated: Appointment = {
      ...existing,
      status: patch.status ?? existing.status,
      appointmentDate: patch.appointmentDate ?? existing.appointmentDate,
      appointmentTime: patch.appointmentTime ?? existing.appointmentTime,
      consultationType: patch.consultationType ?? existing.consultationType,
      reason: patch.reason ?? existing.reason,
      prescriptionId: patch.prescriptionId ?? existing.prescriptionId,
      updatedAt: new Date().toISOString(),
    };
    db.appointments[idx] = updated;
    writeDb(db);
    res.json({ appointment: updated });
  });

  // ── Prescriptions & Revisions ────────────────────────────────────────────
  app.post("/api/clinic/prescriptions", requireAuth, (req, res) => {
    const db = readDb();
    const { prescription: rx, mode, changeReason } = req.body ?? {};
    if (!rx || !rx.patientId) {
      res.status(400).json({ error: "Patient selection is required." });
      return;
    }
    const now = new Date().toISOString();
    const isExisting = Boolean(rx.id && mode !== "create_draft");
    let saved: Prescription;

    if (isExisting) {
      const idx = db.prescriptions.findIndex((item) => item.id === rx.id);
      if (idx === -1) {
        res.status(404).json({ error: "Prescription not found." });
        return;
      }
      const prev = db.prescriptions[idx];
      if ((prev.status === "approved" || prev.status === "amended") && mode !== "amend") {
        res.status(403).json({ error: "Approved prescriptions cannot be silently overwritten. Create an amendment." });
        return;
      }
      const nextVersion = mode === "amend" ? prev.version + 1 : prev.version;
      const nextStatus: Prescription["status"] =
        mode === "approve" ? "approved" : mode === "amend" ? "amended" : "draft";

      saved = {
        ...prev,
        ...rx,
        id: prev.id,
        rxNumber: prev.rxNumber,
        patientId: prev.patientId,
        status: nextStatus,
        version: nextVersion,
        approvedAt: nextStatus === "approved" || nextStatus === "amended" ? now : prev.approvedAt,
        approvedByUid: nextStatus === "approved" || nextStatus === "amended" ? db.doctor.uid : prev.approvedByUid,
        updatedAt: now,
      };
      db.prescriptions[idx] = saved;
    } else {
      const nextStatus: Prescription["status"] = mode === "approve" ? "approved" : "draft";
      const rxId = makeId("rx");
      const rxNumber = `RX-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 89999)}`;
      saved = {
        ...rx,
        id: rxId,
        rxNumber,
        doctorUid: db.doctor.uid,
        doctorName: db.doctor.name,
        doctorQualifications: db.doctor.qualifications,
        doctorRegNumber: db.doctor.registrationNumber,
        status: nextStatus,
        version: 1,
        approvedAt: nextStatus === "approved" ? now : "",
        approvedByUid: nextStatus === "approved" ? db.doctor.uid : "",
        createdBy: "admin",
        createdAt: now,
        updatedAt: now,
      };
      db.prescriptions.unshift(saved);
    }

    if (mode === "approve" || mode === "amend") {
      const rev: PrescriptionRevision = {
        id: makeId("rev"),
        prescriptionId: saved.id,
        version: saved.version,
        changeReason:
          String(changeReason ?? "").trim() ||
          (mode === "approve" ? "Initial doctor approval & digital signature" : "Clinical amendment"),
        snapshotSummary: JSON.stringify({
          diagnosis: saved.diagnosis,
          icd10Code: saved.icd10Code,
          medicinesCount: (saved.medicines ?? []).length,
          followUpDate: saved.followUpDate,
        }),
        changedByUid: db.doctor.uid,
        changedByName: db.doctor.name,
        createdAt: now,
      };
      db.revisions.unshift(rev);

      if (saved.appointmentId) {
        const aIdx = db.appointments.findIndex((a) => a.id === saved.appointmentId);
        if (aIdx !== -1) {
          db.appointments[aIdx] = {
            ...db.appointments[aIdx],
            status: "Completed",
            prescriptionId: saved.id,
            updatedAt: now,
          };
        }
      }

      if (saved.followUpDate && saved.followUpDate.trim()) {
        db.followUps.push({
          id: makeId("fu"),
          patientId: saved.patientId,
          patientName: saved.patientName ?? "",
          patientMobile: saved.patientMobile ?? "",
          prescriptionId: saved.id,
          rxNumber: saved.rxNumber,
          doctorUid: db.doctor.uid,
          doctorName: db.doctor.name,
          dueDate: saved.followUpDate.trim(),
          reason: saved.diagnosis ? `Follow-up for ${saved.diagnosis}` : "Clinical follow-up",
          status: "Scheduled",
          reminderChannel: "WhatsApp",
          reminderStatus: "Pending",
          notes: "",
          createdBy: "admin",
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    if (!saved.consultationSummary) {
      const medNames = (saved.medicines ?? []).map((m) => m.medicineName).filter(Boolean).slice(0, 4).join(", ");
      const parts = [
        saved.diagnosis ? `Diagnosis: ${saved.diagnosis}` : "",
        saved.chiefComplaints ? `Complaints: ${saved.chiefComplaints}` : "",
        medNames ? `Rx: ${medNames}` : "",
      ].filter(Boolean);
      saved.consultationSummary = parts.join(" · ");
    }

    if (db.patientSummaries && db.patientSummaries[saved.patientId]) {
      delete db.patientSummaries[saved.patientId];
    }

    writeDb(db);
    res.json({ prescription: saved });
  });

  app.get("/api/clinic/prescriptions/:id/revisions", requireAuth, (req, res) => {
    const db = readDb();
    const list = db.revisions
      .filter((r) => r.prescriptionId === req.params.id)
      .sort((a, b) => b.version - a.version);
    res.json({ revisions: list });
  });

  // ── Drug & Diagnosis Masters ─────────────────────────────────────────────
  app.post("/api/clinic/drugs", requireAuth, (req, res) => {
    const db = readDb();
    const d = req.body ?? {};
    const now = new Date().toISOString();
    const drug: DrugMaster = {
      id: makeId("drug"),
      brandName: String(d.brandName ?? "").trim(),
      genericName: String(d.genericName ?? "").trim(),
      strength: String(d.strength ?? ""),
      formulation: String(d.formulation ?? "Tablet"),
      dosageForm: String(d.dosageForm ?? "Tablet"),
      route: String(d.route ?? "Oral"),
      defaultFrequency: String(d.defaultFrequency ?? "1-0-1"),
      defaultDuration: String(d.defaultDuration ?? "5 days"),
      defaultTiming: String(d.defaultTiming ?? "After food"),
      isActive: d.isActive !== false,
      createdBy: "admin",
      createdAt: now,
      updatedAt: now,
    };
    db.drugs.unshift(drug);
    writeDb(db);
    res.json({ drug });
  });

  app.put("/api/clinic/drugs/:id", requireAuth, (req, res) => {
    const db = readDb();
    const idx = db.drugs.findIndex((x) => x.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: "Drug not found." });
      return;
    }
    const existing = db.drugs[idx];
    const d = req.body ?? {};
    db.drugs[idx] = {
      ...existing,
      ...d,
      id: existing.id,
      updatedAt: new Date().toISOString(),
    };
    writeDb(db);
    res.json({ drug: db.drugs[idx] });
  });

  app.post("/api/clinic/diagnoses", requireAuth, (req, res) => {
    const db = readDb();
    const dx = req.body ?? {};
    const now = new Date().toISOString();
    const item: DiagnosisMaster = {
      id: makeId("dx"),
      name: String(dx.name ?? "").trim(),
      icd10Code: String(dx.icd10Code ?? "").trim(),
      category: String(dx.category ?? ""),
      notes: String(dx.notes ?? ""),
      isActive: dx.isActive !== false,
      createdBy: "admin",
      createdAt: now,
      updatedAt: now,
    };
    db.diagnoses.unshift(item);
    writeDb(db);
    res.json({ diagnosis: item });
  });

  app.put("/api/clinic/diagnoses/:id", requireAuth, (req, res) => {
    const db = readDb();
    const idx = db.diagnoses.findIndex((x) => x.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: "Diagnosis not found." });
      return;
    }
    const existing = db.diagnoses[idx];
    db.diagnoses[idx] = {
      ...existing,
      ...(req.body ?? {}),
      id: existing.id,
      updatedAt: new Date().toISOString(),
    };
    writeDb(db);
    res.json({ diagnosis: db.diagnoses[idx] });
  });

  // ── Templates & Follow-ups ───────────────────────────────────────────────
  app.post("/api/clinic/templates", requireAuth, (req, res) => {
    const db = readDb();
    const t = req.body ?? {};
    const now = new Date().toISOString();
    const tpl: PrescriptionTemplate = {
      id: makeId("tpl"),
      name: String(t.name ?? "Custom Template"),
      pageSize: t.pageSize === "A5" ? "A5" : "A4",
      pageColor: String(t.pageColor ?? "#ffffff"),
      textColor: String(t.textColor ?? "#0f172a"),
      accentColor: String(t.accentColor ?? "#0f766e"),
      fontFamily: String(t.fontFamily ?? "Plus Jakarta Sans"),
      fontSize: Number(t.fontSize ?? 11),
      headerText: String(t.headerText ?? ""),
      footerText: String(t.footerText ?? ""),
      showVitals: t.showVitals !== false,
      showDiagnosis: t.showDiagnosis !== false,
      showInvestigations: t.showInvestigations !== false,
      isDefault: Boolean(t.isDefault),
      createdBy: "admin",
      createdAt: now,
      updatedAt: now,
    };
    db.templates.push(tpl);
    writeDb(db);
    res.json({ template: tpl });
  });

  app.put("/api/clinic/follow-ups/:id", requireAuth, (req, res) => {
    const db = readDb();
    const idx = db.followUps.findIndex((f) => f.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: "Follow-up not found." });
      return;
    }
    const existing = db.followUps[idx];
    db.followUps[idx] = {
      ...existing,
      ...(req.body ?? {}),
      id: existing.id,
      updatedAt: new Date().toISOString(),
    };
    writeDb(db);
    res.json({ followUp: db.followUps[idx] });
  });

  // ── AI Consultation Structuring, Voice Audio & Patient Summaries ─────────
  app.post("/api/ai/structure-consultation", requireAuth, rateLimitAi, async (req: AuthedRequest, res: Response) => {
    try {
      const { rawNotes, language, patientContext, todayIso } = req.body ?? {};
      if (typeof rawNotes !== "string" || rawNotes.trim().length < 3 || rawNotes.length > 8000) {
        res.status(400).json({ error: "Please provide valid consultation notes (3 to 8000 characters)." });
        return;
      }
      const ai = getGeminiClient();
      const db = readDb();
      const structured = await structureConsultationWithGemini(ai, {
        rawNotes,
        language,
        todayIso,
        patientContext,
        drugsCatalog: db.drugs,
        diagnosesCatalog: db.diagnoses,
      });
      res.json({ structured });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to structure consultation notes.";
      res.status(500).json({ error: message });
    }
  });

  app.post(
    "/api/ai/voice-to-prescription",
    requireAuth,
    rateLimitAi,
    audioUpload.single("audio"),
    async (req: AuthedRequest, res: Response) => {
      try {
        const file = req.file;
        if (!file || file.buffer.length === 0) {
          res.status(400).json({ error: "Audio recording is required." });
          return;
        }
        const rawMime = (file.mimetype || "audio/webm").split(";")[0].trim();
        if (!rawMime.startsWith("audio/") && rawMime !== "video/webm") {
          res.status(400).json({ error: "Unsupported audio recording format." });
          return;
        }
        const mimeType = rawMime === "video/webm" ? "audio/webm" : rawMime;
        const language = String(req.body?.language ?? "English / Mixed").slice(0, 40);
        const todayIso = String(req.body?.todayIso ?? "").slice(0, 10);
        let patientContext: {
          age?: number;
          gender?: string;
          allergies?: string[];
          existingConditions?: string;
        } = {};
        if (typeof req.body?.patientContext === "string") {
          try {
            patientContext = JSON.parse(req.body.patientContext);
          } catch {
            patientContext = {};
          }
        }

        const ai = getGeminiClient();
        const transcribeResponse = await ai.models.generateContent({
          model: "gemini-3.5-transcribe",
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: file.buffer.toString("base64"),
                },
              },
              {
                text: `Transcribe this doctor's OPD consultation audio accurately (${language}). Preserve medical terms, vitals, diagnoses, medicine names, dosages, frequencies, durations, and instructions.`,
              },
            ],
          },
        });

        const transcript = (transcribeResponse.text ?? "").trim();
        if (transcript.length < 3) {
          res.status(400).json({ error: "No clear speech was detected in the recording. Please speak closer to the microphone and try again." });
          return;
        }

        const db = readDb();
        const structured = await structureConsultationWithGemini(ai, {
          rawNotes: transcript,
          language,
          todayIso,
          patientContext,
          drugsCatalog: db.drugs,
          diagnosesCatalog: db.diagnoses,
        });

        res.json({ transcript, structured });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Voice-to-prescription processing failed.";
        res.status(500).json({ error: message });
      }
    }
  );

  app.post("/api/ai/patient-summary", requireAuth, rateLimitAi, async (req: AuthedRequest, res: Response) => {
    try {
      const patientId = String(req.body?.patientId ?? "").trim();
      const forceRefresh = Boolean(req.body?.forceRefresh);
      if (!patientId) {
        res.status(400).json({ error: "patientId is required." });
        return;
      }

      const db = readDb();
      const patient = db.patients.find((p) => p.id === patientId);
      if (!patient) {
        res.status(404).json({ error: "Patient not found." });
        return;
      }

      const patientRx = db.prescriptions
        .filter((rx) => rx.patientId === patientId)
        .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")));

      const cached = db.patientSummaries?.[patientId];
      if (!forceRefresh && cached && cached.prescriptionCountSnapshot === patientRx.length) {
        res.json({ summary: cached });
        return;
      }

      const now = new Date().toISOString();
      if (patientRx.length === 0) {
        const baseline: PatientConsultationSummary = {
          patientId,
          executiveSummary: `${patient.fullName} (${patient.age}y ${patient.gender}) has no recorded consultations yet.${
            patient.existingConditions ? ` Documented conditions: ${patient.existingConditions}.` : ""
          }${patient.allergies?.length ? ` Known allergies: ${patient.allergies.join(", ")}.` : ""}`,
          activeDiagnoses: [],
          currentMedications: [],
          keyVitalsTrend: "No consultation vitals recorded yet.",
          clinicalAlertsAndFollowUps: patient.allergies?.length
            ? `Documented allergies: ${patient.allergies.join(", ")}.`
            : "No alerts or pending follow-ups.",
          visitTimeline: [],
          prescriptionCountSnapshot: 0,
          updatedAt: now,
        };
        if (!db.patientSummaries) db.patientSummaries = {};
        db.patientSummaries[patientId] = baseline;
        writeDb(db);
        res.json({ summary: baseline });
        return;
      }

      const ai = getGeminiClient();
      const patientFollowUps = db.followUps.filter((f) => f.patientId === patientId);
      const compactVisits = patientRx.slice(0, 20).map((rx) => ({
        rxNumber: rx.rxNumber,
        date: String(rx.approvedAt || rx.updatedAt || rx.createdAt || "").slice(0, 10),
        status: rx.status,
        chiefComplaints: rx.chiefComplaints,
        symptoms: rx.symptoms,
        examination: rx.clinicalExamination,
        vitals: rx.vitals,
        diagnosis: rx.diagnosis,
        icd10Code: rx.icd10Code,
        medicines: (rx.medicines ?? []).map((m) =>
          [m.medicineName, m.strength, m.dosage, m.frequency, m.duration].filter(Boolean).join(" ")
        ),
        investigations: rx.investigations,
        advice: rx.clinicalAdvice,
        followUpDate: rx.followUpDate,
      }));

      const systemInstruction = `You are a clinical summarization assistant preparing an accurate longitudinal OPD chart summary for a physician.
RULES:
1. Summarize ONLY the facts present in the patient profile, consultations, and follow-ups. Never fabricate lab results, diagnoses, or medications.
2. Highlight allergies, chronic conditions, vitals changes across visits, active diagnoses, and current/most recent medications.
3. Keep executiveSummary concise (2-3 clear sentences) and visitTimeline crisp with one entry per consultation.`;

      const prompt = `De-identified patient baseline:
Age: ${patient.age}, Gender: ${patient.gender}, Blood Group: ${patient.bloodGroup || "Unknown"}
Allergies: ${(patient.allergies ?? []).join(", ") || "None documented"}
Existing Conditions: ${patient.existingConditions || "None"}
Medical History: ${patient.medicalHistory || "None"}
Scheduled/Recent Follow-ups: ${JSON.stringify(patientFollowUps.slice(0, 8))}

Consultations (newest first):
${JSON.stringify(compactVisits, null, 2)}`;

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              executiveSummary: { type: Type.STRING },
              activeDiagnoses: { type: Type.ARRAY, items: { type: Type.STRING } },
              currentMedications: { type: Type.ARRAY, items: { type: Type.STRING } },
              keyVitalsTrend: { type: Type.STRING },
              clinicalAlertsAndFollowUps: { type: Type.STRING },
              visitTimeline: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    date: { type: Type.STRING },
                    rxNumber: { type: Type.STRING },
                    headline: { type: Type.STRING },
                    outcomeOrPlan: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? "{}").trim()) as Omit<
        PatientConsultationSummary,
        "patientId" | "prescriptionCountSnapshot" | "updatedAt"
      >;

      const summary: PatientConsultationSummary = {
        patientId,
        executiveSummary: parsed.executiveSummary || "Consultation history available.",
        activeDiagnoses: Array.isArray(parsed.activeDiagnoses) ? parsed.activeDiagnoses : [],
        currentMedications: Array.isArray(parsed.currentMedications) ? parsed.currentMedications : [],
        keyVitalsTrend: parsed.keyVitalsTrend || "No vitals trends noted.",
        clinicalAlertsAndFollowUps: parsed.clinicalAlertsAndFollowUps || "None.",
        visitTimeline: Array.isArray(parsed.visitTimeline) ? parsed.visitTimeline : [],
        prescriptionCountSnapshot: patientRx.length,
        updatedAt: now,
      };

      if (!db.patientSummaries) db.patientSummaries = {};
      db.patientSummaries[patientId] = summary;
      writeDb(db);
      res.json({ summary });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to generate patient consultation summary.";
      res.status(500).json({ error: message });
    }
  });

  app.post("/api/ai/safety-check", requireAuth, rateLimitAi, async (req: AuthedRequest, res: Response) => {
    try {
      const { patientContext, diagnosis, medicines } = req.body ?? {};
      if (!Array.isArray(medicines) || medicines.length === 0) {
        res.status(400).json({ error: "Add at least one medicine before running safety checks." });
        return;
      }
      const ai = getGeminiClient();
      const safePayload = {
        age: typeof patientContext?.age === "number" ? patientContext.age : null,
        gender: typeof patientContext?.gender === "string" ? patientContext.gender.slice(0, 20) : null,
        weightKg: typeof patientContext?.weightKg === "string" ? patientContext.weightKg.slice(0, 20) : null,
        allergies: Array.isArray(patientContext?.allergies) ? patientContext.allergies.slice(0, 20) : [],
        existingConditions: typeof patientContext?.existingConditions === "string"
          ? patientContext.existingConditions.slice(0, 500)
          : "",
        diagnosis: typeof diagnosis === "string" ? diagnosis.slice(0, 300) : "",
        medicines: medicines.slice(0, 25).map((m: Record<string, unknown>) => ({
          medicineName: String(m.medicineName ?? "").slice(0, 120),
          genericName: String(m.genericName ?? "").slice(0, 120),
          strength: String(m.strength ?? "").slice(0, 60),
          dosage: String(m.dosage ?? "").slice(0, 60),
          route: String(m.route ?? "").slice(0, 40),
          frequency: String(m.frequency ?? "").slice(0, 60),
          duration: String(m.duration ?? "").slice(0, 60),
        })),
      };

      const systemInstruction = `You are a clinical pharmacology decision-support reviewer assisting a licensed physician.
STRICT RULES:
1. Check for documented allergy conflicts (including cross-reactivity).
2. Check for duplicate active ingredients or duplicate therapeutic classes.
3. Flag clinically important drug-drug interactions among the listed medicines.
4. Highlight unusual or potentially high/low doses, frequencies, or patient condition considerations.
5. NEVER claim a prescription is "guaranteed safe". If drug names are ambiguous or patient context is missing, state what could not be verified.
6. Every alert MUST state a concrete source/basis and severity ("high", "moderate", or "info").`;

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: `Evaluate this draft prescription for clinical safety verification:\n${JSON.stringify(safePayload, null, 2)}`,
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              checkStatus: { type: Type.STRING },
              disclaimer: { type: Type.STRING },
              alerts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    severity: { type: Type.STRING },
                    category: { type: Type.STRING },
                    title: { type: Type.STRING },
                    detail: { type: Type.STRING },
                    source: { type: Type.STRING },
                    recommendation: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? "{}").trim());
      res.json({ result: parsed });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to run clinical safety check.";
      res.status(500).json({ error: message });
    }
  });

  // ── Private Attachments ──────────────────────────────────────────────────
  app.post("/api/attachments/upload", requireAuth, upload.single("file"), (req: AuthedRequest, res: Response) => {
    try {
      const file = req.file;
      const patientId = String(req.body?.patientId ?? "").trim();
      const prescriptionId = String(req.body?.prescriptionId ?? "").trim();
      if (!file || !patientId) {
        res.status(400).json({ error: "File and patientId are required." });
        return;
      }
      const allowedExts = ALLOWED_MIME_EXT[file.mimetype];
      const ext = path.extname(file.originalname).toLowerCase();
      if (!allowedExts || !allowedExts.includes(ext)) {
        res.status(400).json({ error: "Unsupported file format. Allowed: PDF, JPG, PNG, DOCX, TXT." });
        return;
      }
      if (!verifyMagicBytes(file.mimetype, file.buffer)) {
        res.status(400).json({ error: "File signature does not match declared file type." });
        return;
      }
      const uploadDir = getUploadDir();
      const storageKey = `att_${crypto.randomUUID()}${ext}`;
      const targetPath = path.resolve(uploadDir, storageKey);
      if (!targetPath.startsWith(uploadDir + path.sep)) {
        res.status(400).json({ error: "Invalid storage path." });
        return;
      }
      fs.writeFileSync(targetPath, file.buffer);
      const safeOriginalName = path.basename(file.originalname).replace(/[^a-zA-Z0-9._ -]/g, "_").slice(0, 180);

      const db = readDb();
      const meta = {
        id: makeId("att"),
        patientId,
        prescriptionId,
        fileName: safeOriginalName || `attachment${ext}`,
        mimeType: file.mimetype,
        fileSize: file.size,
        storageKey,
        uploadedByUid: "admin",
        uploadedByName: db.doctor.name,
        createdAt: new Date().toISOString(),
      };
      db.attachments.unshift(meta);
      writeDb(db);
      res.json({ attachment: meta });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Upload failed.";
      res.status(500).json({ error: message });
    }
  });

  app.get("/api/attachments/:storageKey", requireAuth, (req: AuthedRequest, res: Response) => {
    const storageKey = String(req.params.storageKey ?? "").trim();
    if (!/^[a-zA-Z0-9_-]+\.[a-z0-9]{2,5}$/.test(storageKey)) {
      res.status(400).json({ error: "Invalid attachment key." });
      return;
    }
    const uploadDir = getUploadDir();
    const resolvedPath = path.resolve(uploadDir, storageKey);
    if (!resolvedPath.startsWith(uploadDir + path.sep) || !fs.existsSync(resolvedPath)) {
      res.status(404).json({ error: "Attachment not found." });
      return;
    }
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", `attachment; filename="${storageKey}"`);
    res.sendFile(resolvedPath);
  });

  app.delete("/api/attachments/:storageKey", requireAuth, (req: AuthedRequest, res: Response) => {
    const storageKey = String(req.params.storageKey ?? "").trim();
    if (!/^[a-zA-Z0-9_-]+\.[a-z0-9]{2,5}$/.test(storageKey)) {
      res.status(400).json({ error: "Invalid attachment key." });
      return;
    }
    const uploadDir = getUploadDir();
    const resolvedPath = path.resolve(uploadDir, storageKey);
    if (resolvedPath.startsWith(uploadDir + path.sep) && fs.existsSync(resolvedPath)) {
      fs.unlinkSync(resolvedPath);
    }
    const db = readDb();
    db.attachments = db.attachments.filter((a) => a.storageKey !== storageKey);
    writeDb(db);
    res.json({ deleted: true });
  });

  return app;
}
