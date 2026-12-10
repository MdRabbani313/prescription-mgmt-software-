import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import {
  AlertCircle,
  Download,
  FileText,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  X,
} from "lucide-react";
import {
  createPatient,
  deleteAttachment,
  downloadAttachment,
  generatePatientSummaryAi,
  updatePatient,
  uploadAttachment,
} from "../lib/apiClient";
import type {
  AttachmentMeta,
  ClinicMember,
  Patient,
  PatientConsultationSummary,
  Prescription,
} from "../types";

interface PatientsViewProps {
  clinicId: string;
  member: ClinicMember;
  patients: Patient[];
  prescriptions: Prescription[];
  attachments: AttachmentMeta[];
  patientSummaries: Record<string, PatientConsultationSummary>;
  onSummaryUpdated: (summary: PatientConsultationSummary) => void;
  onRefresh: () => Promise<void>;
  onStartPrescription: (patient: Patient) => void;
  onReusePrescription: (rx: Prescription) => void;
  onOpenPrescription: (rx: Prescription) => void;
  notify: (type: "success" | "error" | "info", message: string) => void;
}

export function PatientsView({
  member,
  patients,
  prescriptions,
  attachments,
  patientSummaries,
  onSummaryUpdated,
  onRefresh,
  onStartPrescription,
  onReusePrescription,
  onOpenPrescription,
  notify,
}: PatientsViewProps) {
  const [search, setSearch] = useState("");
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(
    patients[0]?.id ?? null
  );
  const [showForm, setShowForm] = useState(false);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [summaryLoadingId, setSummaryLoadingId] = useState<string | null>(null);

  // Form fields
  const [fullName, setFullName] = useState("");
  const [age, setAge] = useState("32");
  const [dob, setDob] = useState("");
  const [gender, setGender] = useState<"Male" | "Female" | "Other">("Male");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [bloodGroup, setBloodGroup] = useState("");
  const [allergiesText, setAllergiesText] = useState("");
  const [medicalHistory, setMedicalHistory] = useState("");
  const [existingConditions, setExistingConditions] = useState("");
  const [emergencyContact, setEmergencyContact] = useState("");

  const canWritePatient = member.role !== "assistant";
  const canPrescribe = member.role === "super_admin" || member.role === "doctor";

  const filteredPatients = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.mobile.toLowerCase().includes(q) ||
        p.patientCode.toLowerCase().includes(q)
    );
  }, [patients, search]);

  const selectedPatient =
    patients.find((p) => p.id === selectedPatientId) ?? filteredPatients[0] ?? null;

  const patientPrescriptions = useMemo(() => {
    if (!selectedPatient) return [];
    return prescriptions.filter((rx) => rx.patientId === selectedPatient.id);
  }, [prescriptions, selectedPatient]);

  const patientAttachments = useMemo(() => {
    if (!selectedPatient) return [];
    return attachments.filter((a) => a.patientId === selectedPatient.id);
  }, [attachments, selectedPatient]);

  const selectedSummary = selectedPatient ? patientSummaries[selectedPatient.id] ?? null : null;

  // Automatically generate/refresh AI consultation summary whenever a patient is selected
  useEffect(() => {
    if (!selectedPatient) return;
    const existing = patientSummaries[selectedPatient.id];
    const isUpToDate =
      existing && existing.prescriptionCountSnapshot === patientPrescriptions.length;
    if (isUpToDate) return;

    let cancelled = false;
    setSummaryLoadingId(selectedPatient.id);
    generatePatientSummaryAi(selectedPatient.id, false)
      .then((summary) => {
        if (!cancelled) {
          onSummaryUpdated(summary);
        }
      })
      .catch(() => {
        // Silent fallback if AI key isn't configured yet; user can still click Refresh Summary
      })
      .finally(() => {
        if (!cancelled) {
          setSummaryLoadingId((cur) => (cur === selectedPatient.id ? null : cur));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedPatient, patientPrescriptions.length, patientSummaries, onSummaryUpdated]);

  const handleRefreshSummary = async () => {
    if (!selectedPatient) return;
    setSummaryLoadingId(selectedPatient.id);
    try {
      const summary = await generatePatientSummaryAi(selectedPatient.id, true);
      onSummaryUpdated(summary);
      notify("success", `Updated consultation summary for ${selectedPatient.fullName}.`);
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Could not generate consultation summary.");
    } finally {
      setSummaryLoadingId(null);
    }
  };

  const duplicateWarning = useMemo(() => {
    if (!showForm) return null;
    const cleanMobile = mobile.replace(/\D/g, "");
    if (cleanMobile.length < 6) return null;
    return patients.find(
      (p) =>
        p.id !== editingPatient?.id &&
        p.mobile.replace(/\D/g, "") === cleanMobile
    );
  }, [showForm, mobile, patients, editingPatient]);

  const openCreateModal = () => {
    setEditingPatient(null);
    setFullName("");
    setAge("");
    setDob("");
    setGender("Male");
    setMobile("");
    setEmail("");
    setAddress("");
    setBloodGroup("");
    setAllergiesText("");
    setMedicalHistory("");
    setExistingConditions("");
    setEmergencyContact("");
    setShowForm(true);
  };

  const openEditModal = (p: Patient) => {
    setEditingPatient(p);
    setFullName(p.fullName);
    setAge(String(p.age));
    setDob(p.dob ?? "");
    setGender(p.gender);
    setMobile(p.mobile);
    setEmail(p.email ?? "");
    setAddress(p.address ?? "");
    setBloodGroup(p.bloodGroup ?? "");
    setAllergiesText((p.allergies ?? []).join(", "));
    setMedicalHistory(p.medicalHistory ?? "");
    setExistingConditions(p.existingConditions ?? "");
    setEmergencyContact(p.emergencyContact ?? "");
    setShowForm(true);
  };

  const handleSavePatient = async (e: FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !mobile.trim() || !age) {
      notify("error", "Full name, age, and mobile number are required.");
      return;
    }
    if (duplicateWarning) {
      notify(
        "error",
        `Duplicate patient detected: ${duplicateWarning.fullName} (${duplicateWarning.patientCode}) already uses this mobile number.`
      );
      return;
    }

    setSaving(true);
    try {
      const allergies = allergiesText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 20);

      const payload = {
        fullName,
        age: Number(age),
        dob,
        gender,
        mobile,
        email,
        address,
        bloodGroup,
        allergies,
        medicalHistory,
        existingConditions,
        emergencyContact,
      };
      const saved = editingPatient
        ? await updatePatient(editingPatient.id, payload)
        : await createPatient(payload);

      notify(
        "success",
        editingPatient ? "Patient record updated." : `Patient registered (${saved.patientCode}).`
      );
      setShowForm(false);
      setSelectedPatientId(saved.id);
      await onRefresh();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Failed to save patient.");
    } finally {
      setSaving(false);
    }
  };

  const handleUploadAttachment = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedPatient) return;
    e.target.value = "";
    setUploading(true);
    try {
      const att = await uploadAttachment(file, selectedPatient.id);
      notify("success", `Uploaded ${att.fileName}.`);
      await onRefresh();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Attachment upload failed.");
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
      await onRefresh();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Could not delete attachment.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Patients &amp; Consultation Summaries
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Search registry, review AI longitudinal consultation summaries for every patient, and inspect Rx history.
          </p>
        </div>
        {canWritePatient && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-4 h-4" />
            <span>Register Patient</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Patient Directory List */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, mobile, or EVD-P-ID..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          </div>

          {filteredPatients.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              {patients.length === 0 ? "No patients registered yet." : "No matching patients found."}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[720px] overflow-y-auto">
              {filteredPatients.map((p) => {
                const active = selectedPatient?.id === p.id;
                const rxList = prescriptions.filter((rx) => rx.patientId === p.id);
                const latestRx = rxList[0];
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPatientId(p.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors ${
                      active ? "bg-teal-50/80" : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {p.fullName}
                      </span>
                      <span className="text-xs font-mono text-slate-500 tabular-nums shrink-0">
                        {p.patientCode}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-600 tabular-nums">
                      {p.age}y / {p.gender} · {p.mobile}
                    </div>
                    <div className="mt-1 text-xs text-slate-500 truncate tabular-nums">
                      {rxList.length === 0
                        ? "0 consultations"
                        : `${rxList.length} ${rxList.length === 1 ? "visit" : "visits"} · ${
                            latestRx?.diagnosis || latestRx?.chiefComplaints || "General OPD"
                          }`}
                    </div>
                    {p.allergies && p.allergies.length > 0 && (
                      <div className="mt-1 text-xs text-red-700 font-medium truncate">
                        Allergies: {p.allergies.join(", ")}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Patient Profile, AI Consultation Summary & History */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          {!selectedPatient ? (
            <div className="p-12 text-center text-sm text-slate-500">
              Select a patient from the directory or register a new patient.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              <div className="p-6 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                <div>
                  <div className="text-xs font-mono text-teal-700 tabular-nums">
                    {selectedPatient.patientCode}
                  </div>
                  <h2 className="mt-1 text-xl font-semibold text-slate-900">
                    {selectedPatient.fullName}
                  </h2>
                  <div className="mt-1 text-sm text-slate-600 tabular-nums">
                    {selectedPatient.age} years · {selectedPatient.gender} · {selectedPatient.mobile}
                    {selectedPatient.bloodGroup ? ` · Blood Group ${selectedPatient.bloodGroup}` : ""}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {canWritePatient && (
                    <button
                      type="button"
                      onClick={() => openEditModal(selectedPatient)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                  )}
                  {canPrescribe && (
                    <button
                      type="button"
                      onClick={() => onStartPrescription(selectedPatient)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>New Voice Rx</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Clinical Baseline & Allergies */}
              <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div>
                  <div className="text-xs font-medium text-slate-500">Known Allergies</div>
                  <div
                    className={`mt-1 ${
                      selectedPatient.allergies?.length
                        ? "text-red-700 font-medium"
                        : "text-slate-700"
                    }`}
                  >
                    {selectedPatient.allergies?.length
                      ? selectedPatient.allergies.join(", ")
                      : "No known drug allergies recorded"}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-medium text-slate-500">Existing Conditions</div>
                  <div className="mt-1 text-slate-800">
                    {selectedPatient.existingConditions || "None recorded"}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-medium text-slate-500">Medical History</div>
                  <div className="mt-1 text-slate-800">
                    {selectedPatient.medicalHistory || "No past history recorded"}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-medium text-slate-500">Contact &amp; Emergency</div>
                  <div className="mt-1 text-slate-800">
                    {selectedPatient.address || "—"}
                    {selectedPatient.emergencyContact
                      ? ` · Emergency: ${selectedPatient.emergencyContact}`
                      : ""}
                  </div>
                </div>
              </div>

              {/* AI Consultation Summary for this Patient */}
              <div className="p-6 bg-slate-50/70 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-teal-700 shrink-0" />
                    <h3 className="text-sm font-semibold text-slate-900">
                      AI Consultation Summary
                    </h3>
                    {selectedSummary?.updatedAt && (
                      <span className="text-xs text-slate-500 tabular-nums">
                        · Updated {new Date(selectedSummary.updatedAt).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleRefreshSummary}
                    disabled={summaryLoadingId === selectedPatient.id}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-700 bg-white border border-teal-200 rounded-lg hover:bg-teal-50 disabled:opacity-50 whitespace-nowrap self-start sm:self-auto"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${
                        summaryLoadingId === selectedPatient.id ? "animate-spin" : ""
                      }`}
                    />
                    <span>
                      {summaryLoadingId === selectedPatient.id ? "Summarizing..." : "Refresh Summary"}
                    </span>
                  </button>
                </div>

                {summaryLoadingId === selectedPatient.id && !selectedSummary ? (
                  <div className="space-y-2 py-2">
                    <div className="h-4 bg-slate-200 rounded w-3/4" />
                    <div className="h-4 bg-slate-200 rounded w-1/2" />
                  </div>
                ) : selectedSummary ? (
                  <div className="space-y-4">
                    <p className="text-sm text-slate-800 leading-relaxed">
                      {selectedSummary.executiveSummary}
                    </p>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-slate-200 text-xs">
                      <div>
                        <div className="font-semibold text-slate-700">Diagnoses Tracked</div>
                        <div className="mt-1 text-slate-600 leading-relaxed">
                          {selectedSummary.activeDiagnoses.length > 0
                            ? selectedSummary.activeDiagnoses.join(" · ")
                            : "No diagnoses recorded yet"}
                        </div>
                      </div>
                      <div>
                        <div className="font-semibold text-slate-700">Current / Recent Meds</div>
                        <div className="mt-1 text-slate-600 leading-relaxed">
                          {selectedSummary.currentMedications.length > 0
                            ? selectedSummary.currentMedications.join(" · ")
                            : "No prescriptions issued yet"}
                        </div>
                      </div>
                      <div>
                        <div className="font-semibold text-slate-700">Vitals &amp; Follow-up Notes</div>
                        <div className="mt-1 text-slate-600 leading-relaxed">
                          {selectedSummary.keyVitalsTrend}
                          {selectedSummary.clinicalAlertsAndFollowUps
                            ? ` — ${selectedSummary.clinicalAlertsAndFollowUps}`
                            : ""}
                        </div>
                      </div>
                    </div>

                    {selectedSummary.visitTimeline.length > 0 && (
                      <div className="pt-3 border-t border-slate-200 space-y-2">
                        <div className="text-xs font-semibold text-slate-700">
                          Visit-by-Visit Summary Timeline
                        </div>
                        <div className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-lg">
                          {selectedSummary.visitTimeline.map((vt, idx) => {
                            const matchedRx = patientPrescriptions.find(
                              (r) => r.rxNumber === vt.rxNumber
                            );
                            return (
                              <div
                                key={`${vt.rxNumber}-${idx}`}
                                className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 font-medium text-slate-900">
                                    <span className="font-mono text-slate-500 tabular-nums">
                                      {vt.date || "—"}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className="font-mono text-teal-700 tabular-nums">
                                      {vt.rxNumber}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className="truncate">{vt.headline}</span>
                                  </div>
                                  <div className="text-slate-600 mt-0.5">{vt.outcomeOrPlan}</div>
                                </div>
                                {matchedRx && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenPrescription(matchedRx)}
                                    className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0"
                                  >
                                    Open Rx
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-slate-600">
                    Click &ldquo;Refresh Summary&rdquo; to generate an AI clinical summary across this patient&apos;s visits.
                  </p>
                )}
              </div>

              {/* Prescription History */}
              <div className="p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Consultation &amp; Prescription History ({patientPrescriptions.length})
                  </h3>
                </div>
                {patientPrescriptions.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    No consultations recorded for this patient yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                    {patientPrescriptions.map((rx) => (
                      <div
                        key={rx.id}
                        className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                            <span className="font-mono tabular-nums">{rx.rxNumber}</span>
                            <span className="text-xs text-slate-500">·</span>
                            <span
                              className={
                                rx.status === "approved"
                                  ? "text-xs text-emerald-700 font-medium"
                                  : rx.status === "amended"
                                  ? "text-xs text-sky-700 font-medium"
                                  : "text-xs text-amber-700 font-medium"
                              }
                            >
                              {rx.status === "approved"
                                ? "Approved"
                                : rx.status === "amended"
                                ? `Amended v${rx.version}`
                                : "Draft"}
                            </span>
                          </div>
                          <div className="text-xs text-slate-600 mt-0.5 truncate">
                            {rx.consultationSummary ||
                              `${rx.diagnosis || rx.chiefComplaints || "General consultation"} · ${
                                (rx.medicines ?? []).length
                              } medicines`}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => onOpenPrescription(rx)}
                            className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                          >
                            View
                          </button>
                          {canPrescribe && (
                            <button
                              type="button"
                              onClick={() => onReusePrescription(rx)}
                              className="px-3 py-1.5 text-xs font-medium text-teal-700 border border-teal-200 rounded-lg hover:bg-teal-50"
                            >
                              Reuse as Draft
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Patient Documents & Lab Reports */}
              <div className="p-6 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Patient Documents &amp; Reports ({patientAttachments.length})
                  </h3>
                  {canWritePatient && (
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-700 border border-teal-200 rounded-lg hover:bg-teal-50 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploading ? "Uploading..." : "Upload File"}</span>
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

                {patientAttachments.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Supported formats: PDF, JPG, PNG, DOCX, TXT (private authenticated storage).
                  </p>
                ) : (
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                    {patientAttachments.map((att) => (
                      <div
                        key={att.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FileText className="w-4 h-4 text-slate-400 shrink-0" />
                          <div className="min-w-0">
                            <div className="text-sm text-slate-800 truncate">{att.fileName}</div>
                            <div className="text-xs text-slate-500 tabular-nums">
                              {(att.fileSize / 1024).toFixed(1)} KB · Uploaded by{" "}
                              {att.uploadedByName || "Staff"}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleDownloadAttachment(att)}
                            className="p-1.5 text-slate-600 hover:text-teal-700"
                            title="Download"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          {canPrescribe && (
                            <button
                              type="button"
                              onClick={() => handleDeleteAttachment(att)}
                              className="p-1.5 text-slate-400 hover:text-red-600"
                              title="Delete attachment"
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
            </div>
          )}
        </div>
      </div>

      {/* Register / Edit Patient Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-6 space-y-5 my-8">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">
                {editingPatient
                  ? `Edit Patient · ${editingPatient.patientCode}`
                  : "Register New Patient"}
              </h2>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {duplicateWarning && (
              <div className="flex items-start gap-2.5 p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  Existing patient found with this mobile number:{" "}
                  <strong>{duplicateWarning.fullName}</strong> ({duplicateWarning.patientCode}).
                  Please select the existing record to avoid duplicates.
                </div>
              </div>
            )}

            <form onSubmit={handleSavePatient} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Age (years) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={140}
                    required
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Date of Birth
                  </label>
                  <input
                    type="date"
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Gender *</label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as "Male" | "Female" | "Other")}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Mobile Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Blood Group
                  </label>
                  <select
                    value={bloodGroup}
                    onChange={(e) => setBloodGroup(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    <option value="">Not specified</option>
                    <option value="A+">A+</option>
                    <option value="A-">A-</option>
                    <option value="B+">B+</option>
                    <option value="B-">B-</option>
                    <option value="AB+">AB+</option>
                    <option value="AB-">AB-</option>
                    <option value="O+">O+</option>
                    <option value="O-">O-</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Known Allergies (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={allergiesText}
                    onChange={(e) => setAllergiesText(e.target.value)}
                    placeholder="e.g., Penicillin, Sulfa drugs, NSAIDs"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Existing Conditions
                  </label>
                  <input
                    type="text"
                    value={existingConditions}
                    onChange={(e) => setExistingConditions(e.target.value)}
                    placeholder="e.g., Type 2 Diabetes, Hypertension, CKD Stage 2"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Medical History
                  </label>
                  <textarea
                    rows={2}
                    value={medicalHistory}
                    onChange={(e) => setMedicalHistory(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Emergency Contact
                  </label>
                  <input
                    type="text"
                    value={emergencyContact}
                    onChange={(e) => setEmergencyContact(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || Boolean(duplicateWarning)}
                  className="px-5 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg"
                >
                  {saving ? "Saving..." : editingPatient ? "Save Changes" : "Register Patient"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
