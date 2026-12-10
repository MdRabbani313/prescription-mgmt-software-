import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  History,
  Mic,
  Plus,
  Printer,
  RotateCcw,
  Share2,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  deleteAttachment,
  downloadAttachment,
  generatePatientSummaryAi,
  loadPrescriptionRevisions,
  newId,
  runSafetyCheckAi,
  savePrescription,
  structureConsultationAi,
  uploadAttachment,
  voiceToPrescriptionAi,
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
  PatientConsultationSummary,
  Prescription,
  PrescriptionRevision,
  SafetyAlert,
  Vitals,
} from "../types";

interface PrescriptionEditorViewProps {
  clinic: Clinic;
  member: ClinicMember;
  patients: Patient[];
  prescriptions: Prescription[];
  patientSummaries: Record<string, PatientConsultationSummary>;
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

interface FormSnapshot {
  chiefComplaints: string;
  symptoms: string;
  medicalHistorySnapshot: string;
  clinicalExamination: string;
  vitals: Vitals;
  diagnosis: string;
  icd10Code: string;
  medicines: MedicineItem[];
  investigationsText: string;
  clinicalAdvice: string;
  dietInstructions: string;
  followUpDate: string;
  doctorNotes: string;
  consultationSummary: string;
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

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function PrescriptionEditorView({
  clinic,
  member,
  patients,
  prescriptions,
  patientSummaries,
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
    initialPrescription?.patientId ??
      initialAppointment?.patientId ??
      initialPatient?.id ??
      patients[0]?.id ??
      ""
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
  const [dietInstructions, setDietInstructions] = useState(
    initialPrescription?.dietInstructions ?? ""
  );
  const [followUpDate, setFollowUpDate] = useState(initialPrescription?.followUpDate ?? "");
  const [doctorNotes, setDoctorNotes] = useState(initialPrescription?.doctorNotes ?? "");
  const [consultationSummary, setConsultationSummary] = useState(
    initialPrescription?.consultationSummary ?? ""
  );

  // Patient context summary preview inside editor
  const [showPatientSummary, setShowPatientSummary] = useState(false);
  const [loadingPatientSummary, setLoadingPatientSummary] = useState(false);
  const [localPatientSummary, setLocalPatientSummary] = useState<PatientConsultationSummary | null>(
    null
  );

  // Autocomplete UI state
  const [activeDrugRow, setActiveDrugRow] = useState<string | null>(null);
  const [showDiagnosisList, setShowDiagnosisList] = useState(false);

  // Hands-free Voice-to-Rx Studio state
  const [speechLang, setSpeechLang] = useState("en-IN");
  const [autoFeedOnStop, setAutoFeedOnStop] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [audioLevels, setAudioLevels] = useState<number[]>(Array(18).fill(12));
  const [rawDictation, setRawDictation] = useState("");
  const [liveInterim, setLiveInterim] = useState("");
  const [aiProcessing, setAiProcessing] = useState(false);
  const [aiUncertainties, setAiUncertainties] = useState<string[]>([]);
  const [aiFilledSections, setAiFilledSections] = useState<Set<string>>(new Set());
  const [undoSnapshot, setUndoSnapshot] = useState<FormSnapshot | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const rawDictationRef = useRef(rawDictation);
  rawDictationRef.current = rawDictation;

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

  const isLocked = (status === "approved" || status === "amended") && !isAmending;
  const activeDrugs = useMemo(() => drugs.filter((d) => d.isActive), [drugs]);
  const activeDiagnoses = useMemo(() => diagnoses.filter((d) => d.isActive), [diagnoses]);

  const patientVisitsCount = useMemo(() => {
    if (!selectedPatient) return 0;
    return prescriptions.filter((p) => p.patientId === selectedPatient.id).length;
  }, [prescriptions, selectedPatient]);

  useEffect(() => {
    if (!selectedPatient) {
      setLocalPatientSummary(null);
      return;
    }
    const cached = patientSummaries[selectedPatient.id] ?? null;
    setLocalPatientSummary(cached);
  }, [selectedPatient, patientSummaries]);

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

  // Cleanup audio capture & timers on unmount
  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      audioStreamRef.current?.getTracks().forEach((t) => t.stop());
      audioCtxRef.current?.close().catch(() => {});
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, []);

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

  const handleLoadPatientSummary = async () => {
    if (!selectedPatient) return;
    if (localPatientSummary && localPatientSummary.prescriptionCountSnapshot === patientVisitsCount) {
      setShowPatientSummary((v) => !v);
      return;
    }
    setShowPatientSummary(true);
    setLoadingPatientSummary(true);
    try {
      const summary = await generatePatientSummaryAi(selectedPatient.id, false);
      setLocalPatientSummary(summary);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Could not load patient summary.");
    } finally {
      setLoadingPatientSummary(false);
    }
  };

  const captureSnapshot = (): FormSnapshot => ({
    chiefComplaints,
    symptoms,
    medicalHistorySnapshot,
    clinicalExamination,
    vitals: { ...vitals },
    diagnosis,
    icd10Code,
    medicines: medicines.map((m) => ({ ...m })),
    investigationsText,
    clinicalAdvice,
    dietInstructions,
    followUpDate,
    doctorNotes,
    consultationSummary,
  });

  const handleUndoAutoFill = () => {
    if (!undoSnapshot) return;
    setChiefComplaints(undoSnapshot.chiefComplaints);
    setSymptoms(undoSnapshot.symptoms);
    setMedicalHistorySnapshot(undoSnapshot.medicalHistorySnapshot);
    setClinicalExamination(undoSnapshot.clinicalExamination);
    setVitals(undoSnapshot.vitals);
    setDiagnosis(undoSnapshot.diagnosis);
    setIcd10Code(undoSnapshot.icd10Code);
    setMedicines(undoSnapshot.medicines);
    setInvestigationsText(undoSnapshot.investigationsText);
    setClinicalAdvice(undoSnapshot.clinicalAdvice);
    setDietInstructions(undoSnapshot.dietInstructions);
    setFollowUpDate(undoSnapshot.followUpDate);
    setDoctorNotes(undoSnapshot.doctorNotes);
    setConsultationSummary(undoSnapshot.consultationSummary);
    setUndoSnapshot(null);
    setAiFilledSections(new Set());
    setAiUncertainties([]);
    notify("info", "Reverted last AI auto-fill.");
  };

  const applyStructuredIntoEditor = (structured: AIStructuredConsultation) => {
    setUndoSnapshot(captureSnapshot());
    const filled = new Set<string>();

    // 1. Vitals
    if (structured.vitals) {
      const v = structured.vitals;
      const hasAnyVital = Boolean(v.bp || v.pulse || v.temp || v.weight || v.height || v.spo2);
      if (hasAnyVital) {
        setVitals((prev) => ({
          bp: v.bp || prev.bp || "",
          pulse: v.pulse || prev.pulse || "",
          temp: v.temp || prev.temp || "",
          weight: v.weight || prev.weight || "",
          height: v.height || prev.height || "",
          spo2: v.spo2 || prev.spo2 || "",
        }));
        filled.add("vitals");
      }
    }

    // 2. Chief Complaints & Symptoms
    if (structured.chiefComplaints?.trim()) {
      setChiefComplaints(structured.chiefComplaints.trim());
      filled.add("complaints");
    }
    const combinedSymptoms = [
      structured.symptoms?.trim(),
      structured.patientReportedHistory?.trim()
        ? `History: ${structured.patientReportedHistory.trim()}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");
    if (combinedSymptoms) {
      setSymptoms(combinedSymptoms);
      filled.add("complaints");
    }

    // 3. Examination
    if (structured.doctorObservedFindings?.trim()) {
      setClinicalExamination(structured.doctorObservedFindings.trim());
      filled.add("examination");
    }

    // 4. Diagnosis + Master matching
    if (structured.mentionedDiagnosis?.trim()) {
      const spokenDx = structured.mentionedDiagnosis.trim();
      const matchedDx = activeDiagnoses.find(
        (d) =>
          d.name.toLowerCase() === spokenDx.toLowerCase() ||
          d.name.toLowerCase().includes(spokenDx.toLowerCase())
      );
      setDiagnosis(matchedDx?.name || spokenDx);
      setIcd10Code(structured.mentionedIcd10?.trim() || matchedDx?.icd10Code || icd10Code);
      filled.add("diagnosis");
    }

    // 5. Medicines + Drug Master enrichment
    if (Array.isArray(structured.draftMedicines) && structured.draftMedicines.length > 0) {
      const mappedMeds: MedicineItem[] = structured.draftMedicines
        .filter((dm) => dm.medicineName?.trim())
        .map((dm) => {
          const q = dm.medicineName.trim().toLowerCase();
          const matched = activeDrugs.find(
            (d) =>
              d.brandName.toLowerCase() === q ||
              d.genericName.toLowerCase() === q ||
              d.brandName.toLowerCase().includes(q) ||
              q.includes(d.brandName.toLowerCase())
          );
          return {
            id: newId("med"),
            medicineName: matched?.brandName || dm.medicineName.trim(),
            genericName: dm.genericName?.trim() || matched?.genericName || "",
            brand: matched?.brandName || dm.medicineName.trim(),
            strength: dm.strength?.trim() || matched?.strength || "",
            dosage: dm.dosage?.trim() || (matched?.dosageForm ? `1 ${matched.dosageForm.toLowerCase()}` : "1 tab"),
            route: dm.route?.trim() || matched?.route || "Oral",
            frequency: dm.frequency?.trim() || matched?.defaultFrequency || "",
            duration: dm.duration?.trim() || matched?.defaultDuration || "",
            quantity: dm.quantity?.trim() || "",
            foodTiming: dm.foodTiming?.trim() || matched?.defaultTiming || "After food",
            instructions: dm.instructions?.trim() || "",
          };
        });

      if (mappedMeds.length > 0) {
        setMedicines((prev) => {
          const existing = prev.filter((m) => m.medicineName.trim().length > 0);
          return existing.length === 0 ? mappedMeds : [...existing, ...mappedMeds];
        });
        filled.add("medicines");
      }
    }

    // 6. Investigations, Advice, Diet, Follow-up, Doctor Notes, Summary
    if (Array.isArray(structured.investigations) && structured.investigations.length > 0) {
      setInvestigationsText(structured.investigations.join(", "));
      filled.add("advice");
    }
    if (structured.clinicalAdvice?.trim()) {
      setClinicalAdvice(structured.clinicalAdvice.trim());
      filled.add("advice");
    }
    if (structured.dietInstructions?.trim()) {
      setDietInstructions(structured.dietInstructions.trim());
      filled.add("advice");
    }
    if (structured.followUpSuggestion?.trim()) {
      const f = structured.followUpSuggestion.trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(f)) {
        setFollowUpDate(f);
        filled.add("advice");
      }
    }
    if (structured.doctorNotes?.trim()) {
      setDoctorNotes(structured.doctorNotes.trim());
      filled.add("advice");
    }
    if (structured.consultationSummary?.trim()) {
      setConsultationSummary(structured.consultationSummary.trim());
    }

    setAiUncertainties(Array.isArray(structured.uncertainties) ? structured.uncertainties : []);
    setAiFilledSections(filled);
  };

  const runAiFromText = async (notesText: string) => {
    const cleaned = notesText.trim();
    if (cleaned.length < 3) {
      notify("error", "Speak or enter consultation notes first.");
      return;
    }
    setAiProcessing(true);
    try {
      const structured = await structureConsultationAi({
        rawNotes: cleaned,
        language: SPEECH_LANGUAGES.find((l) => l.code === speechLang)?.label ?? speechLang,
        todayIso: new Date().toISOString().slice(0, 10),
        patientContext: {
          age: selectedPatient?.age,
          gender: selectedPatient?.gender,
          allergies: selectedPatient?.allergies ?? [],
          existingConditions: selectedPatient?.existingConditions ?? "",
        },
      });
      applyStructuredIntoEditor(structured);
      notify("success", "Prescription fields automatically populated from consultation.");
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Could not structure consultation.");
    } finally {
      setAiProcessing(false);
    }
  };

  const stopAudioMeterAndStream = () => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    audioStreamRef.current?.getTracks().forEach((t) => t.stop());
    audioStreamRef.current = null;
    setAudioLevels(Array(18).fill(12));
  };

  const startVoiceConsultation = async () => {
    if (isListening || aiProcessing) return;
    setLiveInterim("");
    setRecordingSeconds(0);
    audioChunksRef.current = [];

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    let startedMicAudio = false;
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioStreamRef.current = stream;
        startedMicAudio = true;

        // Live waveform analyzer
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 64;
          src.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            analyser.getByteFrequencyData(data);
            const bars: number[] = [];
            for (let i = 0; i < 18; i++) {
              const val = data[i] ?? 0;
              bars.push(Math.max(12, Math.min(100, Math.round((val / 255) * 100))));
            }
            setAudioLevels(bars);
            animFrameRef.current = requestAnimationFrame(tick);
          };
          tick();
        }

        // MediaRecorder for Gemini native transcription
        const preferredTypes = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"];
        const chosenType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t));
        const recorder = chosenType ? new MediaRecorder(stream, { mimeType: chosenType }) : new MediaRecorder(stream);
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            audioChunksRef.current.push(ev.data);
          }
        };
        mediaRecorderRef.current = recorder;
        recorder.start(250);
      }
    } catch {
      // Microphone MediaRecorder denied or unavailable; fall back to SpeechRecognition if available
    }

    if (SpeechRec) {
      try {
        const rec = new SpeechRec();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = speechLang;
        rec.onresult = (event) => {
          let finalChunk = "";
          let interimChunk = "";
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const res = event.results[i];
            if (res.isFinal) {
              finalChunk += `${res[0].transcript} `;
            } else {
              interimChunk += res[0].transcript;
            }
          }
          setLiveInterim(interimChunk.trim());
          if (finalChunk.trim()) {
            setRawDictation((prev) =>
              prev ? `${prev.trim()} ${finalChunk.trim()}` : finalChunk.trim()
            );
          }
        };
        rec.onerror = () => {
          // Audio MediaRecorder continues seamlessly even if browser SpeechRecognition errors
        };
        rec.onend = () => {
          setLiveInterim("");
        };
        recognitionRef.current = rec;
        rec.start();
      } catch {
        // Ignore SpeechRec init failures when MediaRecorder is running
      }
    }

    if (!startedMicAudio && !SpeechRec) {
      notify("info", "Microphone access is unavailable. You can type or paste consultation notes directly below.");
      return;
    }

    setIsListening(true);
    timerRef.current = window.setInterval(() => {
      setRecordingSeconds((s) => s + 1);
    }, 1000);
  };

  const stopVoiceConsultation = async () => {
    if (!isListening) return;
    setIsListening(false);
    setLiveInterim("");

    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    recognitionRef.current = null;

    const recorder = mediaRecorderRef.current;
    let audioBlob: Blob | null = null;
    if (recorder && recorder.state !== "inactive") {
      audioBlob = await new Promise<Blob | null>((resolve) => {
        recorder.onstop = () => {
          const mime = recorder.mimeType || "audio/webm";
          const blob =
            audioChunksRef.current.length > 0
              ? new Blob(audioChunksRef.current, { type: mime })
              : null;
          resolve(blob);
        };
        recorder.stop();
      });
    }
    mediaRecorderRef.current = null;
    stopAudioMeterAndStream();

    if (!autoFeedOnStop) return;

    // Prefer Gemini studio audio transcription + structuring when audio blob is present,
    // and fall back cleanly to SpeechRecognition transcript if needed.
    const speechText = rawDictationRef.current.trim();
    if (audioBlob && audioBlob.size > 1500) {
      setAiProcessing(true);
      try {
        const res = await voiceToPrescriptionAi(audioBlob, {
          language: SPEECH_LANGUAGES.find((l) => l.code === speechLang)?.label ?? speechLang,
          todayIso: new Date().toISOString().slice(0, 10),
          patientContext: {
            age: selectedPatient?.age,
            gender: selectedPatient?.gender,
            allergies: selectedPatient?.allergies ?? [],
            existingConditions: selectedPatient?.existingConditions ?? "",
          },
        });
        if (res.transcript) {
          setRawDictation((prev) =>
            prev.trim() && speechText.length > res.transcript.length
              ? prev
              : res.transcript
          );
        }
        applyStructuredIntoEditor(res.structured);
        notify("success", "Voice captured and digital prescription auto-populated.");
        return;
      } catch (err) {
        if (speechText.length >= 4) {
          await runAiFromText(speechText);
          return;
        }
        notify("error", err instanceof Error ? err.message : "Could not process voice audio.");
      } finally {
        setAiProcessing(false);
      }
    } else if (speechText.length >= 3) {
      await runAiFromText(speechText);
    } else {
      notify("info", "No speech captured. Try speaking closer to your microphone or type notes below.");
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
      consultationSummary,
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
      if (saved.consultationSummary) setConsultationSummary(saved.consultationSummary);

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
            <span
              className={
                status === "approved"
                  ? "text-emerald-700 font-semibold"
                  : status === "amended"
                  ? "text-sky-700 font-semibold"
                  : "text-amber-700 font-semibold"
              }
            >
              {status === "approved"
                ? "Approved & Signed"
                : status === "amended"
                ? `Amended v${version}`
                : "Editable Draft"}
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

      {/* Voice-First Clinical Studio — From Doctor's Voice to Digital Prescription */}
      {!isLocked && canPrescribe && (
        <section className="bg-slate-900 text-white rounded-xl border border-slate-800 p-6 space-y-5">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-5">
            <div className="space-y-1.5 max-w-2xl">
              <div className="text-xs font-medium text-teal-400">
                Hands-Free Clinical Dictation
              </div>
              <h2
                className="text-xl sm:text-2xl font-semibold tracking-tight text-white"
                style={{ textWrap: "balance" }}
              >
                From Doctor&apos;s Voice to Digital Prescription
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                Speak naturally in English or Indian languages — vitals, complaints, examination,
                diagnosis, medicines, investigations, and follow-up date populate automatically with zero typing.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <select
                value={speechLang}
                onChange={(e) => setSpeechLang(e.target.value)}
                disabled={isListening || aiProcessing}
                aria-label="Consultation speech language"
                className="px-3 py-2 text-xs font-medium bg-slate-800 text-slate-100 border border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                {SPEECH_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.label}
                  </option>
                ))}
              </select>

              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none px-2.5 py-2 border border-slate-800 rounded-lg bg-slate-800/60">
                <input
                  type="checkbox"
                  checked={autoFeedOnStop}
                  onChange={(e) => setAutoFeedOnStop(e.target.checked)}
                  className="accent-teal-500"
                />
                <span className="whitespace-nowrap">Auto-fill on stop</span>
              </label>

              {!isListening ? (
                <button
                  type="button"
                  onClick={startVoiceConsultation}
                  disabled={aiProcessing}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-teal-600 hover:bg-teal-500 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Mic className="w-4 h-4" />
                  <span>{aiProcessing ? "Extracting Rx..." : "Speak Consultation"}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopVoiceConsultation}
                  className="inline-flex items-center gap-2.5 px-5 py-2.5 text-sm font-medium text-white bg-red-600 hover:bg-red-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Stop &amp; Auto-Fill Rx</span>
                  <span className="font-mono text-xs tabular-nums opacity-90">
                    {formatTimer(recordingSeconds)}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Live Acoustic Waveform & Transcript Preview */}
          {(isListening || aiProcessing) && (
            <div className="bg-slate-950/70 border border-slate-800 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <div className="flex items-end gap-1 h-8 shrink-0" aria-hidden="true">
                  {audioLevels.map((lvl, idx) => (
                    <span
                      key={idx}
                      className={`w-1 rounded-sm transition-all duration-75 ${
                        aiProcessing ? "bg-teal-400/70" : "bg-teal-400"
                      }`}
                      style={{ height: `${aiProcessing ? 35 + ((idx * 17) % 55) : lvl}%` }}
                    />
                  ))}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-medium text-teal-300">
                    {aiProcessing
                      ? "Transcribing speech and populating prescription fields..."
                      : "Listening — speak patient complaints, vitals, diagnosis, and medicines"}
                  </div>
                  {liveInterim && (
                    <div className="text-xs text-slate-300 truncate mt-0.5">{liveInterim}</div>
                  )}
                </div>
              </div>
              {isListening && (
                <div className="text-xs font-mono text-slate-400 tabular-nums shrink-0">
                  Elapsed {formatTimer(recordingSeconds)}
                </div>
              )}
            </div>
          )}

          {/* Editable Spoken Transcript / Quick Paste Box */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="voice-transcript-box"
                className="text-xs font-medium text-slate-300"
              >
                Captured Consultation Speech (auto-filled when you speak — or paste/edit notes)
              </label>
              <div className="flex items-center gap-2">
                {undoSnapshot && (
                  <button
                    type="button"
                    onClick={handleUndoAutoFill}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-300 hover:text-white border border-slate-700 rounded-md"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Undo Auto-Fill</span>
                  </button>
                )}
                {rawDictation.trim().length > 0 && !isListening && (
                  <button
                    type="button"
                    onClick={() => runAiFromText(rawDictation)}
                    disabled={aiProcessing}
                    className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-teal-200 bg-teal-950/80 border border-teal-700/70 hover:bg-teal-900 rounded-md whitespace-nowrap"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>{aiProcessing ? "Processing..." : "Auto-Fill All Fields"}</span>
                  </button>
                )}
              </div>
            </div>

            <textarea
              id="voice-transcript-box"
              rows={2}
              value={rawDictation}
              onChange={(e) => setRawDictation(e.target.value)}
              placeholder="Click 'Speak Consultation' and say e.g.: 'BP 126 over 82, pulse 78, temp 100.4, SpO2 98%, weight 68 kg. Patient has fever and throat pain for 3 days, mild pharyngeal congestion on exam, acute URI, Tab Dolo 650 1 tab twice daily for 3 days after food, Tab Azithral 500 once daily before food for 3 days, warm saline gargles, follow up after 5 days.'"
              className="w-full px-3.5 py-2.5 text-sm bg-slate-950/60 text-slate-100 placeholder:text-slate-500 border border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          {/* Post-Auto-Fill Summary & Uncertainties Strip */}
          {(consultationSummary || aiUncertainties.length > 0) && (
            <div className="pt-3 border-t border-slate-800 space-y-2.5 text-xs">
              {consultationSummary && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-slate-200">
                  <div>
                    <span className="font-semibold text-teal-300">Encounter Summary: </span>
                    <span>{consultationSummary}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleRunSafetyCheck}
                    disabled={safetyChecking}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 bg-amber-300 hover:bg-amber-200 rounded-md whitespace-nowrap shrink-0"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>{safetyChecking ? "Checking..." : "Verify Drug Safety"}</span>
                  </button>
                </div>
              )}
              {aiUncertainties.length > 0 && (
                <div className="text-amber-200/95 bg-amber-950/40 border border-amber-800/50 rounded-md p-2.5">
                  <strong className="text-amber-200">Doctor Review Needed:</strong>{" "}
                  {aiUncertainties.join(" · ")}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Section 1: Patient Selector, Allergy Alert & Prior Consultation Summary */}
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
            <div>
              Consulting Doctor: <strong className="text-slate-900">{member.name}</strong>
            </div>
            <div className="mt-0.5 tabular-nums">
              {member.qualifications || "Physician"}
              {member.registrationNumber ? ` · Reg: ${member.registrationNumber}` : ""}
            </div>
          </div>
        </div>

        {selectedPatient && (
          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              <div>
                <span className="text-slate-500">Allergies: </span>
                <span
                  className={
                    selectedPatient.allergies?.length
                      ? "text-red-700 font-semibold"
                      : "text-slate-700"
                  }
                >
                  {selectedPatient.allergies?.length
                    ? selectedPatient.allergies.join(", ")
                    : "None documented"}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Conditions: </span>
                <span className="text-slate-800">
                  {selectedPatient.existingConditions || "None"}
                </span>
              </div>
              {selectedPatient.bloodGroup && (
                <div>
                  <span className="text-slate-500">Blood Group: </span>
                  <span className="text-slate-800 font-medium">{selectedPatient.bloodGroup}</span>
                </div>
              )}
              <div className="tabular-nums">
                <span className="text-slate-500">Prior Visits: </span>
                <span className="text-slate-800 font-medium">{patientVisitsCount}</span>
              </div>
            </div>

            {patientVisitsCount > 0 && (
              <button
                type="button"
                onClick={handleLoadPatientSummary}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-700 border border-teal-200 rounded-lg hover:bg-teal-50 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {showPatientSummary ? "Hide Consultation Summary" : "View AI Consultation Summary"}
                </span>
                {showPatientSummary ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>
        )}

        {showPatientSummary && selectedPatient && (
          <div className="pt-4 border-t border-slate-200 text-xs space-y-3">
            {loadingPatientSummary ? (
              <div className="text-slate-500">Synthesizing prior consultations for {selectedPatient.fullName}...</div>
            ) : localPatientSummary ? (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
                <p className="text-slate-800 leading-relaxed">{localPatientSummary.executiveSummary}</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-200">
                  <div>
                    <div className="font-semibold text-slate-700">Active / Past Diagnoses</div>
                    <div className="mt-1 text-slate-600">
                      {localPatientSummary.activeDiagnoses.length
                        ? localPatientSummary.activeDiagnoses.join(", ")
                        : "None recorded"}
                    </div>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-700">Recent Medications</div>
                    <div className="mt-1 text-slate-600">
                      {localPatientSummary.currentMedications.length
                        ? localPatientSummary.currentMedications.join(", ")
                        : "None recorded"}
                    </div>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-700">Vitals &amp; Alerts</div>
                    <div className="mt-1 text-slate-600">{localPatientSummary.keyVitalsTrend}</div>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </div>

      {/* Clinical Vitals */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">Vitals</h2>
          {aiFilledSections.has("vitals") && (
            <span className="text-xs font-medium text-teal-700">Auto-filled from voice</span>
          )}
        </div>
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
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            Clinical Assessment &amp; Diagnosis
          </h2>
          {(aiFilledSections.has("complaints") ||
            aiFilledSections.has("examination") ||
            aiFilledSections.has("diagnosis")) && (
            <span className="text-xs font-medium text-teal-700">Auto-filled from voice</span>
          )}
        </div>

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
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Medical History Snapshot
            </label>
            <textarea
              rows={2}
              disabled={isLocked}
              value={medicalHistorySnapshot}
              onChange={(e) => setMedicalHistorySnapshot(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Clinical Examination
            </label>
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
              placeholder="Search Diagnosis Master or speak diagnosis..."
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
            <label className="block text-xs font-medium text-slate-700 mb-1">
              ICD-10 Code (Optional)
            </label>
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
            <div className="flex items-center gap-3">
              <h2 className="text-base font-semibold text-slate-900">Rx Medications</h2>
              {aiFilledSections.has("medicines") && (
                <span className="text-xs font-medium text-teal-700">Auto-filled from voice</span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Speak medicines or search Drug Master for instant regimen defaults.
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
                  <span className="text-xs font-mono font-medium text-slate-500 tabular-nums">
                    Medicine #{index + 1}
                  </span>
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
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Medicine Name *
                    </label>
                    <input
                      type="text"
                      disabled={isLocked}
                      value={med.medicineName}
                      onFocus={() => setActiveDrugRow(med.id)}
                      onBlur={() =>
                        setTimeout(
                          () => setActiveDrugRow((cur) => (cur === med.id ? null : cur)),
                          180
                        )
                      }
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
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Generic Name
                    </label>
                    <input
                      type="text"
                      disabled={isLocked}
                      value={med.genericName ?? ""}
                      onChange={(e) => updateMedicineField(med.id, "genericName", e.target.value)}
                      className="w-full px-2.5 py-1.5 text-sm bg-white border border-slate-300 rounded-md disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Strength
                    </label>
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
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Dosage
                    </label>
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
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Route
                    </label>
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
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Frequency
                    </label>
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
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Duration
                    </label>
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
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Quantity
                    </label>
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
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Before / After Food
                    </label>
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
                  AI Clinical Safety Check (
                  {safetyResult.checkStatus === "partial"
                    ? "Partial Verification — Missing Info"
                    : "Review Complete"}
                  )
                </span>
              </div>
              <span className="text-xs text-slate-500">
                Decision support only — doctor verification required
              </span>
            </div>

            {safetyResult.alerts.length === 0 ? (
              <p className="text-xs text-slate-700">
                No major conflicts flagged from provided context. Note: {safetyResult.disclaimer}
              </p>
            ) : (
              <div className="space-y-2">
                {safetyResult.alerts.map((al: SafetyAlert, idx: number) => (
                  <div
                    key={`${al.title}-${idx}`}
                    className="bg-white border border-slate-200 rounded-lg p-3 text-xs space-y-1"
                  >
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

      {/* Investigations, Advice, Diet, Follow-Up & Summary */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">
            Investigations, Advice &amp; Follow-up
          </h2>
          {aiFilledSections.has("advice") && (
            <span className="text-xs font-medium text-teal-700">Auto-filled from voice</span>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Diet &amp; Lifestyle Instructions
            </label>
            <textarea
              rows={2}
              disabled={isLocked}
              value={dietInstructions}
              onChange={(e) => setDietInstructions(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Consultation Summary (Shown in Patient Chart)
            </label>
            <textarea
              rows={2}
              disabled={isLocked}
              value={consultationSummary}
              onChange={(e) => setConsultationSummary(e.target.value)}
              placeholder="Auto-generated concise summary of this visit..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Private Doctor Notes (Internal)
            </label>
            <textarea
              rows={2}
              disabled={isLocked}
              value={doctorNotes}
              onChange={(e) => setDoctorNotes(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
            />
          </div>
        </div>
      </div>

      {/* Prescription Attachments */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Attached Reports &amp; Documents
            </h2>
            <p className="text-xs text-slate-500">
              Private authenticated files linked to this patient and prescription.
            </p>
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
              <div
                key={att.id}
                className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-sm"
              >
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
              <h3 className="text-base font-semibold text-slate-900">
                Revision History · {rxNumber}
              </h3>
              <button
                type="button"
                onClick={() => setShowRevisionsModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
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
                      <span>
                        Version {rev.version} · {rev.changedByName || "Doctor"}
                      </span>
                    </div>
                    <p className="text-slate-600">{rev.changeReason}</p>
                    {rev.snapshotSummary && (
                      <p className="font-mono text-[11px] text-slate-500 break-words">
                        {rev.snapshotSummary}
                      </p>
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
