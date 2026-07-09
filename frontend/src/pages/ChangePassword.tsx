import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../store/AuthContext";
import api from "../services/api";
import toast from "react-hot-toast";

export default function ChangePassword() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (next !== confirm) { toast.error("Passwords do not match"); return; }
    if (next.length < 10) { toast.error("Password must be at least 10 characters"); return; }
    setLoading(true);
    try {
      await api.post("/auth/change-password", { currentPassword: current, newPassword: next });
      toast.success("Password changed. Please log in again.");
      logout();
      navigate("/login");
    } catch (err: any) {
      toast.error(err.response?.data?.error ?? "Failed to change password");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-800 flex items-center justify-center px-4">
      <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 p-8">
        <h1 className="text-2xl font-bold mb-2">Set Your Password</h1>
        <p className="text-sm text-amber-600 dark:text-amber-400 mb-6 font-medium">
          ⚠ You must set a new password before continuing. Your temporary password will be invalidated.
        </p>
        <form onSubmit={handleSubmit} className="space-y-4">
          {[
            { label: "Current (temporary) password", val: current, set: setCurrent },
            { label: "New password (min 10 chars)", val: next, set: setNext },
            { label: "Confirm new password", val: confirm, set: setConfirm },
          ].map(({ label, val, set }) => (
            <div key={label}>
              <label className="block text-sm font-medium mb-1">{label}</label>
              <input type="password" value={val} onChange={(e) => set(e.target.value)} required
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-primary-500" />
            </div>
          ))}
          <button type="submit" disabled={loading}
            className="w-full py-3 bg-primary-600 text-white font-semibold rounded-xl hover:bg-primary-700 disabled:opacity-60">
            {loading ? "Saving…" : "Set Password"}
          </button>
        </form>
      </div>
    </div>
  );
}
