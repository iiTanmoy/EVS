import React, { useState } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import api from "../services/api";
import toast from "react-hot-toast";

export default function VerifyOTP() {
  const navigate = useNavigate();
  const location = useLocation();
  const email: string = (location.state as any)?.email ?? "";

  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);

  const handleVerify = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (otp.length !== 6) { toast.error("Enter the 6-digit OTP"); return; }
    setLoading(true);
    try {
      await api.post("/auth/verify-otp", { email, otp });
      toast.success("Verification successful! Your login credentials have been emailed.");
      navigate("/login");
    } catch (err: any) {
      toast.error(err.response?.data?.error ?? "Verification failed");
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setResending(true);
    try {
      await api.post("/auth/resend-otp", { email });
      toast.success("New OTP sent to your email.");
    } catch (err: any) {
      toast.error(err.response?.data?.error ?? "Could not resend OTP");
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-800 flex items-center justify-center px-4">
      <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 p-8">
        <h1 className="text-2xl font-bold mb-2">Verify Your Email</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
          A 6-digit code was sent to <strong>{email}</strong>. It expires in 5 minutes.
        </p>
        <form onSubmit={handleVerify} className="space-y-4">
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
            placeholder="000000"
            className="w-full px-4 py-3 text-center text-2xl tracking-[0.5rem] border border-slate-300 dark:border-slate-600 rounded-xl bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-primary-500"
          />
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-primary-600 text-white font-semibold rounded-xl hover:bg-primary-700 disabled:opacity-60"
          >
            {loading ? "Verifying…" : "Verify"}
          </button>
        </form>
        <div className="mt-4 flex justify-between text-sm">
          <button onClick={handleResend} disabled={resending} className="text-primary-600 hover:underline disabled:opacity-50">
            {resending ? "Sending…" : "Resend OTP"}
          </button>
          <Link to="/register" className="text-slate-500 hover:underline">Back to register</Link>
        </div>
      </div>
    </div>
  );
}
