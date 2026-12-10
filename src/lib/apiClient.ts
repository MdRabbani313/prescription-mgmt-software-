import type {
  AISafetyCheckResult,
  AIStructuredConsultation,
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
} from "../types";

// Strictly in-memory session token (never persisted to localStorage/sessionStorage)
let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number>>
) {
  const escape = (v: string | number) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [
    headers.map(escape).join(","),
    ...rows.map((r) => r.map(escape).join(",")),
  ].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

async function apiFetch<T>(
  url: string,
  init: RequestInit = {},
  requireToken = true
): Promise<T> {
  const headers = new Headers(init.headers ?? {});
  if (requireToken) {
    if (!authToken) {
      throw new Error("Authentication required.");
    }
    headers.set("Authorization", `Bearer ${authToken}`);
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(url, { ...init, headers });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof json?.error === "string" && json.error
        ? json.error
        : `Request failed (${res.status})`
    );
  }
  return json as T;
}

export interface ClinicBundle {
  clinic: Clinic;
  doctor: ClinicMember;
  patients: Patient[];
  appointments: Appointment[];
  prescriptions: Prescription[];
  drugs: DrugMaster[];
  diagnoses: DiagnosisMaster[];
  templates: PrescriptionTemplate[];
  attachments: AttachmentMeta[];
  followUps: FollowUp[];
  patientSummaries: Record<string, PatientConsultationSummary>;
}

export async function getAuthStatus(): Promise<{
  needsSetup: boolean;
  defaultUsername: string;
}> {
  return apiFetch("/api/auth/status", { method: "GET" }, false);
}

export async function setupAdmin(
  username: string,
  password: string
): Promise<{ token: string; username: string }> {
  return apiFetch(
    "/api/auth/setup",
    {
      method: "POST",
      body: JSON.stringify({ username, password }),
    },
    false
  );
}

export async function loginAdmin(
  username: string,
  password: string
): Promise<{ token: string; username: string }> {
  return apiFetch(
    "/api/auth/login",
    {
      method: "POST",
      body: JSON.stringify({ username, password }),
    },
    false
  );
}

export async function fetchClinicBundle(): Promise<ClinicBundle> {
  return apiFetch<ClinicBundle>("/api/clinic/bundle", { method: "GET" });
}

