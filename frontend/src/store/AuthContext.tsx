import React, { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { jwtDecode } from "jwt-decode";
import type { AuthState, Role } from "../types";

interface AuthContextValue extends AuthState {
  login: (accessToken: string, refreshToken: string, role: Role, mustChangePassword?: boolean) => void;
  logout: () => void;
}

interface JwtPayload {
  sub: string;
  email: string;
  role: Role;
  mustChangePassword?: boolean;
  exp: number;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(() => {
    const accessToken = localStorage.getItem("accessToken");
    const refreshToken = localStorage.getItem("refreshToken");
    if (accessToken) {
      try {
        const payload = jwtDecode<JwtPayload>(accessToken);
        if (payload.exp * 1000 > Date.now()) {
          return {
            accessToken,
            refreshToken,
            role: payload.role,
            userId: payload.sub,
            email: payload.email,
            mustChangePassword: payload.mustChangePassword ?? false,
          };
        }
      } catch {}
    }
    return { accessToken: null, refreshToken: null, role: null, userId: null, email: null, mustChangePassword: false };
  });

  const login = (accessToken: string, refreshToken: string, role: Role, mustChangePassword = false) => {
    const payload = jwtDecode<JwtPayload>(accessToken);
    localStorage.setItem("accessToken", accessToken);
    localStorage.setItem("refreshToken", refreshToken);
    setState({ accessToken, refreshToken, role, userId: payload.sub, email: payload.email, mustChangePassword });
  };

  const logout = () => {
    localStorage.clear();
    setState({ accessToken: null, refreshToken: null, role: null, userId: null, email: null, mustChangePassword: false });
  };

  return <AuthContext.Provider value={{ ...state, login, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
