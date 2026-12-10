import { CalendarPlus, FilePlus2, UserPlus, ArrowRight } from "lucide-react";
import type { Appointment, ClinicMember, FollowUp, Patient, Prescription } from "../types";

interface DashboardViewProps {
  member: ClinicMember;
  patients: Patient[];
  appointments: Appointment[];
  prescriptions: Prescription[];
  followUps: FollowUp[];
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
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            Clinical Operations Overview
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Signed in as {member.name} · Role: {member.role.replace("_", " ")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {canRegister && (
            <button
              type="button"
              onClick={() => onNavigate("patients")}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-4 h-4 text-slate-500" />
              <span>Register Patient</span>
            </button>
          )}
          {canRegister && (
            <button
              type="button"
              onClick={() => onNavigate("appointments")}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <CalendarPlus className="w-4 h-4 text-slate-500" />
              <span>Book Appointment</span>
            </button>
          )}
          {canPrescribe && (
            <button
              type="button"
              onClick={() => onNavigate("editor")}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>New Prescription</span>
            </button>
          )}
        </div>
      </div>

      {/* 4 KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Total Patients</div>
          <div className="mt-2 text-3xl font-semibold text-slate-900 tabular-nums">{patients.length}</div>
          <div className="mt-1 text-xs text-slate-500">Active clinic registry</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Today&apos;s Appointments</div>
          <div className="mt-2 text-3xl font-semibold text-slate-900 tabular-nums">{todaysAppointments.length}</div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">{todayStr}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Total Prescriptions</div>
          <div className="mt-2 text-3xl font-semibold text-slate-900 tabular-nums">{prescriptions.length}</div>
          <div className="mt-1 text-xs text-slate-500">Drafts &amp; signed records</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Today&apos;s Consultations</div>
          <div className="mt-2 text-3xl font-semibold text-slate-900 tabular-nums">{todaysConsultations.length}</div>
          <div className="mt-1 text-xs text-slate-500">Approved today</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Today's Appointments Queue */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Today&apos;s Appointment Queue</h2>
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
                <div key={appt.id} className="px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                      <span className="truncate">{appt.patientName || "Patient"}</span>
                      <span className="text-xs font-mono text-slate-500 tabular-nums">{appt.patientCode}</span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                      <span className="font-mono tabular-nums">{appt.appointmentTime}</span>
                      <span aria-hidden="true">·</span>
                      <span>{appt.doctorName || "Doctor"}</span>
                      <span aria-hidden="true">·</span>
                      <span className={
                        appt.status === "Completed"
                          ? "text-emerald-700 font-medium"
                          : appt.status === "Confirmed"
                          ? "text-sky-700 font-medium"
                          : appt.status === "Cancelled"
                          ? "text-red-700 font-medium"
                          : "text-amber-700 font-medium"
                      }>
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
                      <span>Start Consultation</span>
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
              <p className="text-xs text-slate-500 mt-0.5">{pendingFollowUps.length} scheduled reviews</p>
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
                    <span className="text-sm font-medium text-slate-900 truncate">{fu.patientName}</span>
                    <span className="text-xs font-mono text-amber-700 tabular-nums shrink-0">{fu.dueDate}</span>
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

      {/* Recent Patients & Recent Prescriptions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900">Recent Patients</h2>
            <button
              type="button"
              onClick={() => onNavigate("patients")}
              className="text-xs font-medium text-teal-700 hover:text-teal-800"
            >
              Directory
            </button>
          </div>
          {patients.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No patients registered yet.</div>
          ) : (
            <div className="divide-y divide-slate-200">
              {patients.slice(0, 5).map((p) => (
                <div key={p.id} className="px-6 py-3 flex items-center justify-between gap-4 hover:bg-slate-50">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{p.fullName}</div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      {p.patientCode} · {p.age}y / {p.gender} · {p.mobile}
                    </div>
                  </div>
                  {canPrescribe && (
                    <button
                      type="button"
                      onClick={() => onNewPrescriptionForPatient(p)}
                      className="text-xs font-medium text-teal-700 hover:text-teal-800 whitespace-nowrap shrink-0"
                    >
                      Write Rx
                    </button>
                  )}
                </div>
              ))}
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
            <div className="p-8 text-center text-sm text-slate-500">No prescriptions created yet.</div>
          ) : (
            <div className="divide-y divide-slate-200">
              {prescriptions.slice(0, 5).map((rx) => (
                <div
                  key={rx.id}
                  onClick={() => onOpenPrescription(rx)}
                  className="px-6 py-3 flex items-center justify-between gap-4 hover:bg-slate-50 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                      <span className="font-mono tabular-nums">{rx.rxNumber}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{rx.patientName}</span>
                    </div>
                    <div className="text-xs text-slate-500 truncate mt-0.5">
                      {rx.diagnosis || "Draft consultation"} · {(rx.medicines ?? []).length} medicines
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
                    {rx.status === "approved" ? "Approved" : rx.status === "amended" ? `Amended v${rx.version}` : "Draft"}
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
