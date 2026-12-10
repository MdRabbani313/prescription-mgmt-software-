import { useMemo, useState, type FormEvent } from "react";
import { ArrowRight, CalendarPlus, X } from "lucide-react";
import { createAppointment, updateAppointment } from "../lib/apiClient";
import type {
  Appointment,
  AppointmentStatus,
  ClinicMember,
  Patient,
} from "../types";

interface AppointmentsViewProps {
  clinicId: string;
  member: ClinicMember;
  members: ClinicMember[];
  patients: Patient[];
  appointments: Appointment[];
  onRefresh: () => Promise<void>;
  onConvertToConsultation: (appt: Appointment) => void;
  notify: (type: "success" | "error" | "info", message: string) => void;
}

export function AppointmentsView({
  clinicId,
  member,
  members,
  patients,
  appointments,
  onRefresh,
  onConvertToConsultation,
  notify,
}: AppointmentsViewProps) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const [dateFilter, setDateFilter] = useState(todayStr);
  const [showAllDates, setShowAllDates] = useState(true);
  const [statusFilter, setStatusFilter] = useState<"All" | AppointmentStatus>("All");
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);

  const doctors = useMemo(
    () => members.filter((m) => m.isActive && (m.role === "doctor" || m.role === "super_admin")),
    [members]
  );

  const [patientId, setPatientId] = useState(patients[0]?.id ?? "");
  const [doctorUid, setDoctorUid] = useState(doctors[0]?.uid ?? member.uid);
  const [appointmentDate, setAppointmentDate] = useState(todayStr);
  const [appointmentTime, setAppointmentTime] = useState("10:30");
  const [consultationType, setConsultationType] = useState("OPD Consultation");
  const [reason, setReason] = useState("");
  const [status, setStatus] = useState<AppointmentStatus>("Confirmed");

  const canWrite = member.role !== "assistant";
  const canPrescribe = member.role === "super_admin" || member.role === "doctor";

  const filteredAppointments = useMemo(() => {
    return appointments.filter((a) => {
      if (!showAllDates && dateFilter && a.appointmentDate !== dateFilter) return false;
      if (statusFilter !== "All" && a.status !== statusFilter) return false;
      return true;
    });
  }, [appointments, showAllDates, dateFilter, statusFilter]);

  const handleBook = async (e: FormEvent) => {
    e.preventDefault();
    const pat = patients.find((p) => p.id === patientId);
    const doc = doctors.find((d) => d.uid === doctorUid);
    if (!pat || !doc) {
      notify("error", "Please select a valid patient and doctor.");
      return;
    }
    setSaving(true);
    try {
      await createAppointment({
        patientId: pat.id,
        patientName: pat.fullName,
        patientCode: pat.patientCode,
        doctorUid: doc.uid,
        doctorName: doc.name,
        appointmentDate,
        appointmentTime,
        consultationType,
        reason,
        status,
      });
      notify("success", `Appointment booked for ${pat.fullName}.`);
      setShowModal(false);
      setReason("");
      await onRefresh();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Could not book appointment.");
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (appt: Appointment, nextStatus: AppointmentStatus) => {
    try {
      await updateAppointment(appt.id, { status: nextStatus });
      notify("info", `Appointment marked as ${nextStatus}.`);
      await onRefresh();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Failed to update appointment status.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Appointments</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Schedule OPD visits and convert arrivals directly into consultations.
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={() => {
              setPatientId(patients[0]?.id ?? "");
              setDoctorUid(doctors[0]?.uid ?? member.uid);
              setShowModal(true);
            }}
            disabled={patients.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <CalendarPlus className="w-4 h-4" />
            <span>Book Appointment</span>
          </button>
        )}
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setShowAllDates(true)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                showAllDates ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              All Dates
            </button>
            <button
              type="button"
              onClick={() => setShowAllDates(false)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                !showAllDates ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              By Date
            </button>
          </div>
          {!showAllDates && (
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(["All", "Pending", "Confirmed", "Completed", "Cancelled"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === s ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {/* Appointments Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredAppointments.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            {patients.length === 0
              ? "Register a patient first before booking an appointment."
              : "No appointments match the selected filters."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Date &amp; Time</th>
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Doctor</th>
                  <th className="py-3 px-4">Visit Type / Reason</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredAppointments.map((appt) => (
                  <tr key={appt.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                      {appt.appointmentDate} · {appt.appointmentTime}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{appt.patientName}</div>
                      <div className="text-xs font-mono text-slate-500 tabular-nums">{appt.patientCode}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">{appt.doctorName}</td>
                    <td className="py-3 px-4">
                      <div className="text-slate-800">{appt.consultationType || "OPD"}</div>
                      {appt.reason && <div className="text-xs text-slate-500 truncate max-w-xs">{appt.reason}</div>}
                    </td>
                    <td className="py-3 px-4">
                      {canWrite && appt.status !== "Completed" ? (
                        <select
                          value={appt.status}
                          onChange={(e) => handleStatusChange(appt, e.target.value as AppointmentStatus)}
                          className="text-xs border border-slate-200 rounded-md px-2 py-1 bg-white"
                        >
                          <option value="Pending">Pending</option>
                          <option value="Confirmed">Confirmed</option>
                          <option value="Completed">Completed</option>
                          <option value="Cancelled">Cancelled</option>
                        </select>
                      ) : (
                        <span
                          className={`text-xs font-medium ${
                            appt.status === "Completed"
                              ? "text-emerald-700"
                              : appt.status === "Cancelled"
                              ? "text-red-700"
                              : "text-sky-700"
                          }`}
                        >
                          {appt.status}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {canPrescribe && appt.status !== "Cancelled" && appt.status !== "Completed" && (
                        <button
                          type="button"
                          onClick={() => onConvertToConsultation(appt)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-700 border border-teal-200 rounded-lg hover:bg-teal-50"
                        >
                          <span>Start Consultation</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Booking Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">Book OPD Appointment</h2>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-600 p-1">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleBook} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Patient *</label>
                <select
                  required
                  value={patientId}
                  onChange={(e) => setPatientId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName} ({p.patientCode} · {p.mobile})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Consulting Doctor *</label>
                <select
                  required
                  value={doctorUid}
                  onChange={(e) => setDoctorUid(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {doctors.map((d) => (
                    <option key={d.uid} value={d.uid}>
                      {d.name} {d.specialization ? `(${d.specialization})` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={appointmentDate}
                    onChange={(e) => setAppointmentDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Time *</label>
                  <input
                    type="time"
                    required
                    value={appointmentTime}
                    onChange={(e) => setAppointmentTime(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Consultation Type</label>
                  <select
                    value={consultationType}
                    onChange={(e) => setConsultationType(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="OPD Consultation">OPD Consultation</option>
                    <option value="Follow-Up">Follow-Up</option>
                    <option value="Emergency">Emergency</option>
                    <option value="Teleconsultation">Teleconsultation</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Initial Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as AppointmentStatus)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Confirmed">Confirmed</option>
                    <option value="Pending">Pending</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Reason for Visit</label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g., Fever and cough since 3 days"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                >
                  {saving ? "Booking..." : "Confirm Booking"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
