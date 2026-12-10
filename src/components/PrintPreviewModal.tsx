import { useState } from "react";
import { Download, Printer, Save, X } from "lucide-react";
import { createTemplate } from "../lib/apiClient";
import { downloadPrescriptionPdf } from "../lib/pdfGenerator";
import type { Clinic, ClinicMember, Prescription, PrescriptionTemplate } from "../types";

interface PrintPreviewModalProps {
  prescription: Prescription;
  clinic: Clinic;
  member: ClinicMember;
  members: ClinicMember[];
  templates: PrescriptionTemplate[];
  onClose: () => void;
  onRefresh: () => Promise<void>;
  notify: (type: "success" | "error" | "info", message: string) => void;
}

export function PrintPreviewModal({
  prescription,
  clinic,
  member,
  members,
  templates,
  onClose,
  onRefresh,
  notify,
}: PrintPreviewModalProps) {
  const defaultTpl: PrescriptionTemplate = templates.find((t) => t.isDefault) ??
    templates[0] ?? {
      id: "default",
      name: "Standard A4",
      pageSize: "A4",
      pageColor: "#ffffff",
      textColor: "#0f172a",
      accentColor: "#0f766e",
      fontFamily: "Plus Jakarta Sans",
      fontSize: 11,
      headerText: "OPD Digital Prescription",
      footerText: "Valid for 30 days unless specified.",
      showVitals: true,
      showDiagnosis: true,
      showInvestigations: true,
      createdBy: member.uid,
    };

  const [selectedTplId, setSelectedTplId] = useState(defaultTpl.id);
  const [pageSize, setPageSize] = useState<"A4" | "A5">(defaultTpl.pageSize);
  const [pageColor, setPageColor] = useState(defaultTpl.pageColor ?? "#ffffff");
  const [textColor, setTextColor] = useState(defaultTpl.textColor ?? "#0f172a");
  const [accentColor, setAccentColor] = useState(defaultTpl.accentColor ?? "#0f766e");
  const [fontFamily, setFontFamily] = useState(defaultTpl.fontFamily ?? "Plus Jakarta Sans");
  const [fontSize, setFontSize] = useState(defaultTpl.fontSize ?? 11);
  const [headerText, setHeaderText] = useState(defaultTpl.headerText ?? "");
  const [footerText, setFooterText] = useState(defaultTpl.footerText ?? "");
  const [showVitals, setShowVitals] = useState(defaultTpl.showVitals ?? true);
  const [showDiagnosis, setShowDiagnosis] = useState(defaultTpl.showDiagnosis ?? true);
  const [showInvestigations, setShowInvestigations] = useState(defaultTpl.showInvestigations ?? true);
  const [templateName, setTemplateName] = useState(defaultTpl.name);
  const [savingTpl, setSavingTpl] = useState(false);

  const doctor = members.find((m) => m.uid === prescription.doctorUid);

  const activeTemplate: PrescriptionTemplate = {
    ...defaultTpl,
    name: templateName || "Custom Template",
    pageSize,
    pageColor,
    textColor,
    accentColor,
    fontFamily,
    fontSize,
    headerText,
    footerText,
    showVitals,
    showDiagnosis,
    showInvestigations,
  };

  const applySavedTemplate = (tplId: string) => {
    setSelectedTplId(tplId);
    const t = templates.find((item) => item.id === tplId);
    if (!t) return;
    setTemplateName(t.name);
    setPageSize(t.pageSize);
    setPageColor(t.pageColor ?? "#ffffff");
    setTextColor(t.textColor ?? "#0f172a");
    setAccentColor(t.accentColor ?? "#0f766e");
    setFontFamily(t.fontFamily ?? "Plus Jakarta Sans");
    setFontSize(t.fontSize ?? 11);
    setHeaderText(t.headerText ?? "");
    setFooterText(t.footerText ?? "");
    setShowVitals(t.showVitals ?? true);
    setShowDiagnosis(t.showDiagnosis ?? true);
    setShowInvestigations(t.showInvestigations ?? true);
  };

  const handleSaveTemplate = async () => {
    if (!templateName.trim()) {
      notify("error", "Enter a template name.");
      return;
    }
    setSavingTpl(true);
    try {
      await createTemplate({
        name: templateName,
        pageSize,
        pageColor,
        textColor,
        accentColor,
        fontFamily,
        fontSize,
        headerText,
        footerText,
        showVitals,
        showDiagnosis,
        showInvestigations,
        isDefault: false,
      });
      notify("success", `Saved template "${templateName}".`);
      await onRefresh();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Could not save template.");
    } finally {
      setSavingTpl(false);
    }
  };

  const handleDownloadPdf = () => {
    downloadPrescriptionPdf(prescription, clinic, doctor, activeTemplate);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex flex-col lg:flex-row overflow-hidden">
      {/* Customization Sidebar */}
      <aside className="no-print w-full lg:w-80 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 p-5 overflow-y-auto space-y-4 shrink-0">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">Print &amp; PDF Customization</h2>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Saved Templates</label>
          <select
            value={selectedTplId}
            onChange={(e) => applySavedTemplate(e.target.value)}
            className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
          >
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({t.pageSize})
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Page Format</label>
            <select
              value={pageSize}
              onChange={(e) => setPageSize(e.target.value as "A4" | "A5")}
              className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="A4">A4 (210×297mm)</option>
              <option value="A5">A5 (148×210mm)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Font Size (pt)</label>
            <input
              type="number"
              min={8}
              max={16}
              value={fontSize}
              onChange={(e) => setFontSize(Number(e.target.value) || 11)}
              className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Font Family</label>
          <select
            value={fontFamily}
            onChange={(e) => setFontFamily(e.target.value)}
            className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="Plus Jakarta Sans">Sans-Serif (Plus Jakarta Sans)</option>
            <option value="Public Sans">Clinical Sans (Public Sans)</option>
            <option value="Georgia, serif">Classic Serif</option>
            <option value="JetBrains Mono, monospace">Monospace</option>
          </select>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Page Color</label>
            <input type="color" value={pageColor} onChange={(e) => setPageColor(e.target.value)} className="w-full h-8 rounded border border-slate-300" />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Text Color</label>
            <input type="color" value={textColor} onChange={(e) => setTextColor(e.target.value)} className="w-full h-8 rounded border border-slate-300" />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Accent Color</label>
            <input type="color" value={accentColor} onChange={(e) => setAccentColor(e.target.value)} className="w-full h-8 rounded border border-slate-300" />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Custom Header Subtitle</label>
          <input
            type="text"
            value={headerText}
            onChange={(e) => setHeaderText(e.target.value)}
            className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Custom Footer Text</label>
          <textarea
            rows={2}
            value={footerText}
            onChange={(e) => setFooterText(e.target.value)}
            className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
          />
        </div>

        <div className="space-y-1.5 text-xs text-slate-700">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={showVitals} onChange={(e) => setShowVitals(e.target.checked)} />
            <span>Show Vitals</span>
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={showDiagnosis} onChange={(e) => setShowDiagnosis(e.target.checked)} />
            <span>Show Diagnosis &amp; ICD-10</span>
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={showInvestigations} onChange={(e) => setShowInvestigations(e.target.checked)} />
            <span>Show Lab Investigations</span>
          </label>
        </div>

        <div className="pt-2 border-t border-slate-200 space-y-2">
          <input
            type="text"
            value={templateName}
            onChange={(e) => setTemplateName(e.target.value)}
            placeholder="New template name..."
            className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
          />
          <button
            type="button"
            disabled={savingTpl}
            onClick={handleSaveTemplate}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingTpl ? "Saving..." : "Save as Template"}</span>
          </button>
        </div>

        <div className="flex flex-col gap-2 pt-2">
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
          >
            <Download className="w-4 h-4" />
            <span>Download {pageSize} PDF</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
          >
            <Printer className="w-4 h-4" />
            <span>Browser Print</span>
          </button>
        </div>
      </aside>

      {/* Live Preview Canvas */}
      <div className="flex-1 overflow-y-auto p-6 sm:p-10 flex justify-center items-start bg-slate-200/80">
        <div
          className={`print-sheet shadow-xl border border-slate-300 rounded-sm p-8 sm:p-10 w-full ${
            pageSize === "A5" ? "max-w-[560px]" : "max-w-[794px]"
          }`}
          style={{
            backgroundColor: pageColor,
            color: textColor,
            fontFamily,
            fontSize: `${fontSize}pt`,
          }}
        >
          {/* Clinic Letterhead */}
          <div className="flex justify-between items-start gap-4 pb-4" style={{ borderBottom: `2px solid ${accentColor}` }}>
            <div>
              <div className="text-xl font-bold" style={{ color: accentColor }}>
                {clinic.name}
              </div>
              {headerText && <div className="text-xs font-medium mt-0.5">{headerText}</div>}
              {clinic.address && <div className="text-xs opacity-80 mt-1">{clinic.address}</div>}
              {(clinic.phone || clinic.email) && (
                <div className="text-xs opacity-80">{[clinic.phone, clinic.email].filter(Boolean).join(" · ")}</div>
              )}
            </div>
            <div className="text-right text-xs">
              <div className="font-bold text-sm">{prescription.doctorName || doctor?.name}</div>
              {(prescription.doctorQualifications || doctor?.qualifications) && (
                <div className="opacity-85">{prescription.doctorQualifications || doctor?.qualifications}</div>
              )}
              {(prescription.doctorRegNumber || doctor?.registrationNumber) && (
                <div className="font-mono opacity-80">
                  Reg: {prescription.doctorRegNumber || doctor?.registrationNumber}
                </div>
              )}
              <div className="mt-2 font-mono font-semibold" style={{ color: accentColor }}>
                {prescription.rxNumber}
              </div>
            </div>
          </div>

          {/* Patient Strip */}
          <div className="py-3 border-b border-slate-200 flex flex-wrap justify-between gap-2 text-xs">
            <div>
              <strong>Patient:</strong> {prescription.patientName} ({prescription.patientAge}y / {prescription.patientGender}) ·{" "}
              <span className="font-mono">{prescription.patientCode}</span>
            </div>
            <div className="font-mono tabular-nums">
              Date: {prescription.approvedAt ? new Date(prescription.approvedAt).toLocaleDateString() : new Date().toLocaleDateString()}
            </div>
          </div>

          {/* Vitals */}
          {showVitals && prescription.vitals && Object.values(prescription.vitals).some(Boolean) && (
            <div className="py-2.5 border-b border-slate-200 text-xs flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
              {prescription.vitals.bp && <span><strong>BP:</strong> {prescription.vitals.bp}</span>}
              {prescription.vitals.pulse && <span><strong>Pulse:</strong> {prescription.vitals.pulse}</span>}
              {prescription.vitals.temp && <span><strong>Temp:</strong> {prescription.vitals.temp}</span>}
              {prescription.vitals.spo2 && <span><strong>SpO2:</strong> {prescription.vitals.spo2}</span>}
              {prescription.vitals.weight && <span><strong>Weight:</strong> {prescription.vitals.weight}</span>}
              {prescription.vitals.height && <span><strong>Height:</strong> {prescription.vitals.height}</span>}
            </div>
          )}

          {/* Clinical Notes & Diagnosis */}
          <div className="py-3 space-y-2 text-xs">
            {(prescription.chiefComplaints || prescription.symptoms) && (
              <div>
                <strong>Complaints &amp; Symptoms:</strong>{" "}
                {[prescription.chiefComplaints, prescription.symptoms].filter(Boolean).join(" — ")}
              </div>
            )}
            {prescription.clinicalExamination && (
              <div>
                <strong>Examination:</strong> {prescription.clinicalExamination}
              </div>
            )}
            {showDiagnosis && prescription.diagnosis && (
              <div>
                <strong>Diagnosis:</strong> {prescription.diagnosis}{" "}
                {prescription.icd10Code ? `(ICD-10: ${prescription.icd10Code})` : ""}
              </div>
            )}
          </div>

          {/* Medications Table */}
          <div className="mt-2">
            <div className="text-sm font-bold mb-2" style={{ color: accentColor }}>
              Rx Medications
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-y border-slate-300">
                  <th className="py-2 pr-2">Medicine</th>
                  <th className="py-2 px-2">Dosage / Route</th>
                  <th className="py-2 px-2">Frequency</th>
                  <th className="py-2 pl-2">Duration / Timing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {(prescription.medicines ?? []).map((m, i) => (
                  <tr key={m.id || i} className="rx-row">
                    <td className="py-2 pr-2">
                      <div className="font-semibold">
                        {i + 1}. {m.medicineName} {m.strength}
                      </div>
                      {m.genericName && <div className="text-[11px] opacity-75">{m.genericName}</div>}
                      {m.instructions && <div className="text-[11px] opacity-80">{m.instructions}</div>}
                    </td>
                    <td className="py-2 px-2">{[m.dosage, m.route].filter(Boolean).join(" / ")}</td>
                    <td className="py-2 px-2 font-mono">{m.frequency}</td>
                    <td className="py-2 pl-2">
                      {[m.duration, m.foodTiming, m.quantity ? `Qty: ${m.quantity}` : ""].filter(Boolean).join(" · ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Advice & Follow-up */}
          <div className="mt-4 space-y-2 text-xs">
            {showInvestigations && prescription.investigations && prescription.investigations.length > 0 && (
              <div>
                <strong>Lab Investigations:</strong> {prescription.investigations.join(", ")}
              </div>
            )}
            {prescription.clinicalAdvice && (
              <div>
                <strong>Clinical Advice:</strong> {prescription.clinicalAdvice}
              </div>
            )}
            {prescription.dietInstructions && (
              <div>
                <strong>Diet &amp; Lifestyle:</strong> {prescription.dietInstructions}
              </div>
            )}
            {prescription.followUpDate && (
              <div>
                <strong>Follow-up Date:</strong> <span className="font-mono">{prescription.followUpDate}</span>
              </div>
            )}
          </div>

          {/* Signature & Footer */}
          <div className="mt-10 pt-4 flex items-end justify-between gap-4 border-t border-slate-200 text-xs">
            <div className="opacity-75 max-w-md">{footerText}</div>
            <div className="text-right shrink-0">
              <div className="font-semibold">{doctor?.signatureText || prescription.doctorName}</div>
              {(prescription.doctorRegNumber || doctor?.registrationNumber) && (
                <div className="text-[11px] opacity-75">
                  Reg. No: {prescription.doctorRegNumber || doctor?.registrationNumber}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
