import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../store/AuthContext";
import api from "../../services/api";
import toast from "react-hot-toast";

function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  const toggle = () => {
    document.documentElement.classList.toggle("dark");
    setDark(!dark);
  };
  return (
    <button onClick={toggle} className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300">
      {dark ? "☀️" : "🌙"}
    </button>
  );
}

export default function Navbar() {
  const { role, email, logout } = useAuth();

  const handleLogout = async () => {
    const refreshToken = localStorage.getItem("refreshToken");
    if (refreshToken) {
      await api.post("/auth/logout", { refreshToken }).catch(() => {});
    }
    logout();
    window.location.href = "/";
  };

  return (
    <nav className="sticky top-0 z-50 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex h-16 items-center justify-between">
        <Link to="/" className="flex items-center gap-2 font-bold text-xl text-primary-600 dark:text-primary-400">
          <span>🗳️</span> EVS
        </Link>
        <div className="flex items-center gap-4">
          <ThemeToggle />
          {!role && (
            <>
              <Link to="/register" className="text-sm font-medium hover:text-primary-600">Register</Link>
              <Link to="/login" className="px-4 py-2 bg-primary-600 text-white rounded-lg text-sm font-medium hover:bg-primary-700">Login</Link>
            </>
          )}
          {role === "VOTER" && (
            <>
              <Link to="/vote" className="text-sm font-medium hover:text-primary-600">Vote</Link>
              <Link to="/audit" className="text-sm font-medium hover:text-primary-600">Audit</Link>
            </>
          )}
          {(role === "ADMIN" || role === "SUPER_ADMIN") && (
            <Link to="/admin" className="text-sm font-medium hover:text-primary-600">Admin Panel</Link>
          )}
          {role && (
            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-500 dark:text-slate-400">{email}</span>
              <button onClick={handleLogout} className="px-3 py-1.5 border border-slate-300 dark:border-slate-600 rounded-lg text-sm hover:bg-slate-50 dark:hover:bg-slate-800">
                Logout
              </button>
            </div>
          )}
        </div>
      </div>
    </nav>
  );
}
