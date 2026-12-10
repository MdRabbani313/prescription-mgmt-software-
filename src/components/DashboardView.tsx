import { ArrowRight, CalendarPlus, Mic, UserPlus } from "lucide-react";
import type {
  Appointment,
  ClinicMember,
  FollowUp,
  Patient,
  PatientConsultationSummary,
  Prescription,
} from "../types";

interface DashboardViewProps {
  member: ClinicMember;
  patients: Patient[];
  appointments: Appointment[];
  prescriptions: Prescription[];
  followUps: FollowUp[];
  patientSummaries: Record<string, PatientConsultationSummary>;
  onNavigate: (tab: string) => void;
  onStartConsultationFromAppointment: (appt: Appointment) => void;
  onNewPrescriptionForPatient: (patient: Patient) => void;
  onOpenPrescription: (rx: Prescription) => void;
}

export function DashboardView({
  member,
  patients,
  appointments,
  prescriptions,
  followUps,
  patientSummaries,
  onNavigate,
  onStartConsultationFromAppointment,
  onNewPrescriptionForPatient,
  onOpenPrescription,
}: DashboardViewProps) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const todaysAppointments = appointments.filter((a) => a.appointmentDate === todayStr);
  const todaysConsultations = prescriptions.filter((rx) => {
    const dt = rx.approvedAt || "";
    return dt.startsWith(todayStr);
  });
  const pendingFollowUps = followUps.filter((f) => f.status === "Scheduled");
  const canPrescribe = member.role === "super_admin" || member.role === "doctor";
  const canRegister = member.role !== "assistant";

  return (
    <div className="space-y-8">
      {/* Voice-First Clinical Hero */}
      <section className="bg-slate-900 text-white rounded-2xl border border-slate-800 p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-7 space-y-4">
          <div className="text-xs font-medium text-teal-400">
            {member.name} · {member.qualifications || "Clinic Physician"}
          </div>
          <h1
            className="text-2xl sm:text-3xl font-semibold tracking-tight text-white leading-tight"
            style={{ textWrap: "balance" }}
          >
            From Doctor&apos;s Voice to Digital Prescription
          </h1>
          <p className="text-sm text-slate-300 max-w-xl leading-relaxed">
            Speak naturally during OPD consultations — vitals, complaints, diagnosis, medicines,
            investigations, and patient consultation summaries populate automatically.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            {canPrescribe && (
              <button
                type="button"
                onClick={() => onNavigate("editor")}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-teal-600 hover:bg-teal-500 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Mic className="w-4 h-4" />
                <span>Start Voice Consultation</span>
              </button>
            )}
            {canRegister && (
              <button
                type="button"
                onClick={() => onNavigate("patients")}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-4 h-4 text-slate-300" />
                <span>Register Patient</span>
              </button>
            )}
            {canRegister && (
              <button
                type="button"
                onClick={() => onNavigate("appointments")}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <CalendarPlus className="w-4 h-4 text-slate-300" />
                <span>Book Appointment</span>
              </button>
            )}
          </div>
        </div>

        {/* Vector Voice-to-Prescription Schematic */}
        <div className="lg:col-span-5 bg-slate-950/70 border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium text-slate-200">Voice-to-Rx Pipeline</span>
            <span className="font-mono text-teal-400">01 → 02 → 03</span>
          </div>
          <svg
            viewBox="0 0 360 88"
            className="w-full h-20"
            role="img"
            aria-label="Doctor voice waveform translating into structured digital prescription"
          >
            {/* Acoustic waveform */}
            <g fill="#2dd4bf">
              {[18, 32, 48, 26, 62, 74, 44, 68, 52, 30, 58, 40, 22].map((h, i) => (
                <rect
                  key={i}
                  x={10 + i * 9}
                  y={44 - h / 2}
                  width="4"
                  height={h}
                  rx="2"
                  opacity={0.45 + (i % 3) * 0.2}
                />
              ))}
            </g>
            {/* Connector line */}
            <path
              d="M 136 44 L 184 44"
              stroke="#475569"
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />
            <polygon points="184,40 192,44 184,48" fill="#2dd4bf" />
            {/* Structured Rx Sheet */}
            <rect
              x="202"
              y="8"
              width="148"
              height="72"
              rx="8"
              fill="#0f172a"
              stroke="#334155"
              strokeWidth="1.2"
            />
            <text x="216" y="27" fill="#2dd4bf" fontSize="11" fontWeight="600" fontFamily="monospace">
              Rx
            </text>
            <rect x="240" y="19" width="94" height="6" rx="3" fill="#334155" />
            <rect x="216" y="38" width="118" height="5" rx="2.5" fill="#1e293b" />
            <rect x="216" y="49" width="96" height="5" rx="2.5" fill="#1e293b" />
            <rect x="216" y="60" width="84" height="5" rx="2.5" fill="#0d9488" opacity="0.7" />
          </svg>
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800 text-[11px] text-slate-300">
            <div>
              <div className="font-semibold text-white">01. Speak</div>
              <div className="text-slate-400">Any OPD language</div>
            </div>
            <div>
              <div className="font-semibold text-white">02. Auto-Fill</div>
              <div className="text-slate-400">Vitals, Dx &amp; Meds</div>
            </div>
            <div>
              <div className="font-semibold text-white">03. Summarize</div>
              <div className="text-slate-400">Patient PDF &amp; Chart</div>
            </div>
          </div>
        </div>
      </section>

      {/* 4 KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Total Patients</div>
          <div className="mt-2 text-3xl font-semibold text-slate-900 tabular-nums">
            {patients.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">Active clinic registry</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Today&apos;s Appointments</div>
          <div className="mt-2 text-3xl font-semibold text-slate-900 tabular-nums">
            {todaysAppointments.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">{todayStr}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Total Prescriptions</div>
          <div className="mt-2 text-3xl font-semibold text-slate-900 tabular-nums">
            {prescriptions.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">Drafts &amp; signed records</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Today&apos;s Consultations</div>
          <div className="mt-2 text-3xl font-semibold text-slate-900 tabular-nums">
            {todaysConsultations.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">Approved today</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Today's Appointments Queue */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Today&apos;s Appointment Queue
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">Scheduled OPD visits for {todayStr}</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("appointments")}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
            >
              View all
            </button>
          </div>

          {todaysAppointments.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-slate-600">No appointments booked for today yet.</p>
              {canRegister && (
                <button
                  type="button"
                  onClick={() => onNavigate("appointments")}
                  className="mt-3 px-4 py-2 text-xs font-medium text-teal-700 border border-teal-200 rounded-lg hover:bg-teal-50"
                >
                  Book Today&apos;s First Visit
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {todaysAppointments.slice(0, 8).map((appt) => (
                <div
                  key={appt.id}
                  className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                      <span className="truncate">{appt.patientName || "Patient"}</span>
                      <span className="text-xs font-mono text-slate-500 tabular-nums">
                        {appt.patientCode}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                      <span className="font-mono tabular-nums">{appt.appointmentTime}</span>
                      <span aria-hidden="true">·</span>
                      <span>{appt.doctorName || "Doctor"}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          appt.status === "Completed"
                            ? "text-emerald-700 font-medium"
                            : appt.status === "Confirmed"
                            ? "text-sky-700 font-medium"
                            : appt.status === "Cancelled"
                            ? "text-red-700 font-medium"
                            : "text-amber-700 font-medium"
                        }
                      >
                        {appt.status}
                      </span>
                    </div>
                  </div>
                  {canPrescribe && appt.status !== "Cancelled" && appt.status !== "Completed" && (
                    <button
                      type="button"
                      onClick={() => onStartConsultationFromAppointment(appt)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-700 border border-teal-200 rounded-lg hover:bg-teal-50 whitespace-nowrap shrink-0"
                    >
                      <span>Start Voice Rx</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Pending Follow-Ups */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Pending Follow-ups</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {pendingFollowUps.length} scheduled reviews
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("reports")}
              className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap"
            >
              Manage
            </button>
          </div>
          {pendingFollowUps.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No pending follow-ups scheduled.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {pendingFollowUps.slice(0, 6).map((fu) => (
                <div key={fu.id} className="px-6 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-900 truncate">
                      {fu.patientName}
                    </span>
                    <span className="text-xs font-mono text-amber-700 tabular-nums shrink-0">
                      {fu.dueDate}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 truncate">
                    {fu.reason || "Follow-up visit"} · {fu.rxNumber || ""}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Patients (with Consultation Summaries) & Recent Prescriptions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">
              Recent Patients &amp; Summaries
            </h2>
            <button
              type="button"
              onClick={() => onNavigate("patients")}
              className="text-xs font-medium text-teal-700 hover:text-teal-800"
            >
              All Summaries
            </button>
          </div>
          {patients.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No patients registered yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {patients.slice(0, 5).map((p) => {
                const summary = patientSummaries[p.id];
                const visitCount = prescriptions.filter((r) => r.patientId === p.id).length;
                return (
                  <div
                    key={p.id}
                    className="px-6 py-3.5 flex items-start justify-between gap-4 hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 truncate">
                        {p.fullName}
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {p.patientCode} · {p.age}y / {p.gender} · {visitCount}{" "}
                        {visitCount === 1 ? "visit" : "visits"}
                      </div>
                      {summary?.executiveSummary && (
                        <div className="text-xs text-slate-600 mt-1 line-clamp-2">
                          {summary.executiveSummary}
                        </div>
                      )}
                    </div>
                    {canPrescribe && (
                      <button
                        type="button"
                        onClick={() => onNewPrescriptionForPatient(p)}
                        className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0 mt-0.5"
                      >
                        Voice Rx
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Recent Prescriptions</h2>
            <button
              type="button"
              onClick={() => onNavigate("prescriptions")}
              className="text-xs font-medium text-teal-700 hover:text-teal-800"
            >
              All Rx
            </button>
          </div>
          {prescriptions.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No prescriptions created yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {prescriptions.slice(0, 5).map((rx) => (
                <div
                  key={rx.id}
                  onClick={() => onOpenPrescription(rx)}
                  className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                      <span className="font-mono tabular-nums">{rx.rxNumber}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{rx.patientName}</span>
                    </div>
                    <div className="text-xs text-slate-500 truncate mt-0.5">
                      {rx.consultationSummary ||
                        `${rx.diagnosis || "Draft consultation"} · ${(rx.medicines ?? []).length} medicines`}
                    </div>
                  </div>
                  <span
                    className={`text-xs font-medium whitespace-nowrap ${
                      rx.status === "approved"
                        ? "text-emerald-700"
                        : rx.status === "amended"
                        ? "text-sky-700"
                        : "text-amber-700"
                    }`}
                  >
                    {rx.status === "approved"
                      ? "Approved"
                      : rx.status === "amended"
                      ? `Amended v${rx.version}`
                      : "Draft"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
