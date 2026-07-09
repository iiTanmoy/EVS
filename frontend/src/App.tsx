import React from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import { AuthProvider } from "./store/AuthContext";
import Navbar from "./components/layout/Navbar";
import ProtectedRoute from "./components/layout/ProtectedRoute";

import Landing from "./pages/Landing";
import Register from "./pages/Register";
import VerifyOTP from "./pages/VerifyOTP";
import Login from "./pages/Login";
import ChangePassword from "./pages/ChangePassword";
import RegisterFace from "./pages/RegisterFace";
import VoterDashboard from "./pages/VoterDashboard";
import AdminDashboard from "./pages/admin/AdminDashboard";
import ResultsPublic from "./pages/voter/ResultsPublic";
import AuditTrail from "./pages/AuditTrail";
import BlockExplorer from "./pages/BlockExplorer";

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Navbar />
        <Toaster position="top-right" />
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/register" element={<Register />} />
          <Route path="/verify-otp" element={<VerifyOTP />} />
          <Route path="/login" element={<Login />} />
          <Route path="/audit" element={<AuditTrail />} />
          <Route path="/results/:id" element={<ResultsPublic />} />
          <Route path="/explorer/:txHash" element={<BlockExplorer />} />
          <Route
            path="/change-password"
            element={
              <ProtectedRoute>
                <ChangePassword />
              </ProtectedRoute>
            }
          />
          <Route
            path="/register-face"
            element={
              <ProtectedRoute roles={["VOTER"]}>
                <RegisterFace />
              </ProtectedRoute>
            }
          />
          <Route
            path="/vote"
            element={
              <ProtectedRoute roles={["VOTER"]}>
                <VoterDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/*"
            element={
              <ProtectedRoute roles={["ADMIN", "SUPER_ADMIN"]}>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route path="/unauthorized" element={<div className="text-center py-20 text-red-500 text-xl">403 — Unauthorized</div>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
