import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileText,
  History,
  Mic,
  MicOff,
  Plus,
  Printer,
  Share2,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  deleteAttachment,
  downloadAttachment,
  loadPrescriptionRevisions,
  newId,
  runSafetyCheckAi,
  savePrescription,
  structureConsultationAi,
  uploadAttachment,
} from "../lib/apiClient";
import type {
  AISafetyCheckResult,
  AIStructuredConsultation,
  Appointment,
  AttachmentMeta,
  Clinic,
  ClinicMember,
  DiagnosisMaster,
  DrugMaster,
  MedicineItem,
  Patient,
  Prescription,
  PrescriptionRevision,
  SafetyAlert,
  Vitals,
} from "../types";

interface PrescriptionEditorViewProps {
  clinic: Clinic;
  member: ClinicMember;
  patients: Patient[];
  drugs: DrugMaster[];
  diagnoses: DiagnosisMaster[];
  attachments: AttachmentMeta[];
  initialPrescription: Prescription | null;
  initialPatient: Patient | null;
  initialAppointment: Appointment | null;
  onSaved: (rx: Prescription) => Promise<void>;
  onOpenPrintPreview: (rx: Prescription) => void;
  notify: (type: "success" | "error" | "info", message: string) => void;
}

const SPEECH_LANGUAGES = [
  { label: "English (India)", code: "en-IN" },
  { label: "Hindi (हिन्दी)", code: "hi-IN" },
  { label: "Marathi (मराठी)", code: "mr-IN" },
  { label: "Tamil (தமிழ்)", code: "ta-IN" },
  { label: "Telugu (తెలుగు)", code: "te-IN" },
  { label: "Gujarati (ગુજરાતી)", code: "gu-IN" },
  { label: "Bengali (বাংলা)", code: "bn-IN" },
  { label: "Kannada (ಕನ್ನಡ)", code: "kn-IN" },
  { label: "Malayalam (മലയാളം)", code: "ml-IN" },
];

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function emptyMedicine(): MedicineItem {
  return {
    id: newId("med"),
    medicineName: "",
    genericName: "",
    brand: "",
    strength: "",
    dosage: "1 tab",
    route: "Oral",
    frequency: "1-0-1",
    duration: "5 days",
    quantity: "",
    foodTiming: "After food",
    instructions: "",
  };
}

