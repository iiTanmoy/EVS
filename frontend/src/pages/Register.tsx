import React, { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { z } from "zod";
import api from "../services/api";
import toast from "react-hot-toast";

const schema = z.object({
  fullName: z.string().min(2, "Full name is required"),
  govId: z.string().min(4, "Government ID must be at least 4 characters"),
  email: z.string().email("Invalid email"),
  dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use format YYYY-MM-DD"),
  constituency: z.string().min(2, "Constituency is required"),
});

type FormData = z.infer<typeof schema>;
type Errors = Partial<Record<keyof FormData, string>>;

export default function Register() {
  const navigate = useNavigate();
  const [form, setForm] = useState<FormData>({ fullName: "", govId: "", email: "", dob: "", constituency: "" });
  const [errors, setErrors] = useState<Errors>({});
  const [loading, setLoading] = useState(false);

  const validate = (): boolean => {
    const result = schema.safeParse(form);
    if (!result.success) {
      const errs: Errors = {};
      for (const e of result.error.errors) {
        errs[e.path[0] as keyof FormData] = e.message;
      }
      setErrors(errs);
      return false;
    }
    setErrors({});
    return true;
  };

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!validate()) return;
    setLoading(true);
    try {
      await api.post("/auth/register", form);
      toast.success("Registration submitted! Check your email for the verification code.");
      navigate("/verify-otp", { state: { email: form.email } });
    } catch (err: any) {
      toast.error(err.response?.data?.error ?? "Registration failed");
    } finally {
      setLoading(false);
    }
  };

  const field = (name: keyof FormData, label: string, type = "text", placeholder = "") => (
    <div>
      <label className="block text-sm font-medium mb-1">{label}</label>
      <input
        type={type}
        placeholder={placeholder}
        value={form[name]}
        onChange={(e) => setForm((f) => ({ ...f, [name]: e.target.value }))}
        className={`w-full px-3 py-2 border rounded-lg bg-white dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-primary-500 ${errors[name] ? "border-red-500" : "border-slate-300 dark:border-slate-600"}`}
      />
      {errors[name] && <p className="text-xs text-red-500 mt-1">{errors[name]}</p>}
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-800 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 p-8">
        <h1 className="text-2xl font-bold mb-2">Register to Vote</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
          Your government ID is never stored in plaintext — only an anonymised hash is kept.
        </p>
        <form onSubmit={handleSubmit} className="space-y-4">
          {field("fullName", "Full Name", "text", "Jane Doe")}
          {field("govId", "Government ID Number", "text", "AB1234567")}
          {field("email", "Email Address", "email", "jane@example.com")}
          {field("dob", "Date of Birth", "date")}
          {field("constituency", "Constituency / Ward", "text", "Ward 7 — Central")}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-primary-600 text-white font-semibold rounded-xl hover:bg-primary-700 disabled:opacity-60 mt-2"
          >
            {loading ? "Submitting…" : "Register"}
          </button>
        </form>
        <p className="text-center text-sm text-slate-500 mt-4">
          Already registered? <Link to="/login" className="text-primary-600 hover:underline">Log in</Link>
        </p>
      </div>
    </div>
  );
}
