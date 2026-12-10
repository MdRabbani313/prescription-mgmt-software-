import { useMemo, useState } from "react";
import { Download, MessageSquare, Printer } from "lucide-react";
import { downloadCsv, updateFollowUp } from "../lib/apiClient";
import { downloadReportPdf } from "../lib/pdfGenerator";
import type {
  Appointment,
  Clinic,
  ClinicMember,
  FollowUp,
  Patient,
  Prescription,
} from "../types";

interface FollowUpsReportsViewProps {
  clinic: Clinic;
  members: ClinicMember[];
  patients: Patient[];
  appointments: Appointment[];
  prescriptions: Prescription[];
  followUps: FollowUp[];
  onRefresh: () => Promise<void>;
  notify: (type: "success" | "error" | "info", message: string) => void;
}

export function FollowUpsReportsView({
  clinic,
  members,
  patients,
  appointments,
  prescriptions,
  followUps,
  onRefresh,
  notify,
}: FollowUpsReportsViewProps) {
  const [subTab, setSubTab] = useState<"followups" | "reports">("followups");
  const todayStr = new Date().toISOString().slice(0, 10);
  const currentMonth = todayStr.slice(0, 7);

  const rxToday = useMemo(
    () => prescriptions.filter((rx) => (rx.approvedAt || "").startsWith(todayStr)).length,
    [prescriptions, todayStr]
  );
  const rxMonth = useMemo(
    () => prescriptions.filter((rx) => (rx.approvedAt || "").startsWith(currentMonth)).length,
    [prescriptions, currentMonth]
  );

  const doctorStats = useMemo(() => {
    const doctors = members.filter((m) => m.role === "doctor" || m.role === "super_admin");
    return doctors.map((d) => {
      const rxList = prescriptions.filter((r) => r.doctorUid === d.uid);
      const appts = appointments.filter((a) => a.doctorUid === d.uid);
      return {
        name: d.name,
        totalRx: rxList.length,
        approvedRx: rxList.filter((r) => r.status === "approved" || r.status === "amended").length,
        appointments: appts.length,
      };
    });
  }, [members, prescriptions, appointments]);

  const handleFollowUpStatus = async (fu: FollowUp, nextStatus: FollowUp["status"]) => {
    try {
      await updateFollowUp(fu.id, { status: nextStatus });
      notify("info", `Follow-up marked ${nextStatus}.`);
      await onRefresh();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Could not update follow-up.");
    }
  };

  const handleSendWhatsAppReminder = async (fu: FollowUp) => {
    const phoneDigits = (fu.patientMobile ?? "").replace(/\D/g, "");
    const text = `Hello ${fu.patientName || "Patient"}, this is a friendly reminder from ${clinic.name} regarding your scheduled follow-up on ${fu.dueDate} with ${fu.doctorName || "your doctor"}.`;
    window.open(
      phoneDigits ? `https://wa.me/${phoneDigits}?text=${encodeURIComponent(text)}` : `https://wa.me/?text=${encodeURIComponent(text)}`,
      "_blank",
      "noopener,noreferrer"
    );
    try {
      await updateFollowUp(fu.id, {
        reminderChannel: "WhatsApp",
        reminderStatus: "Sent",
      });
      notify("success", "Reminder logged.");
      await onRefresh();
    } catch {
      // ignore non-critical log failure
    }
  };

  const handleExportSummaryCsv = () => {
    downloadCsv(
      "evd_rx_clinic_report.csv",
      ["Doctor", "Total Prescriptions", "Signed Prescriptions", "Appointments"],
      doctorStats.map((d) => [d.name, d.totalRx, d.approvedRx, d.appointments])
    );
  };

  const handleExportSummaryPdf = () => {
    downloadReportPdf(
      "Clinic Consultation & Prescription Report",
      clinic.name,
      ["Doctor", "Total Rx", "Signed Rx", "Appointments"],
      doctorStats.map((d) => [d.name, d.totalRx, d.approvedRx, d.appointments])
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Follow-ups &amp; Reports</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Track patient follow-up reminders and export OPD operational reports.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setSubTab("followups")}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === "followups" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Follow-ups ({followUps.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("reports")}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === "reports" ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Analytics &amp; Reports
          </button>
        </div>
      </div>

      {subTab === "followups" ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {followUps.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              Follow-up dates specified on approved prescriptions automatically appear here.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Due Date</th>
                    <th className="py-3 px-4">Patient</th>
                    <th className="py-3 px-4">Rx / Doctor</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Reminder</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {followUps.map((fu) => (
                    <tr key={fu.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono text-xs text-slate-800 tabular-nums">{fu.dueDate}</td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{fu.patientName}</div>
                        <div className="text-xs text-slate-500 tabular-nums">{fu.patientMobile}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <div className="font-mono text-slate-800">{fu.rxNumber || "—"}</div>
                        <div>{fu.doctorName}</div>
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={fu.status}
                          onChange={(e) => handleFollowUpStatus(fu, e.target.value as FollowUp["status"])}
                          className="text-xs border border-slate-200 rounded px-2 py-1 bg-white"
                        >
                          <option value="Scheduled">Scheduled</option>
                          <option value="Completed">Completed</option>
                          <option value="Missed">Missed</option>
                          <option value="Cancelled">Cancelled</option>
                        </select>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        {fu.reminderStatus || "Pending"}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleSendWhatsAppReminder(fu)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-700 border border-teal-200 rounded-lg hover:bg-teal-50"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Send Reminder</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleExportSummaryCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportSummaryPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Export PDF</span>
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xs font-medium text-slate-500">Daily Signed Rx</div>
              <div className="mt-2 text-3xl font-semibold text-slate-900 tabular-nums">{rxToday}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xs font-medium text-slate-500">Monthly Consultations</div>
              <div className="mt-2 text-3xl font-semibold text-slate-900 tabular-nums">{rxMonth}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xs font-medium text-slate-500">Registered Patients</div>
              <div className="mt-2 text-3xl font-semibold text-slate-900 tabular-nums">{patients.length}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="text-xs font-medium text-slate-500">Total Appointments</div>
              <div className="mt-2 text-3xl font-semibold text-slate-900 tabular-nums">{appointments.length}</div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">Doctor-Wise Consultation Summary</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">Doctor</th>
                    <th className="py-3 px-4 text-right">Total Prescriptions</th>
                    <th className="py-3 px-4 text-right">Signed / Approved</th>
                    <th className="py-3 px-4 text-right">Appointments</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {doctorStats.map((ds) => (
                    <tr key={ds.name}>
                      <td className="py-3 px-4 font-medium text-slate-900">{ds.name}</td>
                      <td className="py-3 px-4 text-right tabular-nums">{ds.totalRx}</td>
                      <td className="py-3 px-4 text-right tabular-nums">{ds.approvedRx}</td>
                      <td className="py-3 px-4 text-right tabular-nums">{ds.appointments}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
