import { useCallback, useState } from "react";
import {
  BarChart3,
  BookOpen,
  Calendar,
  ClipboardList,
  FilePlus2,
  LayoutDashboard,
  LogOut,
  Menu,
  Pill,
  Settings,
  Stethoscope,
  Users,
  X,
} from "lucide-react";
import { fetchClinicBundle, getAuthToken, setAuthToken } from "./lib/apiClient";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { ToastContainer, type ToastItem } from "./components/Toast";
import { LoginView } from "./components/LoginView";
import { DashboardView } from "./components/DashboardView";
import { PatientsView } from "./components/PatientsView";
import { AppointmentsView } from "./components/AppointmentsView";
import { PrescriptionEditorView } from "./components/PrescriptionEditorView";
import { PrescriptionsListView } from "./components/PrescriptionsListView";
import { MastersView } from "./components/MastersView";
import { FollowUpsReportsView } from "./components/FollowUpsReportsView";
import { SettingsUsersView } from "./components/SettingsUsersView";
import { PrintPreviewModal } from "./components/PrintPreviewModal";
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
  PrescriptionTemplate,
} from "./types";

type NavKey =
  | "dashboard"
  | "patients"
  | "appointments"
  | "prescriptions"
  | "editor"
  | "drugs"
  | "diagnoses"
  | "reports"
  | "settings";

