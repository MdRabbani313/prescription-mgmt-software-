import { useMemo, useState } from "react";
import { CopyPlus, FilePlus2, Printer, Search } from "lucide-react";
import type { ClinicMember, Prescription, PrescriptionStatus } from "../types";

interface PrescriptionsListViewProps {
  member: ClinicMember;
  prescriptions: Prescription[];
  onNewPrescription: () => void;
  onOpenPrescription: (rx: Prescription) => void;
  onReuseAsDraft: (rx: Prescription) => void;
  onPrintPreview: (rx: Prescription) => void;
}

export function PrescriptionsListView({
  member,
  prescriptions,
  onNewPrescription,
  onOpenPrescription,
  onReuseAsDraft,
  onPrintPreview,
}: PrescriptionsListViewProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | PrescriptionStatus>("all");
  const canPrescribe = member.role === "super_admin" || member.role === "doctor";

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return prescriptions.filter((rx) => {
      if (statusFilter !== "all" && rx.status !== statusFilter) return false;
      if (!q) return true;
      return (
        rx.rxNumber.toLowerCase().includes(q) ||
        (rx.patientName ?? "").toLowerCase().includes(q) ||
        (rx.patientCode ?? "").toLowerCase().includes(q) ||
        (rx.diagnosis ?? "").toLowerCase().includes(q) ||
        (rx.consultationSummary ?? "").toLowerCase().includes(q)
      );
    });
  }, [prescriptions, search, statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Prescriptions</h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Search consultations, open signed prescriptions, or reuse previous templates as editable drafts.
          </p>
        </div>
        {canPrescribe && (
          <button
            type="button"
            onClick={onNewPrescription}
            className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-sm font-medium rounded-lg whitespace-nowrap shrink-0"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>New Prescription</span>
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Rx number, patient name, or diagnosis..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(["all", "draft", "approved", "amended"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                statusFilter === s ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {s === "all" ? "All" : s}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No prescriptions match your search criteria.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Rx Number</th>
                  <th className="py-3 px-4">Patient</th>
                  <th className="py-3 px-4">Diagnosis</th>
                  <th className="py-3 px-4">Medicines</th>
                  <th className="py-3 px-4">Doctor</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filtered.map((rx) => (
                  <tr key={rx.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono text-xs font-medium text-slate-900 tabular-nums whitespace-nowrap">
                      {rx.rxNumber}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{rx.patientName}</div>
                      <div className="text-xs font-mono text-slate-500 tabular-nums">{rx.patientCode}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-700 max-w-sm">
                      <div className="font-medium text-slate-900 truncate">
                        {rx.diagnosis || rx.chiefComplaints || "—"}
                      </div>
                      {rx.consultationSummary && (
                        <div className="text-xs text-slate-500 line-clamp-1 mt-0.5">
                          {rx.consultationSummary}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 tabular-nums text-slate-700">
                      {(rx.medicines ?? []).length}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{rx.doctorName}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-medium ${
                          rx.status === "approved"
                            ? "text-emerald-700"
                            : rx.status === "amended"
                            ? "text-sky-700"
                            : "text-amber-700"
                        }`}
                      >
                        {rx.status === "approved" ? "Approved" : rx.status === "amended" ? `Amended v${rx.version}` : "Draft"}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenPrescription(rx)}
                          className="px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50"
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          onClick={() => onPrintPreview(rx)}
                          className="p-1.5 text-slate-600 hover:text-teal-700 border border-slate-200 rounded-md"
                          title="Print / PDF"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        {canPrescribe && (
                          <button
                            type="button"
                            onClick={() => onReuseAsDraft(rx)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-teal-700 border border-teal-200 rounded-md hover:bg-teal-50"
                            title="Reuse as new editable draft"
                          >
                            <CopyPlus className="w-3.5 h-3.5" />
                            <span>Reuse</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
