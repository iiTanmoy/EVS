import React from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../store/AuthContext";
import WebcamVerification from "../components/webcam/WebcamVerification";
import toast from "react-hot-toast";

export default function RegisterFace() {
  const { logout } = useAuth();
  const navigate = useNavigate();

  const handleSuccess = () => {
    toast.success("Face identity registered. Please log in with your new password.");
    logout();
    navigate("/login");
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-800 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-xl">
        <h1 className="text-2xl font-bold mb-2">Register Your Face Identity</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
          Almost done! To verify your identity during voting, we need to capture a face embedding now.
          This is a one-time step — no raw images are stored.
        </p>
        <WebcamVerification mode="register" onSuccess={handleSuccess} />
      </div>
    </div>
  );
}
