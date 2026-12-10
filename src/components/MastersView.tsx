import { useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { Download, Pencil, Plus, Search, Upload, X } from "lucide-react";
import { downloadCsv, saveDiagnosis, saveDrug } from "../lib/apiClient";
import type { ClinicMember, DiagnosisMaster, DrugMaster } from "../types";

interface MastersViewProps {
  mode: "drugs" | "diagnoses";
  clinicId: string;
  member: ClinicMember;
  drugs: DrugMaster[];
  diagnoses: DiagnosisMaster[];
  onRefresh: () => Promise<void>;
  notify: (type: "success" | "error" | "info", message: string) => void;
}

export function MastersView({
  mode,
  clinicId,
  member,
  drugs,
  diagnoses,
  onRefresh,
  notify,
}: MastersViewProps) {
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const canEdit = member.role === "super_admin" || member.role === "doctor";

  // Drug form state
  const [editingDrug, setEditingDrug] = useState<DrugMaster | null>(null);
  const [brandName, setBrandName] = useState("");
  const [genericName, setGenericName] = useState("");
  const [strength, setStrength] = useState("");
  const [formulation, setFormulation] = useState("Tablet");
  const [dosageForm, setDosageForm] = useState("Tablet");
  const [route, setRoute] = useState("Oral");
  const [defaultFrequency, setDefaultFrequency] = useState("1-0-1");
  const [defaultDuration, setDefaultDuration] = useState("5 days");
  const [defaultTiming, setDefaultTiming] = useState("After food");
  const [drugActive, setDrugActive] = useState(true);

  // Diagnosis form state
  const [editingDx, setEditingDx] = useState<DiagnosisMaster | null>(null);
  const [dxName, setDxName] = useState("");
  const [icd10Code, setIcd10Code] = useState("");
  const [category, setCategory] = useState("");
  const [dxNotes, setDxNotes] = useState("");
  const [dxActive, setDxActive] = useState(true);

  const filteredDrugs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return drugs;
    return drugs.filter(
      (d) =>
        d.brandName.toLowerCase().includes(q) ||
        d.genericName.toLowerCase().includes(q) ||
        (d.strength ?? "").toLowerCase().includes(q)
    );
  }, [drugs, search]);

  const filteredDiagnoses = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return diagnoses;
    return diagnoses.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.icd10Code.toLowerCase().includes(q) ||
        (d.category ?? "").toLowerCase().includes(q)
    );
  }, [diagnoses, search]);

  const openDrugModal = (drug?: DrugMaster) => {
    setEditingDrug(drug ?? null);
    setBrandName(drug?.brandName ?? "");
    setGenericName(drug?.genericName ?? "");
    setStrength(drug?.strength ?? "");
    setFormulation(drug?.formulation ?? "Tablet");
    setDosageForm(drug?.dosageForm ?? "Tablet");
    setRoute(drug?.route ?? "Oral");
    setDefaultFrequency(drug?.defaultFrequency ?? "1-0-1");
    setDefaultDuration(drug?.defaultDuration ?? "5 days");
    setDefaultTiming(drug?.defaultTiming ?? "After food");
    setDrugActive(drug?.isActive ?? true);
    setShowModal(true);
  };

  const openDxModal = (dx?: DiagnosisMaster) => {
    setEditingDx(dx ?? null);
    setDxName(dx?.name ?? "");
    setIcd10Code(dx?.icd10Code ?? "");
    setCategory(dx?.category ?? "");
    setDxNotes(dx?.notes ?? "");
    setDxActive(dx?.isActive ?? true);
    setShowModal(true);
  };

  const handleSaveDrug = async (e: FormEvent) => {
    e.preventDefault();
    if (!brandName.trim() || !genericName.trim()) {
      notify("error", "Brand name and generic name are required.");
      return;
    }
    setSaving(true);
    try {
      await saveDrug(
        {
          brandName,
          genericName,
          strength,
          formulation,
          dosageForm,
          route,
          defaultFrequency,
          defaultDuration,
          defaultTiming,
          isActive: drugActive,
        },
        editingDrug?.id
      );
      notify("success", editingDrug ? "Medicine updated." : "Medicine added to Drug Master.");
      setShowModal(false);
      await onRefresh();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Could not save medicine.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDiagnosis = async (e: FormEvent) => {
    e.preventDefault();
    if (!dxName.trim()) {
      notify("error", "Diagnosis name is required.");
      return;
    }
    setSaving(true);
    try {
      await saveDiagnosis(
        {
          name: dxName,
          icd10Code,
          category,
          notes: dxNotes,
          isActive: dxActive,
        },
        editingDx?.id
      );
      notify("success", editingDx ? "Diagnosis updated." : "Diagnosis added to Master.");
      setShowModal(false);
      await onRefresh();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Could not save diagnosis.");
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    if (mode === "drugs") {
      downloadCsv(
        "drug_master.csv",
        ["Brand Name", "Generic Name", "Strength", "Formulation", "Route", "Frequency", "Duration", "Timing", "Active"],
        drugs.map((d) => [
          d.brandName,
          d.genericName,
          d.strength ?? "",
          d.formulation ?? "",
          d.route ?? "",
          d.defaultFrequency ?? "",
          d.defaultDuration ?? "",
          d.defaultTiming ?? "",
          d.isActive ? "true" : "false",
        ])
      );
    } else {
      downloadCsv(
        "diagnosis_master.csv",
        ["Diagnosis Name", "ICD-10", "Category", "Notes", "Active"],
        diagnoses.map((d) => [d.name, d.icd10Code, d.category ?? "", d.notes ?? "", d.isActive ? "true" : "false"])
      );
    }
  };

  const handleImportCsv = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (lines.length < 2) {
        notify("error", "CSV must contain a header row and at least one data row.");
        return;
      }
      let imported = 0;
      for (const line of lines.slice(1, 51)) {
        const cols = line.split(",").map((c) => c.replace(/^"|"$/g, "").trim());
        if (mode === "drugs" && cols[0] && cols[1]) {
          await saveDrug({
            brandName: cols[0],
            genericName: cols[1],
            strength: cols[2] || "",
            formulation: cols[3] || "Tablet",
            dosageForm: cols[3] || "Tablet",
            route: cols[4] || "Oral",
            defaultFrequency: cols[5] || "1-0-1",
            defaultDuration: cols[6] || "5 days",
            defaultTiming: cols[7] || "After food",
            isActive: cols[8] !== "false",
          });
          imported++;
        } else if (mode === "diagnoses" && cols[0]) {
          await saveDiagnosis({
            name: cols[0],
            icd10Code: cols[1] || "",
            category: cols[2] || "",
            notes: cols[3] || "",
            isActive: cols[4] !== "false",
          });
          imported++;
        }
      }
      notify("success", `Imported ${imported} records from CSV.`);
      await onRefresh();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "CSV import failed.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">
            {mode === "drugs" ? "Drug Master" : "Diagnosis Master"}
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {mode === "drugs"
              ? "Maintain clinic formulary medicines for prescription autocomplete."
              : "Maintain ICD-10 diagnosis codes for fast search during consultations."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          {canEdit && (
            <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap">
              <Upload className="w-3.5 h-3.5" />
              <span>Import CSV</span>
              <input type="file" accept=".csv" onChange={handleImportCsv} className="sr-only" />
            </label>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={() => (mode === "drugs" ? openDrugModal() : openDxModal())}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{mode === "drugs" ? "Add Medicine" : "Add Diagnosis"}</span>
            </button>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              mode === "drugs"
                ? "Search brand, generic, or strength..."
                : "Search diagnosis name, ICD-10 code, or category..."
            }
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg"
          />
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {mode === "drugs" ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Brand Name</th>
                  <th className="py-3 px-4">Generic Name</th>
                  <th className="py-3 px-4">Strength &amp; Form</th>
                  <th className="py-3 px-4">Route</th>
                  <th className="py-3 px-4">Default Regimen</th>
                  <th className="py-3 px-4">Status</th>
                  {canEdit && <th className="py-3 px-4 text-right">Edit</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredDrugs.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-medium text-slate-900">{d.brandName}</td>
                    <td className="py-3 px-4 text-slate-700">{d.genericName}</td>
                    <td className="py-3 px-4 text-slate-600 tabular-nums">
                      {[d.strength, d.formulation].filter(Boolean).join(" · ")}
                    </td>
                    <td className="py-3 px-4 text-slate-600">{d.route || "Oral"}</td>
                    <td className="py-3 px-4 text-xs text-slate-600 tabular-nums">
                      {[d.defaultFrequency, d.defaultDuration, d.defaultTiming].filter(Boolean).join(" · ")}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`text-xs font-medium ${d.isActive ? "text-emerald-700" : "text-slate-400"}`}>
                        {d.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    {canEdit && (
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => openDrugModal(d)}
                          className="p-1.5 text-slate-500 hover:text-teal-700"
                          title="Edit medicine"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">ICD-10</th>
                  <th className="py-3 px-4">Diagnosis Name</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Clinical Notes</th>
                  <th className="py-3 px-4">Status</th>
                  {canEdit && <th className="py-3 px-4 text-right">Edit</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredDiagnoses.map((dx) => (
                  <tr key={dx.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono text-xs font-medium text-teal-700 tabular-nums">
                      {dx.icd10Code || "—"}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">{dx.name}</td>
                    <td className="py-3 px-4 text-slate-600">{dx.category || "General"}</td>
                    <td className="py-3 px-4 text-xs text-slate-500 max-w-xs truncate">{dx.notes || "—"}</td>
                    <td className="py-3 px-4">
                      <span className={`text-xs font-medium ${dx.isActive ? "text-emerald-700" : "text-slate-400"}`}>
                        {dx.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    {canEdit && (
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => openDxModal(dx)}
                          className="p-1.5 text-slate-500 hover:text-teal-700"
                          title="Edit diagnosis"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">
                {mode === "drugs"
                  ? editingDrug
                    ? "Edit Medicine"
                    : "Add Medicine to Master"
                  : editingDx
                  ? "Edit Diagnosis"
                  : "Add Diagnosis to Master"}
              </h2>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            {mode === "drugs" ? (
              <form onSubmit={handleSaveDrug} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Brand Name *</label>
                    <input
                      type="text"
                      required
                      value={brandName}
                      onChange={(e) => setBrandName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Generic Name *</label>
                    <input
                      type="text"
                      required
                      value={genericName}
                      onChange={(e) => setGenericName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Strength</label>
                    <input
                      type="text"
                      value={strength}
                      onChange={(e) => setStrength(e.target.value)}
                      placeholder="500 mg"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Formulation</label>
                    <input
                      type="text"
                      value={formulation}
                      onChange={(e) => {
                        setFormulation(e.target.value);
                        setDosageForm(e.target.value);
                      }}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Route</label>
                    <input
                      type="text"
                      value={route}
                      onChange={(e) => setRoute(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Default Frequency</label>
                    <input
                      type="text"
                      value={defaultFrequency}
                      onChange={(e) => setDefaultFrequency(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Default Duration</label>
                    <input
                      type="text"
                      value={defaultDuration}
                      onChange={(e) => setDefaultDuration(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Default Food Timing</label>
                    <input
                      type="text"
                      value={defaultTiming}
                      onChange={(e) => setDefaultTiming(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 pt-1">
                  <input type="checkbox" checked={drugActive} onChange={(e) => setDrugActive(e.target.checked)} />
                  <span>Active in prescription autocomplete</span>
                </label>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                  >
                    {saving ? "Saving..." : "Save Medicine"}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleSaveDiagnosis} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Diagnosis Name *</label>
                  <input
                    type="text"
                    required
                    value={dxName}
                    onChange={(e) => setDxName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ICD-10 Code</label>
                    <input
                      type="text"
                      value={icd10Code}
                      onChange={(e) => setIcd10Code(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                    <input
                      type="text"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Notes</label>
                  <textarea
                    rows={2}
                    value={dxNotes}
                    onChange={(e) => setDxNotes(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                  <input type="checkbox" checked={dxActive} onChange={(e) => setDxActive(e.target.checked)} />
                  <span>Active in diagnosis autocomplete</span>
                </label>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
                  >
                    {saving ? "Saving..." : "Save Diagnosis"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