export async function updateClinicSettings(payload: {
  clinic?: Partial<Clinic>;
  doctor?: Partial<ClinicMember>;
}): Promise<{ clinic: Clinic; doctor: ClinicMember }> {
  return apiFetch("/api/clinic/settings", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function createPatient(
  data: Omit<Patient, "id" | "patientCode" | "createdBy" | "createdAt" | "updatedAt">
): Promise<Patient> {
  const res = await apiFetch<{ patient: Patient }>("/api/clinic/patients", {
    method: "POST",
    body: JSON.stringify(data),
  });
  return res.patient;
}

export async function updatePatient(
  id: string,
  data: Partial<Patient>
): Promise<Patient> {
  const res = await apiFetch<{ patient: Patient }>(
    `/api/clinic/patients/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      body: JSON.stringify(data),
    }
  );
  return res.patient;
}

export async function createAppointment(
  data: Omit<Appointment, "id" | "createdBy" | "createdAt" | "updatedAt">
): Promise<Appointment> {
  const res = await apiFetch<{ appointment: Appointment }>(
    "/api/clinic/appointments",
    {
      method: "POST",
      body: JSON.stringify(data),
    }
  );
  return res.appointment;
}

export async function updateAppointment(
  id: string,
  patch: Partial<Appointment>
): Promise<Appointment> {
  const res = await apiFetch<{ appointment: Appointment }>(
    `/api/clinic/appointments/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      body: JSON.stringify(patch),
    }
  );
  return res.appointment;
}

export async function savePrescription(
  prescription: Partial<Prescription>,
  options: {
    mode: "create_draft" | "update_draft" | "approve" | "amend";
    changeReason?: string;
  }
): Promise<Prescription> {
  const res = await apiFetch<{ prescription: Prescription }>(
    "/api/clinic/prescriptions",
    {
      method: "POST",
      body: JSON.stringify({
        prescription,
        mode: options.mode,
        changeReason: options.changeReason,
      }),
    }
  );
  return res.prescription;
}

export async function loadPrescriptionRevisions(
  prescriptionId: string
): Promise<PrescriptionRevision[]> {
  const res = await apiFetch<{ revisions: PrescriptionRevision[] }>(
    `/api/clinic/prescriptions/${encodeURIComponent(prescriptionId)}/revisions`,
    { method: "GET" }
  );
  return res.revisions;
}

export async function saveDrug(
  data: Omit<DrugMaster, "id" | "createdBy" | "createdAt" | "updatedAt">,
  existingId?: string
): Promise<DrugMaster> {
  if (existingId) {
    const res = await apiFetch<{ drug: DrugMaster }>(
      `/api/clinic/drugs/${encodeURIComponent(existingId)}`,
      {
        method: "PUT",
        body: JSON.stringify(data),
      }
    );
    return res.drug;
  }
  const res = await apiFetch<{ drug: DrugMaster }>("/api/clinic/drugs", {
    method: "POST",
    body: JSON.stringify(data),
  });
  return res.drug;
}

export async function saveDiagnosis(
  data: Omit<DiagnosisMaster, "id" | "createdBy" | "createdAt" | "updatedAt">,
  existingId?: string
): Promise<DiagnosisMaster> {
  if (existingId) {
    const res = await apiFetch<{ diagnosis: DiagnosisMaster }>(
      `/api/clinic/diagnoses/${encodeURIComponent(existingId)}`,
      {
        method: "PUT",
        body: JSON.stringify(data),
      }
    );
    return res.diagnosis;
  }
  const res = await apiFetch<{ diagnosis: DiagnosisMaster }>(
    "/api/clinic/diagnoses",
    {
      method: "POST",
      body: JSON.stringify(data),
    }
  );
  return res.diagnosis;
}

export async function createTemplate(
  data: Omit<PrescriptionTemplate, "id" | "createdBy" | "createdAt" | "updatedAt">
): Promise<PrescriptionTemplate> {
  const res = await apiFetch<{ template: PrescriptionTemplate }>(
    "/api/clinic/templates",
    {
      method: "POST",
      body: JSON.stringify(data),
    }
  );
  return res.template;
}

export async function updateFollowUp(
  id: string,
  patch: Partial<FollowUp>
): Promise<FollowUp> {
  const res = await apiFetch<{ followUp: FollowUp }>(
    `/api/clinic/follow-ups/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      body: JSON.stringify(patch),
    }
  );
  return res.followUp;
}

export async function uploadAttachment(
  file: File,
  patientId: string,
  prescriptionId = ""
): Promise<AttachmentMeta> {
  const formData = new FormData();
  formData.append("patientId", patientId);
  if (prescriptionId) {
    formData.append("prescriptionId", prescriptionId);
  }
  formData.append("file", file);

  const res = await apiFetch<{ attachment: AttachmentMeta }>(
    "/api/attachments/upload",
    {
      method: "POST",
      body: formData,
    }
  );
  return res.attachment;
}

export async function downloadAttachment(att: AttachmentMeta): Promise<void> {
  if (!authToken) {
    throw new Error("Authentication required.");
  }
  const res = await fetch(
    `/api/attachments/${encodeURIComponent(att.storageKey)}`,
    {
      headers: { Authorization: `Bearer ${authToken}` },
    }
  );
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    throw new Error(j.error || "Could not download file.");
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = att.fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export async function deleteAttachment(storageKey: string): Promise<void> {
  await apiFetch<{ deleted: boolean }>(
    `/api/attachments/${encodeURIComponent(storageKey)}`,
    { method: "DELETE" }
  );
}

export async function structureConsultationAi(payload: {
  rawNotes: string;
  language: string;
  todayIso?: string;
  patientContext: {
    age?: number;
    gender?: string;
    allergies?: string[];
    existingConditions?: string;
  };
}): Promise<AIStructuredConsultation> {
  const res = await apiFetch<{ structured: AIStructuredConsultation }>(
    "/api/ai/structure-consultation",
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
  return res.structured;
}

export async function voiceToPrescriptionAi(
  audioBlob: Blob,
  payload: {
    language: string;
    todayIso?: string;
    patientContext: {
      age?: number;
      gender?: string;
      allergies?: string[];
      existingConditions?: string;
    };
  }
): Promise<{ transcript: string; structured: AIStructuredConsultation }> {
  const formData = new FormData();
  const ext = audioBlob.type.includes("mp4")
    ? "m4a"
    : audioBlob.type.includes("ogg")
    ? "ogg"
    : "webm";
  formData.append("audio", audioBlob, `consultation.${ext}`);
  formData.append("language", payload.language);
  if (payload.todayIso) {
    formData.append("todayIso", payload.todayIso);
  }
  formData.append("patientContext", JSON.stringify(payload.patientContext));

  return apiFetch<{ transcript: string; structured: AIStructuredConsultation }>(
    "/api/ai/voice-to-prescription",
    {
      method: "POST",
      body: formData,
    }
  );
}

export async function generatePatientSummaryAi(
  patientId: string,
  forceRefresh = false
): Promise<PatientConsultationSummary> {
  const res = await apiFetch<{ summary: PatientConsultationSummary }>(
    "/api/ai/patient-summary",
    {
      method: "POST",
      body: JSON.stringify({ patientId, forceRefresh }),
    }
  );
  return res.summary;
}

export async function runSafetyCheckAi(payload: {
  patientContext: {
    age?: number;
    gender?: string;
    weightKg?: string;
    allergies?: string[];
    existingConditions?: string;
  };
  diagnosis: string;
  medicines: unknown[];
}): Promise<AISafetyCheckResult> {
  const res = await apiFetch<{ result: AISafetyCheckResult }>(
    "/api/ai/safety-check",
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
  return res.result;
}
