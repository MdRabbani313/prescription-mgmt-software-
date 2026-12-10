import { useEffect, useState, type FormEvent } from "react";
import { Lock, Stethoscope } from "lucide-react";
import { getAuthStatus, loginAdmin, setAuthToken, setupAdmin } from "../lib/apiClient";

interface LoginViewProps {
  onAuthenticated: () => Promise<void>;
  notify: (type: "success" | "error" | "info", message: string) => void;
}

export function LoginView({ onAuthenticated, notify }: LoginViewProps) {
  const [checking, setChecking] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    let active = true;
    getAuthStatus()
      .then((status) => {
        if (!active) return;
        setNeedsSetup(status.needsSetup);
        if (status.defaultUsername) {
          setUsername(status.defaultUsername);
        }
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : "Could not check login status.");
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    if (!username.trim() || !password) {
      setErrorMsg("Username and password are required.");
      return;
    }

    if (needsSetup) {
      if (password.length < 4) {
        setErrorMsg("Password must be at least 4 characters.");
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg("Passwords do not match.");
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = needsSetup
        ? await setupAdmin(username.trim(), password)
        : await loginAdmin(username.trim(), password);
      setAuthToken(res.token);
      notify(
        "success",
        needsSetup
          ? "Admin password saved. Welcome to EVD Rx."
          : `Signed in as ${res.username}.`
      );
      await onAuthenticated();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Authentication failed.";
      setErrorMsg(message);
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm text-slate-600">Checking clinic session...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-2xl overflow-hidden grid grid-cols-1 md:grid-cols-12 shadow-sm">
        <div className="md:col-span-5 bg-slate-900 text-white p-8 flex flex-col justify-between gap-8">
          <div className="space-y-4">
            <div className="flex items-center gap-2.5 text-teal-400">
              <Stethoscope className="w-5 h-5 shrink-0" />
              <span className="text-sm font-semibold tracking-tight text-white">
                EVD Rx
              </span>
            </div>
            <h1 className="text-2xl font-semibold tracking-tight leading-snug text-white [text-wrap:balance]">
              From Doctor&apos;s Voice to Digital Prescription
            </h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              Speak naturally during OPD consultations. EVD Rx captures vitals, clinical findings, diagnosis, and medicines directly into a print-ready prescription and keeps longitudinal patient summaries up to date.
            </p>
          </div>

          <div className="space-y-3 border-t border-slate-800 pt-5 text-xs text-slate-300">
            <div className="flex items-start gap-2.5">
              <span className="w-1.5 h-1.5 rounded-full bg-teal-400 mt-1.5 shrink-0" />
              <span>Hands-free voice dictation with automatic Rx population</span>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="w-1.5 h-1.5 rounded-full bg-teal-400 mt-1.5 shrink-0" />
              <span>Longitudinal consultation summary for every patient</span>
            </div>
            <div className="flex items-start gap-2.5">
              <span className="w-1.5 h-1.5 rounded-full bg-teal-400 mt-1.5 shrink-0" />
              <span>Drug interaction safety checks and A4/A5 Rx printing</span>
            </div>
          </div>
        </div>

        <div className="md:col-span-7 p-8 flex flex-col justify-center space-y-6">
          <div className="space-y-1.5">
            <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
              {needsSetup ? "First-Run Admin Setup" : "Clinic Login"}
            </h2>
            <p className="text-sm text-slate-600">
              {needsSetup
                ? "Set your clinic administrator username and password to get started."
                : "Sign in with your clinic username and password to access consultations and prescriptions."}
            </p>
          </div>

          {errorMsg && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-username"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Username
              </label>
              <input
                id="login-username"
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                {needsSetup ? "Create Password" : "Password"}
              </label>
              <input
                id="login-password"
                type="password"
                autoComplete={needsSetup ? "new-password" : "current-password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            {needsSetup && (
              <div>
                <label
                  htmlFor="login-confirm-password"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Confirm Password
                </label>
                <input
                  id="login-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors"
            >
              <Lock className="w-4 h-4" />
              <span>
                {submitting
                  ? "Please wait..."
                  : needsSetup
                  ? "Save Password & Enter"
                  : "Sign In"}
              </span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
