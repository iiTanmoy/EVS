import React, { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../../store/AuthContext";
import type { Role } from "../../types";

interface Props {
  children: ReactNode;
  roles?: Role[];
  redirectTo?: string;
}

export default function ProtectedRoute({ children, roles, redirectTo = "/login" }: Props) {
  const { accessToken, role, mustChangePassword } = useAuth();

  if (!accessToken) return <Navigate to={redirectTo} replace />;
  if (roles && role && !roles.includes(role)) return <Navigate to="/unauthorized" replace />;
  if (mustChangePassword && !window.location.pathname.includes("/change-password")) {
    return <Navigate to="/change-password" replace />;
  }

  return <>{children}</>;
}