function AppShell() {
  const [authenticated, setAuthenticated] = useState(false);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);

  const [clinic, setClinic] = useState<Clinic | null>(null);
  const [member, setMember] = useState<ClinicMember | null>(null);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [drugs, setDrugs] = useState<DrugMaster[]>([]);
  const [diagnoses, setDiagnoses] = useState<DiagnosisMaster[]>([]);
  const [templates, setTemplates] = useState<PrescriptionTemplate[]>([]);
  const [attachments, setAttachments] = useState<AttachmentMeta[]>([]);
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [patientSummaries, setPatientSummaries] = useState<
    Record<string, PatientConsultationSummary>
  >({});

  const [activeNav, setActiveNav] = useState<NavKey>("dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Editor context
  const [editorRx, setEditorRx] = useState<Prescription | null>(null);
  const [editorPatient, setEditorPatient] = useState<Patient | null>(null);
  const [editorAppointment, setEditorAppointment] = useState<Appointment | null>(null);
  const [editorKey, setEditorKey] = useState(1);

  // Print preview modal
  const [previewRx, setPreviewRx] = useState<Prescription | null>(null);

  // Notifications
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const notify = useCallback((type: "success" | "error" | "info", message: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const handleSignOut = useCallback(() => {
    setAuthToken(null);
    setAuthenticated(false);
    setClinic(null);
    setMember(null);
    setPatientSummaries({});
    setActiveNav("dashboard");
  }, []);

  const loadWorkspace = useCallback(async () => {
    if (!getAuthToken()) {
      setAuthenticated(false);
      return;
    }
    setWorkspaceLoading(true);
    try {
      const bundle = await fetchClinicBundle();
      setClinic(bundle.clinic);
      setMember(bundle.doctor);
      setPatients(bundle.patients);
      setAppointments(bundle.appointments);
      setPrescriptions(bundle.prescriptions);
      setDrugs(bundle.drugs);
      setDiagnoses(bundle.diagnoses);
      setTemplates(bundle.templates);
      setAttachments(bundle.attachments);
      setFollowUps(bundle.followUps);
      setPatientSummaries(bundle.patientSummaries ?? {});
      setAuthenticated(true);
    } catch (err) {
      notify(
        "error",
        err instanceof Error ? err.message : "Failed to load clinic workspace."
      );
      setAuthToken(null);
      setAuthenticated(false);
    } finally {
      setWorkspaceLoading(false);
    }
  }, [notify]);

  const refreshData = useCallback(async () => {
    await loadWorkspace();
  }, [loadWorkspace]);

  const openBlankEditor = (
    patient: Patient | null = null,
    appointment: Appointment | null = null
  ) => {
    setEditorRx(null);
    setEditorPatient(patient);
    setEditorAppointment(appointment);
    setEditorKey((k) => k + 1);
    setActiveNav("editor");
    setMobileMenuOpen(false);
  };

  const openExistingPrescription = (rx: Prescription) => {
    setEditorRx(rx);
    setEditorPatient(patients.find((p) => p.id === rx.patientId) ?? null);
    setEditorAppointment(null);
    setEditorKey((k) => k + 1);
    setActiveNav("editor");
    setMobileMenuOpen(false);
  };

  const reusePrescriptionAsDraft = (rx: Prescription) => {
    const cloned: Prescription = {
      ...rx,
      id: "",
      rxNumber: "",
      status: "draft",
      version: 1,
      approvedAt: "",
      approvedByUid: "",
      appointmentId: "",
      parentPrescriptionId: rx.id,
    };
    setEditorRx(cloned);
    setEditorPatient(patients.find((p) => p.id === rx.patientId) ?? null);
    setEditorAppointment(null);
    setEditorKey((k) => k + 1);
    setActiveNav("editor");
    notify("info", `Loaded ${rx.rxNumber} into a new editable draft.`);
  };

  if (workspaceLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm text-slate-600">Loading EVD Rx workspace...</div>
      </div>
    );
  }

  if (!authenticated || !clinic || !member) {
    return (
      <>
        <LoginView onAuthenticated={loadWorkspace} notify={notify} />
        <ToastContainer
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
      </>
    );
  }

  const members = [member];

  const navItems: Array<{
    key: NavKey;
    label: string;
    icon: typeof LayoutDashboard;
  }> = [
    { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
    { key: "patients", label: "Patients", icon: Users },
    { key: "appointments", label: "Appointments", icon: Calendar },
    { key: "editor", label: "Write Prescription", icon: FilePlus2 },
    { key: "prescriptions", label: "Prescriptions", icon: ClipboardList },
    { key: "drugs", label: "Drug Master", icon: Pill },
    { key: "diagnoses", label: "Diagnosis Master", icon: BookOpen },
    { key: "reports", label: "Follow-ups & Reports", icon: BarChart3 },
    { key: "settings", label: "Settings", icon: Settings },
  ];

  const navTitleMap: Record<NavKey, string> = {
    dashboard: "Dashboard",
    patients: "Patients",
    appointments: "Appointments",
    editor: "Prescription Editor",
    prescriptions: "Prescriptions",
    drugs: "Drug Master",
    diagnoses: "Diagnosis Master",
    reports: "Follow-ups & Reports",
    settings: "Settings",
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:w-64 lg:flex-col bg-white border-r border-slate-200 shrink-0">
        <div className="h-16 px-5 border-b border-slate-200 flex items-center gap-2.5">
          <Stethoscope className="w-5 h-5 text-teal-700 shrink-0" />
          <span className="font-semibold text-slate-900 tracking-tight truncate">
            {clinic.name}
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  if (item.key === "editor" && activeNav !== "editor") {
                    openBlankEditor();
                  } else {
                    setActiveNav(item.key);
                  }
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? "bg-teal-50 text-teal-800"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? "text-teal-700" : "text-slate-400"
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="min-w-0">
            <div className="text-sm font-medium text-slate-900 truncate">
              {member.name}
            </div>
            <div className="text-xs text-slate-500 truncate">
              {member.qualifications || "Clinic Physician"}
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Mobile / Tablet Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[80vw] bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Stethoscope className="w-5 h-5 text-teal-700" />
                <span className="font-semibold text-slate-900 truncate">
                  {clinic.name}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="text-slate-500 p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      if (item.key === "editor") {
                        openBlankEditor();
                      } else {
                        setActiveNav(item.key);
                        setMobileMenuOpen(false);
                      }
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      active
                        ? "bg-teal-50 text-teal-800"
                        : "text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="no-print h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm text-slate-500 truncate">
              <span className="font-semibold text-slate-900 whitespace-nowrap">
                EVD Rx
              </span>
              <span aria-hidden="true">/</span>
              <span className="text-slate-700 truncate">
                {navTitleMap[activeNav]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeNav !== "editor" && (
              <button
                type="button"
                onClick={() => openBlankEditor()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>New Voice Rx</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1280px] w-full mx-auto">
          {activeNav === "dashboard" && (
            <DashboardView
              member={member}
              patients={patients}
              appointments={appointments}
              prescriptions={prescriptions}
              followUps={followUps}
              patientSummaries={patientSummaries}
              onNavigate={(tab) => {
                if (tab === "editor") {
                  openBlankEditor();
                } else {
                  setActiveNav(tab as NavKey);
                }
              }}
              onStartConsultationFromAppointment={(appt) => {
                const pat = patients.find((p) => p.id === appt.patientId) ?? null;
                openBlankEditor(pat, appt);
              }}
              onNewPrescriptionForPatient={(pat) => openBlankEditor(pat, null)}
              onOpenPrescription={openExistingPrescription}
            />
          )}

          {activeNav === "patients" && (
            <PatientsView
              clinicId={clinic.id}
              member={member}
              patients={patients}
              prescriptions={prescriptions}
              attachments={attachments}
              patientSummaries={patientSummaries}
              onSummaryUpdated={(summary) =>
                setPatientSummaries((prev) => ({ ...prev, [summary.patientId]: summary }))
              }
              onRefresh={refreshData}
              onStartPrescription={(pat) => openBlankEditor(pat, null)}
              onReusePrescription={reusePrescriptionAsDraft}
              onOpenPrescription={openExistingPrescription}
              notify={notify}
            />
          )}

          {activeNav === "appointments" && (
            <AppointmentsView
              clinicId={clinic.id}
              member={member}
              members={members}
              patients={patients}
              appointments={appointments}
              onRefresh={refreshData}
              onConvertToConsultation={(appt) => {
                const pat = patients.find((p) => p.id === appt.patientId) ?? null;
                openBlankEditor(pat, appt);
              }}
              notify={notify}
            />
          )}

          {activeNav === "editor" && (
            <PrescriptionEditorView
              key={editorKey}
              clinic={clinic}
              member={member}
              patients={patients}
              prescriptions={prescriptions}
              patientSummaries={patientSummaries}
              drugs={drugs}
              diagnoses={diagnoses}
              attachments={attachments}
              initialPrescription={editorRx}
              initialPatient={editorPatient}
              initialAppointment={editorAppointment}
              onSaved={async () => {
                await refreshData();
              }}
              onOpenPrintPreview={(rx) => setPreviewRx(rx)}
              notify={notify}
            />
          )}

          {activeNav === "prescriptions" && (
            <PrescriptionsListView
              member={member}
              prescriptions={prescriptions}
              onNewPrescription={() => openBlankEditor()}
              onOpenPrescription={openExistingPrescription}
              onReuseAsDraft={reusePrescriptionAsDraft}
              onPrintPreview={(rx) => setPreviewRx(rx)}
            />
          )}

          {(activeNav === "drugs" || activeNav === "diagnoses") && (
            <MastersView
              mode={activeNav}
              clinicId={clinic.id}
              member={member}
              drugs={drugs}
              diagnoses={diagnoses}
              onRefresh={refreshData}
              notify={notify}
            />
          )}

          {activeNav === "reports" && (
            <FollowUpsReportsView
              clinic={clinic}
              members={members}
              patients={patients}
              appointments={appointments}
              prescriptions={prescriptions}
              followUps={followUps}
              onRefresh={refreshData}
              notify={notify}
            />
          )}

          {activeNav === "settings" && (
            <SettingsUsersView
              clinic={clinic}
              member={member}
              onRefresh={refreshData}
              notify={notify}
            />
          )}
        </main>
      </div>

      {previewRx && (
        <PrintPreviewModal
          prescription={previewRx}
          clinic={clinic}
          member={member}
          members={members}
          templates={templates}
          onClose={() => setPreviewRx(null)}
          onRefresh={refreshData}
          notify={notify}
        />
      )}

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppShell />
    </ErrorBoundary>
  );
}
