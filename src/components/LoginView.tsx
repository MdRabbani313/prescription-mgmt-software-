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
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8 space-y-6">
        <div className="space-y-2">
          <div className="flex items-center gap-2.5 text-teal-700">
            <Stethoscope className="w-6 h-6 shrink-0" />
            <span className="text-lg font-semibold text-slate-900 tracking-tight">
              EVD Rx
            </span>
          </div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            {needsSetup ? "First-Run Admin Setup" : "Clinic Login"}
          </h1>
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
  );
}
