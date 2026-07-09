export type Role = "VOTER" | "ADMIN" | "SUPER_ADMIN";

export interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  role: Role | null;
  userId: string | null;
  email: string | null;
  mustChangePassword: boolean;
}

export interface Election {
  id: string;
  title: string;
  description: string;
  constituency?: string;
  startTime: string;
  endTime: string;
  status: "DRAFT" | "OPEN" | "CLOSED" | "TALLIED" | "PUBLISHED";
  totalVotes: number;
  candidates: Candidate[];
  txHash?: string;
  chainId?: number;
}

export interface Candidate {
  id: string;
  name: string;
  party: string;
  constituency: string;
  voteCount: number;
  active: boolean;
  chainId?: number;
}

export interface AuditLog {
  id: string;
  action: string;
  entityType: string;
  entityId?: string;
  txHash?: string;
  createdAt: string;
}

export interface VoteReceipt {
  txHash?: string;
  castAt: string;
  revealed: boolean;
  revealTxHash?: string;
}