export function PrescriptionEditorView({
  clinic,
  member,
  patients,
  drugs,
  diagnoses,
  attachments,
  initialPrescription,
  initialPatient,
  initialAppointment,
  onSaved,
  onOpenPrintPreview,
  notify,
}: PrescriptionEditorViewProps) {
  const canPrescribe = member.role === "super_admin" || member.role === "doctor";

  const [rxId, setRxId] = useState<string | undefined>(initialPrescription?.id);
  const [rxNumber, setRxNumber] = useState<string>(initialPrescription?.rxNumber ?? "");
  const [status, setStatus] = useState<Prescription["status"]>(initialPrescription?.status ?? "draft");
  const [version, setVersion] = useState<number>(initialPrescription?.version ?? 1);
  const [approvedAt, setApprovedAt] = useState<string>(initialPrescription?.approvedAt ?? "");
  const [approvedByUid, setApprovedByUid] = useState<string>(initialPrescription?.approvedByUid ?? "");

  const [selectedPatientId, setSelectedPatientId] = useState<string>(
    initialPrescription?.patientId ?? initialAppointment?.patientId ?? initialPatient?.id ?? patients[0]?.id ?? ""
  );
  const selectedPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) ?? null,
    [patients, selectedPatientId]
  );

  // Clinical Sections
  const [chiefComplaints, setChiefComplaints] = useState(
    initialPrescription?.chiefComplaints ?? initialAppointment?.reason ?? ""
  );
  const [symptoms, setSymptoms] = useState(initialPrescription?.symptoms ?? "");
  const [medicalHistorySnapshot, setMedicalHistorySnapshot] = useState(
    initialPrescription?.medicalHistorySnapshot ?? ""
  );
  const [clinicalExamination, setClinicalExamination] = useState(
    initialPrescription?.clinicalExamination ?? ""
  );
  const [vitals, setVitals] = useState<Vitals>(
    initialPrescription?.vitals ?? { bp: "", pulse: "", temp: "", weight: "", height: "", spo2: "" }
  );
  const [diagnosis, setDiagnosis] = useState(initialPrescription?.diagnosis ?? "");
  const [icd10Code, setIcd10Code] = useState(initialPrescription?.icd10Code ?? "");
  const [medicines, setMedicines] = useState<MedicineItem[]>(
    initialPrescription?.medicines && initialPrescription.medicines.length > 0
      ? initialPrescription.medicines
      : [emptyMedicine()]
  );
  const [investigationsText, setInvestigationsText] = useState(
    (initialPrescription?.investigations ?? []).join(", ")
  );
  const [clinicalAdvice, setClinicalAdvice] = useState(initialPrescription?.clinicalAdvice ?? "");
  const [dietInstructions, setDietInstructions] = useState(initialPrescription?.dietInstructions ?? "");
  const [followUpDate, setFollowUpDate] = useState(initialPrescription?.followUpDate ?? "");
  const [doctorNotes, setDoctorNotes] = useState(initialPrescription?.doctorNotes ?? "");

  // Autocomplete UI state
  const [activeDrugRow, setActiveDrugRow] = useState<string | null>(null);
  const [showDiagnosisList, setShowDiagnosisList] = useState(false);

  // Voice & AI Consultation Assistant
  const [speechLang, setSpeechLang] = useState("en-IN");
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const [rawDictation, setRawDictation] = useState("");
  const [aiStructuring, setAiStructuring] = useState(false);
  const [aiDraft, setAiDraft] = useState<AIStructuredConsultation | null>(null);

  // AI Clinical Safety Check
  const [safetyChecking, setSafetyChecking] = useState(false);
  const [safetyResult, setSafetyResult] = useState<AISafetyCheckResult | null>(
    initialPrescription?.safetyAlerts?.length
      ? {
          checkStatus: "completed",
          disclaimer: "Previously recorded clinical verification alerts.",
          alerts: initialPrescription.safetyAlerts,
        }
      : null
  );

  // Amendments, Revisions & Attachments
  const [saving, setSaving] = useState(false);
  const [isAmending, setIsAmending] = useState(false);
  const [amendReason, setAmendReason] = useState("");
  const [revisions, setRevisions] = useState<PrescriptionRevision[]>([]);
  const [showRevisionsModal, setShowRevisionsModal] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Sync medical history snapshot when selecting a new patient on fresh draft
  useEffect(() => {
    if (!initialPrescription && selectedPatient) {
      const parts = [
        selectedPatient.existingConditions ? `Conditions: ${selectedPatient.existingConditions}` : "",
        selectedPatient.medicalHistory ? `History: ${selectedPatient.medicalHistory}` : "",
      ].filter(Boolean);
      setMedicalHistorySnapshot(parts.join(" | "));
    }
  }, [selectedPatient, initialPrescription]);

  // Cleanup speech recognition on unmount
  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const isLocked = (status === "approved" || status === "amended") && !isAmending;

  const activeDrugs = useMemo(() => drugs.filter((d) => d.isActive), [drugs]);
  const activeDiagnoses = useMemo(() => diagnoses.filter((d) => d.isActive), [diagnoses]);

  const matchingDiagnoses = useMemo(() => {
    const q = diagnosis.trim().toLowerCase();
    if (!q) return activeDiagnoses.slice(0, 8);
    return activeDiagnoses
      .filter((d) => d.name.toLowerCase().includes(q) || d.icd10Code.toLowerCase().includes(q))
      .slice(0, 8);
  }, [diagnosis, activeDiagnoses]);

  const rxAttachments = useMemo(() => {
    if (!selectedPatient) return [];
    return attachments.filter(
      (a) => a.patientId === selectedPatient.id && (!rxId || !a.prescriptionId || a.prescriptionId === rxId)
    );
  }, [attachments, selectedPatient, rxId]);

  const toggleVoiceDictation = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      notify("info", "Speech recognition is not supported in this browser. Type notes directly below.");
      return;
    }

    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = speechLang;

    rec.onresult = (event) => {
      let finalChunk = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          finalChunk += `${res[0].transcript} `;
        }
      }
      if (finalChunk.trim()) {
        setRawDictation((prev) => (prev ? `${prev.trim()} ${finalChunk.trim()}` : finalChunk.trim()));
      }
    };

    rec.onerror = (ev) => {
      setIsListening(false);
      notify("error", `Voice capture stopped (${ev.error}). You can continue typing manually.`);
    };
    rec.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = rec;
    rec.start();
    setIsListening(true);
  };

  const handleStructureWithAi = async () => {
    if (rawDictation.trim().length < 5) {
      notify("error", "Enter or dictate consultation notes before running AI structuring.");
      return;
    }
    setAiStructuring(true);
    try {
      const structured = await structureConsultationAi({
        rawNotes: rawDictation,
        language: SPEECH_LANGUAGES.find((l) => l.code === speechLang)?.label ?? speechLang,
        patientContext: {
          age: selectedPatient?.age,
          gender: selectedPatient?.gender,
          allergies: selectedPatient?.allergies ?? [],
          existingConditions: selectedPatient?.existingConditions ?? "",
        },
      });
      setAiDraft(structured);
      notify("success", "AI structured draft ready for your clinical review.");
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Could not structure consultation.");
    } finally {
      setAiStructuring(false);
    }
  };

  const acceptAiClinicalSections = () => {
    if (!aiDraft) return;
    if (aiDraft.chiefComplaints) setChiefComplaints(aiDraft.chiefComplaints);
    const combinedSymptoms = [
      aiDraft.symptoms,
      aiDraft.patientReportedHistory ? `Patient-reported history: ${aiDraft.patientReportedHistory}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    if (combinedSymptoms) setSymptoms(combinedSymptoms);
    if (aiDraft.doctorObservedFindings) setClinicalExamination(aiDraft.doctorObservedFindings);
    if (aiDraft.mentionedDiagnosis) setDiagnosis(aiDraft.mentionedDiagnosis);
    if (aiDraft.mentionedIcd10) setIcd10Code(aiDraft.mentionedIcd10);
    if (aiDraft.investigations?.length) {
      setInvestigationsText(aiDraft.investigations.join(", "));
    }
    if (aiDraft.clinicalAdvice) setClinicalAdvice(aiDraft.clinicalAdvice);
    if (aiDraft.dietInstructions) setDietInstructions(aiDraft.dietInstructions);
    if (aiDraft.followUpSuggestion && /^\d{4}-\d{2}-\d{2}$/.test(aiDraft.followUpSuggestion)) {
      setFollowUpDate(aiDraft.followUpSuggestion);
    }
    notify("success", "Accepted structured clinical fields into editor.");
  };

  const acceptAiMedicine = (m: AIStructuredConsultation["draftMedicines"][number], index: number) => {
    const newMed: MedicineItem = {
      id: newId("med"),
      medicineName: m.medicineName || "",
      genericName: m.genericName || "",
      brand: m.medicineName || "",
      strength: m.strength || "",
      dosage: m.dosage || "",
      route: m.route || "Oral",
      frequency: m.frequency || "",
      duration: m.duration || "",
      quantity: "",
      foodTiming: m.foodTiming || "",
      instructions: m.instructions || "",
    };
    setMedicines((prev) => {
      const cleaned = prev.length === 1 && !prev[0].medicineName.trim() ? [] : prev;
      return [...cleaned, newMed];
    });
    if (aiDraft) {
      setAiDraft({
        ...aiDraft,
        draftMedicines: aiDraft.draftMedicines.filter((_, idx) => idx !== index),
      });
    }
  };

  const handleRunSafetyCheck = async () => {
    const validMeds = medicines.filter((m) => m.medicineName.trim().length > 0);
    if (validMeds.length === 0) {
      notify("error", "Add at least one medicine before running clinical safety checks.");
      return;
    }
    setSafetyChecking(true);
    try {
      const result = await runSafetyCheckAi({
        patientContext: {
          age: selectedPatient?.age,
          gender: selectedPatient?.gender,
          weightKg: vitals.weight,
          allergies: selectedPatient?.allergies ?? [],
          existingConditions: selectedPatient?.existingConditions ?? "",
        },
        diagnosis,
        medicines: validMeds,
      });
      setSafetyResult(result);
      notify("info", "Clinical safety review complete. Please verify every alert.");
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Could not run safety verification.");
    } finally {
      setSafetyChecking(false);
    }
  };

  const updateMedicineField = (id: string, field: keyof MedicineItem, value: string) => {
    setMedicines((prev) => prev.map((m) => (m.id === id ? { ...m, [field]: value } : m)));
  };

  const selectDrugFromMaster = (rowId: string, drug: DrugMaster) => {
    setMedicines((prev) =>
      prev.map((m) =>
        m.id === rowId
          ? {
              ...m,
              medicineName: drug.brandName,
              genericName: drug.genericName,
              brand: drug.brandName,
              strength: drug.strength ?? "",
              dosage: drug.dosageForm ? `1 ${drug.dosageForm.toLowerCase()}` : m.dosage,
              route: drug.route || "Oral",
              frequency: drug.defaultFrequency || m.frequency,
              duration: drug.defaultDuration || m.duration,
              foodTiming: drug.defaultTiming || m.foodTiming,
            }
          : m
      )
    );
    setActiveDrugRow(null);
  };

  const duplicateMedicineRow = (med: MedicineItem) => {
    setMedicines((prev) => [...prev, { ...med, id: newId("med") }]);
  };

  const removeMedicineRow = (id: string) => {
    setMedicines((prev) => {
      const next = prev.filter((m) => m.id !== id);
      return next.length > 0 ? next : [emptyMedicine()];
    });
  };

  const buildPayload = () => {
    const cleanMeds = medicines.filter((m) => m.medicineName.trim().length > 0);
    const investigations = investigationsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20);
    return {
      id: rxId,
      rxNumber,
      version,
      patientId: selectedPatient?.id ?? "",
      patientCode: selectedPatient?.patientCode ?? "",
      patientName: selectedPatient?.fullName ?? "",
      patientAge: selectedPatient?.age ?? 0,
      patientGender: selectedPatient?.gender ?? "",
      patientMobile: selectedPatient?.mobile ?? "",
      doctorUid: initialPrescription?.doctorUid ?? member.uid,
      doctorName: initialPrescription?.doctorName ?? member.name,
      doctorQualifications: initialPrescription?.doctorQualifications ?? member.qualifications ?? "",
      doctorRegNumber: initialPrescription?.doctorRegNumber ?? member.registrationNumber ?? "",
      appointmentId: initialPrescription?.appointmentId ?? initialAppointment?.id ?? "",
      chiefComplaints,
      symptoms,
      medicalHistorySnapshot,
      clinicalExamination,
      vitals,
      diagnosis,
      icd10Code,
      medicines: cleanMeds,
      investigations,
      clinicalAdvice,
      dietInstructions,
      followUpDate,
      doctorNotes,
      status,
      safetyAlerts: safetyResult?.alerts ?? [],
      approvedAt,
      approvedByUid,
    };
  };

  const handlePersist = async (
    mode: "create_draft" | "update_draft" | "approve" | "amend",
    changeReason?: string
  ) => {
    if (!canPrescribe) {
      notify("error", "Only authorized doctors can save or approve prescriptions.");
      return;
    }
    if (!selectedPatient) {
      notify("error", "Select a patient first.");
      return;
    }
    const payload = buildPayload();
    if ((mode === "approve" || mode === "amend") && payload.medicines.length === 0 && !diagnosis.trim()) {
      notify("error", "Enter a diagnosis or at least one medicine before signing.");
      return;
    }

    setSaving(true);
    try {
      const saved = await savePrescription(payload, { mode, changeReason });
      setRxId(saved.id);
      setRxNumber(saved.rxNumber);
      setStatus(saved.status);
      setVersion(saved.version);
      if (saved.approvedAt) setApprovedAt(saved.approvedAt);
      if (saved.approvedByUid) setApprovedByUid(saved.approvedByUid);

      notify(
        "success",
        mode === "approve"
          ? `Prescription ${saved.rxNumber} approved & digitally signed.`
          : mode === "amend"
          ? `Amendment v${saved.version} saved with audit trail.`
          : `Draft ${saved.rxNumber} saved.`
      );
      await onSaved(saved);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Failed to save prescription.");
    } finally {
      setSaving(false);
    }
  };

  const handleOpenRevisions = async () => {
    if (!rxId) return;
    try {
      const list = await loadPrescriptionRevisions(rxId);
      setRevisions(list);
      setShowRevisionsModal(true);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Could not load revision history.");
    }
  };

  const handleUploadAttachment = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedPatient) return;
    e.target.value = "";
    setUploading(true);
    try {
      const att = await uploadAttachment(file, selectedPatient.id, rxId ?? "");
      notify("success", `Attached ${att.fileName}.`);
      await onSaved(buildPayload() as Prescription);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const handleDownloadAttachment = async (att: AttachmentMeta) => {
    try {
      await downloadAttachment(att);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Download failed.");
    }
  };

  const handleDeleteAttachment = async (att: AttachmentMeta) => {
    try {
      await deleteAttachment(att.storageKey);
      notify("success", "Attachment removed.");
      await onSaved(buildPayload() as Prescription);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Delete failed.");
    }
  };

  const handleWhatsAppShare = () => {
    if (!selectedPatient) return;
    const phoneDigits = selectedPatient.mobile.replace(/\D/g, "");
    // Privacy-first: never put sensitive clinical diagnosis/medicines in public query URL
    const text = `Hello ${selectedPatient.fullName}, your prescription ${rxNumber || ""} from ${clinic.name} (${member.name}) has been finalized.${
      followUpDate ? ` Next follow-up is scheduled for ${followUpDate}.` : ""
    } Please collect or request your secure PDF copy from the clinic desk.`;
    const waUrl = phoneDigits
      ? `https://wa.me/${phoneDigits}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(waUrl, "_blank", "noopener,noreferrer");
  };

  const currentRxObject = buildPayload() as Prescription;

  return (
    <div className="space-y-6">
      {/* Top Prescription Action Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-mono text-slate-700 font-medium tabular-nums">
              {rxNumber || "New Consultation"}
            </span>
            <span aria-hidden="true">·</span>
            <span className={
              status === "approved"
                ? "text-emerald-700 font-semibold"
                : status === "amended"
                ? "text-sky-700 font-semibold"
                : "text-amber-700 font-semibold"
            }>
              {status === "approved" ? "Approved & Signed" : status === "amended" ? `Amended v${version}` : "Editable Draft"}
            </span>
            {approvedAt && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{new Date(approvedAt).toLocaleString()}</span>
              </>
            )}
          </div>
          <h1 className="mt-1 text-xl font-semibold text-slate-900">OPD Prescription Editor</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {rxId && (
            <button
              type="button"
              onClick={handleOpenRevisions}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <History className="w-3.5 h-3.5" />
              <span>Revisions</span>
            </button>
          )}
          {rxId && (
            <button
              type="button"
              onClick={() => onOpenPrintPreview(currentRxObject)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Preview / PDF</span>
            </button>
          )}
          {isLocked && (
            <button
              type="button"
              onClick={handleWhatsAppShare}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>WhatsApp Notify</span>
            </button>
          )}
          {canPrescribe && !isLocked && (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => handlePersist(rxId ? "update_draft" : "create_draft")}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                {saving ? "Saving..." : "Save Draft"}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handlePersist("approve")}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Approve &amp; Sign Rx</span>
              </button>
            </>
          )}
          {canPrescribe && isLocked && (
            <button
              type="button"
              onClick={() => {
                setAmendReason("");
                setIsAmending(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-sky-700 hover:bg-sky-800 rounded-lg whitespace-nowrap"
            >
              <span>Amend Prescription</span>
            </button>
          )}
          {canPrescribe && isAmending && (
            <>
              <button
                type="button"
                onClick={() => setIsAmending(false)}
                className="px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
              >
                Cancel Amendment
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  if (!amendReason.trim()) {
                    notify("error", "Enter an amendment reason in the bar below before saving.");
                    return;
                  }
                  await handlePersist("amend", amendReason);
                  setIsAmending(false);
                }}
                className="px-4 py-2 text-xs font-medium text-white bg-sky-700 hover:bg-sky-800 rounded-lg whitespace-nowrap"
              >
                {saving ? "Saving..." : `Save Amendment v${version + 1}`}
              </button>
            </>
          )}
        </div>
      </div>

      {isAmending && (
        <div className="bg-sky-50 border border-sky-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="text-xs font-medium text-sky-900 shrink-0">
            Amendment Reason (v{version + 1}):
          </div>
          <input
            type="text"
            value={amendReason}
            onChange={(e) => setAmendReason(e.target.value)}
            placeholder="Describe why this approved prescription is being amended..."
            className="flex-1 px-3 py-1.5 text-sm bg-white border border-sky-300 rounded-lg"
          />
        </div>
      )}

      {/* Section 1: Patient Selector & Allergy Alert Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Patient *</label>
            <select
              disabled={Boolean(rxId)}
              value={selectedPatientId}
              onChange={(e) => setSelectedPatientId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
            >
              {patients.length === 0 && <option value="">No patients registered</option>}
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} — {p.patientCode} ({p.age}y / {p.gender} · {p.mobile})
                </option>
              ))}
            </select>
          </div>
          <div className="text-xs text-slate-600">
            <div>Consulting Doctor: <strong className="text-slate-900">{member.name}</strong></div>
            <div className="mt-0.5 tabular-nums">
              {member.qualifications || "Physician"}{member.registrationNumber ? ` · Reg: ${member.registrationNumber}` : ""}
            </div>
          </div>
        </div>

        {selectedPatient && (
          <div className="pt-3 border-t border-slate-200 flex flex-wrap gap-x-6 gap-y-2 text-xs">
            <div>
              <span className="text-slate-500">Allergies: </span>
              <span className={selectedPatient.allergies?.length ? "text-red-700 font-semibold" : "text-slate-700"}>
                {selectedPatient.allergies?.length ? selectedPatient.allergies.join(", ") : "None documented"}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Conditions: </span>
              <span className="text-slate-800">{selectedPatient.existingConditions || "None"}</span>
            </div>
            {selectedPatient.bloodGroup && (
              <div>
                <span className="text-slate-500">Blood Group: </span>
                <span className="text-slate-800 font-medium">{selectedPatient.bloodGroup}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* AI Voice Dictation & Consultation Structuring (Separate AI Draft Zone) */}
      {!isLocked && canPrescribe && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Sparkles className="w-4 h-4 text-teal-700" />
                <span>AI Consultation Assistant (Voice Dictation &amp; Draft Structuring)</span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Dictate in English or Indian languages. AI structures only what you state — you review and accept before finalizing.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={speechLang}
                onChange={(e) => setSpeechLang(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {SPEECH_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={toggleVoiceDictation}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                  isListening
                    ? "bg-red-600 text-white border-red-600"
                    : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                }`}
              >
                {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                <span>{isListening ? "Stop Dictation" : "Voice Dictate"}</span>
              </button>
              <button
                type="button"
                onClick={handleStructureWithAi}
                disabled={aiStructuring || !rawDictation.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{aiStructuring ? "Structuring..." : "Structure with AI"}</span>
              </button>
            </div>
          </div>

          <textarea
            rows={3}
            value={rawDictation}
            onChange={(e) => setRawDictation(e.target.value)}
            placeholder="Dictate or type raw notes: e.g., '34yo male complains of fever and dry cough for 3 days, mild throat congestion on exam, BP 120/80, suspect acute URI, Tab Dolo 650 SOS for 3 days, warm saline gargles, follow up after 5 days'"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
          />

          {aiDraft && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-800">
                  AI-Generated Draft (Unverified — Doctor Review Required)
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={acceptAiClinicalSections}
                    className="px-3 py-1.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                  >
                    Accept Clinical Sections
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiDraft(null)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-600 border border-slate-300 rounded-lg bg-white hover:bg-slate-50"
                  >
                    Dismiss AI Draft
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="font-medium text-slate-700">Patient-Reported Complaints &amp; Symptoms: </span>
                  <span className="text-slate-600">
                    {[aiDraft.chiefComplaints, aiDraft.symptoms, aiDraft.patientReportedHistory].filter(Boolean).join(" · ") || "—"}
                  </span>
                </div>
                <div>
                  <span className="font-medium text-slate-700">Doctor-Observed Findings: </span>
                  <span className="text-slate-600">{aiDraft.doctorObservedFindings || "None stated"}</span>
                </div>
                <div>
                  <span className="font-medium text-slate-700">Mentioned Diagnosis: </span>
                  <span className="text-slate-600">
                    {aiDraft.mentionedDiagnosis || "None explicitly stated"}{" "}
                    {aiDraft.mentionedIcd10 ? `(${aiDraft.mentionedIcd10})` : ""}
                  </span>
                </div>
                <div>
                  <span className="font-medium text-slate-700">Advice &amp; Diet: </span>
                  <span className="text-slate-600">
                    {[aiDraft.clinicalAdvice, aiDraft.dietInstructions].filter(Boolean).join(" · ") || "—"}
                  </span>
                </div>
              </div>

              {aiDraft.uncertainties && aiDraft.uncertainties.length > 0 && (
                <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md p-2.5">
                  <strong>Clarifications / Missing Info:</strong> {aiDraft.uncertainties.join(" · ")}
                </div>
              )}

              {aiDraft.draftMedicines && aiDraft.draftMedicines.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-medium text-slate-700">
                    Medicines Extracted from Your Notes (Accept individually):
                  </div>
                  <div className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-lg">
                    {aiDraft.draftMedicines.map((dm, idx) => (
                      <div key={`${dm.medicineName}-${idx}`} className="p-2.5 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <span className="font-semibold text-slate-900">{dm.medicineName}</span>{" "}
                          <span className="text-slate-600">
                            {[dm.strength, dm.dosage, dm.frequency, dm.duration, dm.foodTiming].filter(Boolean).join(" · ")}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => acceptAiMedicine(dm, idx)}
                            className="px-2.5 py-1 text-xs font-medium text-teal-700 border border-teal-200 rounded hover:bg-teal-50"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setAiDraft({
                                ...aiDraft,
                                draftMedicines: aiDraft.draftMedicines.filter((_, i) => i !== idx),
                              })
                            }
                            className="px-2 py-1 text-xs text-slate-500 hover:text-red-600"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Clinical Vitals */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">Vitals</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { key: "bp" as const, label: "BP (mmHg)", placeholder: "120/80" },
            { key: "pulse" as const, label: "Pulse (bpm)", placeholder: "76" },
            { key: "temp" as const, label: "Temp (°F)", placeholder: "98.6" },
            { key: "spo2" as const, label: "SpO2 (%)", placeholder: "99%" },
            { key: "weight" as const, label: "Weight (kg)", placeholder: "68" },
            { key: "height" as const, label: "Height (cm)", placeholder: "172" },
          ].map((v) => (
            <div key={v.key}>
              <label className="block text-xs font-medium text-slate-600 mb-1">{v.label}</label>
              <input
                type="text"
                disabled={isLocked}
                value={vitals[v.key] ?? ""}
                onChange={(e) => setVitals((prev) => ({ ...prev, [v.key]: e.target.value }))}
                placeholder={v.placeholder}
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>
          ))}
        </div>
      </div>

      {/* Clinical Complaints, Examination & Diagnosis */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Chief Complaints</label>
            <textarea
              rows={2}
              disabled={isLocked}
              value={chiefComplaints}
              onChange={(e) => setChiefComplaints(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Symptoms</label>
            <textarea
              rows={2}
              disabled={isLocked}
              value={symptoms}
              onChange={(e) => setSymptoms(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Medical History Snapshot</label>
            <textarea
              rows={2}
              disabled={isLocked}
              value={medicalHistorySnapshot}
              onChange={(e) => setMedicalHistorySnapshot(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Clinical Examination</label>
            <textarea
              rows={2}
              disabled={isLocked}
              value={clinicalExamination}
              onChange={(e) => setClinicalExamination(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
        </div>

        {/* Diagnosis & ICD-10 with Master Autocomplete */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          <div className="md:col-span-2 relative">
            <label className="block text-xs font-medium text-slate-700 mb-1">Diagnosis</label>
            <input
              type="text"
              disabled={isLocked}
              value={diagnosis}
              onFocus={() => setShowDiagnosisList(true)}
              onBlur={() => setTimeout(() => setShowDiagnosisList(false), 180)}
              onChange={(e) => {
                setDiagnosis(e.target.value);
                setShowDiagnosisList(true);
              }}
              placeholder="Search Diagnosis Master or enter clinical diagnosis..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
            {showDiagnosisList && !isLocked && matchingDiagnoses.length > 0 && (
              <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-56 overflow-y-auto">
                {matchingDiagnoses.map((dx) => (
                  <button
                    key={dx.id}
                    type="button"
                    onMouseDown={() => {
                      setDiagnosis(dx.name);
                      setIcd10Code(dx.icd10Code);
                      setShowDiagnosisList(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 flex items-center justify-between gap-2"
                  >
                    <span className="font-medium text-slate-900">{dx.name}</span>
                    <span className="font-mono text-teal-700 shrink-0">{dx.icd10Code}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">ICD-10 Code (Optional)</label>
            <input
              type="text"
              disabled={isLocked}
              value={icd10Code}
              onChange={(e) => setIcd10Code(e.target.value)}
              placeholder="e.g., J06.9"
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
        </div>
      </div>

      {/* Rx Medications Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Rx Medications</h2>
            <p className="text-xs text-slate-500">
              Type to search Drug Master or enter custom medicine entries.
            </p>
          </div>
          {!isLocked && canPrescribe && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRunSafetyCheck}
                disabled={safetyChecking}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-sky-700 border border-sky-200 bg-sky-50 hover:bg-sky-100 rounded-lg whitespace-nowrap"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>{safetyChecking ? "Checking..." : "Run AI Safety Check"}</span>
              </button>
              <button
                type="button"
                onClick={() => setMedicines((prev) => [...prev, emptyMedicine()])}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-teal-700 border border-teal-200 rounded-lg hover:bg-teal-50 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Medicine</span>
              </button>
            </div>
          )}
        </div>

        <div className="space-y-3">
          {medicines.map((med, index) => {
            const medQuery = med.medicineName.trim().toLowerCase();
            const matchedDrugs =
              activeDrugRow === med.id
                ? activeDrugs
                    .filter(
                      (d) =>
                        !medQuery ||
                        d.brandName.toLowerCase().includes(medQuery) ||
                        d.genericName.toLowerCase().includes(medQuery)
                    )
                    .slice(0, 6)
                : [];

            return (
              <div key={med.id} className="border border-slate-200 rounded-lg p-3.5 space-y-3 bg-slate-50/50">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono font-medium text-slate-500">Medicine #{index + 1}</span>
                  {!isLocked && canPrescribe && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => duplicateMedicineRow(med)}
                        className="text-xs text-slate-500 hover:text-teal-700 inline-flex items-center gap-1"
                        title="Duplicate medicine"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Duplicate</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => removeMedicineRow(med.id)}
                        className="text-xs text-slate-400 hover:text-red-600 p-1"
                        title="Remove medicine"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <div className="relative lg:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Medicine Name *</label>
                    <input
                      type="text"
                      disabled={isLocked}
                      value={med.medicineName}
                      onFocus={() => setActiveDrugRow(med.id)}
                      onBlur={() => setTimeout(() => setActiveDrugRow((cur) => (cur === med.id ? null : cur)), 180)}
                      onChange={(e) => {
                        updateMedicineField(med.id, "medicineName", e.target.value);
                        setActiveDrugRow(med.id);
                      }}
                      placeholder="Search brand or generic..."
                      className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-md disabled:bg-slate-100"
                    />
                    {matchedDrugs.length > 0 && !isLocked && (
                      <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                        {matchedDrugs.map((d) => (
                          <button
                            key={d.id}
                            type="button"
                            onMouseDown={() => selectDrugFromMaster(med.id, d)}
                            className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 flex items-center justify-between gap-2"
                          >
                            <div>
                              <span className="font-semibold text-slate-900">{d.brandName}</span>{" "}
                              <span className="text-slate-500">({d.genericName})</span>
                            </div>
                            <span className="font-mono text-teal-700 shrink-0">{d.strength}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Generic Name</label>
                    <input
                      type="text"
                      disabled={isLocked}
                      value={med.genericName ?? ""}
                      onChange={(e) => updateMedicineField(med.id, "genericName", e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-md disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Strength</label>
                    <input
                      type="text"
                      disabled={isLocked}
                      value={med.strength ?? ""}
                      onChange={(e) => updateMedicineField(med.id, "strength", e.target.value)}
                      placeholder="e.g., 500 mg"
                      className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-md disabled:bg-slate-100"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Dosage</label>
                    <input
                      type="text"
                      disabled={isLocked}
                      value={med.dosage ?? ""}
                      onChange={(e) => updateMedicineField(med.id, "dosage", e.target.value)}
                      placeholder="1 tab"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Route</label>
                    <select
                      disabled={isLocked}
                      value={med.route ?? "Oral"}
                      onChange={(e) => updateMedicineField(med.id, "route", e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    >
                      <option value="Oral">Oral</option>
                      <option value="IV">IV</option>
                      <option value="IM">IM</option>
                      <option value="Topical">Topical</option>
                      <option value="Inhalation">Inhalation</option>
                      <option value="Ophthalmic">Ophthalmic</option>
                      <option value="Nasal">Nasal</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Frequency</label>
                    <input
                      type="text"
                      disabled={isLocked}
                      value={med.frequency ?? ""}
                      onChange={(e) => updateMedicineField(med.id, "frequency", e.target.value)}
                      placeholder="1-0-1"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Duration</label>
                    <input
                      type="text"
                      disabled={isLocked}
                      value={med.duration ?? ""}
                      onChange={(e) => updateMedicineField(med.id, "duration", e.target.value)}
                      placeholder="5 days"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Quantity</label>
                    <input
                      type="text"
                      disabled={isLocked}
                      value={med.quantity ?? ""}
                      onChange={(e) => updateMedicineField(med.id, "quantity", e.target.value)}
                      placeholder="10 tabs"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">Before / After Food</label>
                    <select
                      disabled={isLocked}
                      value={med.foodTiming ?? "After food"}
                      onChange={(e) => updateMedicineField(med.id, "foodTiming", e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    >
                      <option value="After food">After food</option>
                      <option value="Before food">Before food</option>
                      <option value="Before breakfast">Before breakfast</option>
                      <option value="At bedtime">At bedtime</option>
                      <option value="With food">With food</option>
                      <option value="Any time">Any time</option>
                    </select>
                  </div>
                </div>

                <div>
                  <input
                    type="text"
                    disabled={isLocked}
                    value={med.instructions ?? ""}
                    onChange={(e) => updateMedicineField(med.id, "instructions", e.target.value)}
                    placeholder="Special instructions (e.g., Take with warm water, avoid alcohol)"
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* AI Clinical Safety Verification Panel */}
        {safetyResult && (
          <div className="mt-4 border border-slate-200 rounded-lg p-4 bg-slate-50 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <span>
                  AI Clinical Safety Check ({safetyResult.checkStatus === "partial" ? "Partial Verification — Missing Info" : "Review Complete"})
                </span>
              </div>
              <span className="text-xs text-slate-500">Decision support only — doctor verification required</span>
            </div>

            {safetyResult.alerts.length === 0 ? (
              <p className="text-xs text-slate-700">
                No major conflicts flagged from provided context. Note: {safetyResult.disclaimer}
              </p>
            ) : (
              <div className="space-y-2">
                {safetyResult.alerts.map((al: SafetyAlert, idx: number) => (
                  <div key={`${al.title}-${idx}`} className="bg-white border border-slate-200 rounded-lg p-3 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`font-semibold ${
                          al.severity === "high"
                            ? "text-red-700"
                            : al.severity === "moderate"
                            ? "text-amber-700"
                            : "text-sky-700"
                        }`}
                      >
                        [{al.severity.toUpperCase()}] {al.category}: {al.title}
                      </span>
                      <span className="text-slate-500">Source: {al.source}</span>
                    </div>
                    <p className="text-slate-700">{al.detail}</p>
                    <p className="text-slate-600">
                      <strong>Verification step:</strong> {al.recommendation}
                    </p>
                  </div>
                ))}
                <p className="text-[11px] text-slate-500 pt-1">{safetyResult.disclaimer}</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Investigations, Advice, Diet, Follow-Up & Doctor Notes */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Lab Investigations (comma-separated)
          </label>
          <input
            type="text"
            disabled={isLocked}
            value={investigationsText}
            onChange={(e) => setInvestigationsText(e.target.value)}
            placeholder="e.g., CBC, CRP, Fasting Blood Sugar"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Follow-up Date</label>
          <input
            type="date"
            disabled={isLocked}
            value={followUpDate}
            onChange={(e) => setFollowUpDate(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Clinical Advice</label>
          <textarea
            rows={2}
            disabled={isLocked}
            value={clinicalAdvice}
            onChange={(e) => setClinicalAdvice(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Diet &amp; Lifestyle Instructions</label>
          <textarea
            rows={2}
            disabled={isLocked}
            value={dietInstructions}
            onChange={(e) => setDietInstructions(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
          />
        </div>
        <div className="md:col-span-2">
          <label className="block text-xs font-medium text-slate-700 mb-1">Private Doctor Notes (Internal)</label>
          <textarea
            rows={2}
            disabled={isLocked}
            value={doctorNotes}
            onChange={(e) => setDoctorNotes(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
          />
        </div>
      </div>

      {/* Prescription Attachments */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Attached Reports &amp; Documents</h2>
            <p className="text-xs text-slate-500">Private encrypted-access files linked to this patient and prescription.</p>
          </div>
          {selectedPatient && (
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-700 border border-teal-200 rounded-lg hover:bg-teal-50 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>{uploading ? "Uploading..." : "Attach File"}</span>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.docx,.txt"
                onChange={handleUploadAttachment}
                disabled={uploading}
                className="sr-only"
              />
            </label>
          )}
        </div>

        {rxAttachments.length === 0 ? (
          <p className="text-xs text-slate-500">No files attached yet.</p>
        ) : (
          <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
            {rxAttachments.map((att) => (
              <div key={att.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-sm">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="truncate text-slate-800">{att.fileName}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDownloadAttachment(att)}
                    className="p-1 text-slate-600 hover:text-teal-700"
                    title="Download"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                  {canPrescribe && (
                    <button
                      type="button"
                      onClick={() => handleDeleteAttachment(att)}
                      className="p-1 text-slate-400 hover:text-red-600"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Revisions Modal */}
      {showRevisionsModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Revision History · {rxNumber}</h3>
              <button type="button" onClick={() => setShowRevisionsModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            {revisions.length === 0 ? (
              <p className="text-sm text-slate-500">No revisions recorded yet (draft).</p>
            ) : (
              <div className="divide-y divide-slate-200 max-h-80 overflow-y-auto">
                {revisions.map((rev) => (
                  <div key={rev.id} className="py-3 text-xs space-y-1">
                    <div className="flex items-center justify-between font-medium text-slate-900">
                      <span>Version {rev.version} · {rev.changedByName || "Doctor"}</span>
                    </div>
                    <p className="text-slate-600">{rev.changeReason}</p>
                    {rev.snapshotSummary && (
                      <p className="font-mono text-[11px] text-slate-500 break-words">{rev.snapshotSummary}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
