import { useState, type FormEvent } from "react";
import { updateClinicSettings } from "../lib/apiClient";
import type { Clinic, ClinicMember } from "../types";

interface SettingsUsersViewProps {
  clinic: Clinic;
  member: ClinicMember;
  onRefresh: () => Promise<void>;
  notify: (type: "success" | "error" | "info", message: string) => void;
}

export function SettingsUsersView({
  clinic,
  member,
  onRefresh,
  notify,
}: SettingsUsersViewProps) {
  const [clinicName, setClinicName] = useState(clinic.name);
  const [clinicAddress, setClinicAddress] = useState(clinic.address ?? "");
  const [clinicPhone, setClinicPhone] = useState(clinic.phone ?? "");
  const [clinicEmail, setClinicEmail] = useState(clinic.email ?? "");
  const [tagline, setTagline] = useState(clinic.tagline ?? "");
  const [savingClinic, setSavingClinic] = useState(false);

  const [myName, setMyName] = useState(member.name);
  const [myQual, setMyQual] = useState(member.qualifications ?? "");
  const [myReg, setMyReg] = useState(member.registrationNumber ?? "");
  const [mySpec, setMySpec] = useState(member.specialization ?? "");
  const [mySig, setMySig] = useState(member.signatureText ?? member.name);

  const handleSaveClinic = async (e: FormEvent) => {
    e.preventDefault();
    setSavingClinic(true);
    try {
      await updateClinicSettings({
        clinic: {
          name: clinicName,
          address: clinicAddress,
          phone: clinicPhone,
          email: clinicEmail,
          tagline,
        },
        doctor: {
          name: myName,
          qualifications: myQual,
          registrationNumber: myReg,
          specialization: mySpec,
          signatureText: mySig,
        },
      });
      notify("success", "Clinic and physician settings saved.");
      await onRefresh();
    } catch (err) {
      notify("error", err instanceof Error ? err.message : "Failed to save settings.");
    } finally {
      setSavingClinic(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 tracking-tight">Settings</h1>
        <p className="text-sm text-slate-600 mt-0.5">
          Configure your clinic letterhead details and physician signature credentials.
        </p>
      </div>

      <form
        onSubmit={handleSaveClinic}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
      >
        <div className="space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Clinic Details</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Clinic Name
              </label>
              <input
                type="text"
                required
                value={clinicName}
                onChange={(e) => setClinicName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Address
              </label>
              <input
                type="text"
                value={clinicAddress}
                onChange={(e) => setClinicAddress(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Phone
              </label>
              <input
                type="text"
                value={clinicPhone}
                onChange={(e) => setClinicPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Email
              </label>
              <input
                type="email"
                value={clinicEmail}
                onChange={(e) => setClinicEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tagline
              </label>
              <input
                type="text"
                value={tagline}
                onChange={(e) => setTagline(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        </div>

        <div className="space-y-4 pt-6 border-t border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Physician Profile &amp; Signature
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Doctor Name
              </label>
              <input
                type="text"
                required
                value={myName}
                onChange={(e) => setMyName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Qualifications
              </label>
              <input
                type="text"
                value={myQual}
                onChange={(e) => setMyQual(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Registration Number
              </label>
              <input
                type="text"
                value={myReg}
                onChange={(e) => setMyReg(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Specialization
              </label>
              <input
                type="text"
                value={mySpec}
                onChange={(e) => setMySpec(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Prescription Signature Label
              </label>
              <input
                type="text"
                value={mySig}
                onChange={(e) => setMySig(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingClinic}
            className="px-5 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg"
          >
            {savingClinic ? "Saving..." : "Save Settings"}
          </button>
        </div>
      </form>
    </div>
  );
}
