import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import api from "../../services/api";
import toast from "react-hot-toast";
import type { Election, Candidate } from "../../types";

interface Admin { id: string; email: string; role: string; active: boolean; createdAt: string; }
interface AuditEntry { id: string; action: string; entityType: string; txHash?: string; createdAt: string; }
type Tab = "elections" | "admins" | "audit";

const emptyCandidateForm = { name: "", party: "", constituency: "" };

export default function AdminDashboard() {
  const [tab, setTab] = useState<Tab>("elections");
  const [elections, setElections] = useState<Election[]>([]);
  const [admins, setAdmins] = useState<Admin[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(false);

  // Create election form
  const [newElection, setNewElection] = useState({ title: "", description: "", startTime: "", endTime: "" });
  const [showCreate, setShowCreate] = useState(false);
  // Invite form
  const [inviteEmail, setInviteEmail] = useState("");
  // Candidate management
  const [managingCandidatesFor, setManagingCandidatesFor] = useState<string | null>(null);
  const [candidateForm, setCandidateForm] = useState(emptyCandidateForm);
  const [addingCandidate, setAddingCandidate] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      if (tab === "elections") {
        const { data } = await api.get<Election[]>("/admin/elections");
        setElections(data);
      } else if (tab === "admins") {
        const { data } = await api.get<Admin[]>("/admin/admins");
        setAdmins(data);
      } else {
        const { data } = await api.get<{ logs: AuditEntry[] }>("/admin/audit");
        setAudit(data.logs);
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error ?? "Load failed");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [tab]);

  const lifecycleAction = async (id: string, action: "open" | "close" | "tally" | "publish") => {
    try {
      await api.post(`/admin/elections/${id}/${action}`);
      toast.success(`Election ${action}ed`);
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.error ?? "Action failed");
    }
  };

  const createElection = async (ev: React.FormEvent) => {
    ev.preventDefault();
    try {
      await api.post("/admin/elections", { ...newElection, startTime: new Date(newElection.startTime).toISOString(), endTime: new Date(newElection.endTime).toISOString() });
      toast.success("Election created");
      setShowCreate(false);
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.error ?? "Create failed");
    }
  };

  const sendInvite = async (ev: React.FormEvent) => {
    ev.preventDefault();
    try {
      await api.post("/admin/invite", { email: inviteEmail });
      toast.success("Invite sent!");
      setInviteEmail("");
    } catch (err: any) {
      toast.error(err.response?.data?.error ?? "Invite failed");
    }
  };

  const revokeAdmin = async (id: string) => {
    if (!confirm("Revoke this admin's access?")) return;
    try {
      await api.patch(`/admin/admins/${id}/revoke`);
      toast.success("Access revoked");
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.error ?? "Revoke failed");
    }
  };

  const toggleCandidatePanel = (electionId: string) => {
    setManagingCandidatesFor((prev) => (prev === electionId ? null : electionId));
    setCandidateForm(emptyCandidateForm);
  };

  const addCandidate = async (ev: React.FormEvent, electionId: string) => {
    ev.preventDefault();
    setAddingCandidate(true);
    try {
      await api.post(`/admin/elections/${electionId}/candidates`, candidateForm);
      toast.success("Candidate added");
      setCandidateForm(emptyCandidateForm);
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.error ?? "Failed to add candidate");
    } finally {
      setAddingCandidate(false);
    }
  };

  const statusColor: Record<string, string> = {
    DRAFT: "bg-slate-100 text-slate-600",
    OPEN: "bg-green-100 text-green-700",
    CLOSED: "bg-yellow-100 text-yellow-700",
    TALLIED: "bg-blue-100 text-blue-700",
    PUBLISHED: "bg-purple-100 text-purple-700",
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-10">
      <h1 className="text-3xl font-bold mb-6">Admin Dashboard</h1>

      {/* Tab nav */}
      <div className="flex gap-2 mb-8 border-b border-slate-200 dark:border-slate-700">
        {(["elections", "admins", "audit"] as Tab[]).map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2 text-sm font-medium capitalize ${tab === t ? "border-b-2 border-primary-600 text-primary-600" : "text-slate-500 hover:text-slate-700"}`}>
            {t}
          </button>
        ))}
      </div>

      {/* ── Elections tab ── */}
      {tab === "elections" && (
        <div>
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-xl font-semibold">Elections</h2>
            <button onClick={() => setShowCreate(!showCreate)} className="px-4 py-2 bg-primary-600 text-white rounded-lg text-sm hover:bg-primary-700">
              + New Election
            </button>
          </div>

          {showCreate && (
            <form onSubmit={createElection} className="mb-6 p-5 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50 dark:bg-slate-800 grid grid-cols-1 md:grid-cols-2 gap-4">
              {[
                { name: "title", label: "Title", type: "text" },
                { name: "description", label: "Description", type: "text" },
                { name: "startTime", label: "Start Time", type: "datetime-local" },
                { name: "endTime", label: "End Time", type: "datetime-local" },
              ].map(({ name, label, type }) => (
                <div key={name}>
                  <label className="block text-sm font-medium mb-1">{label}</label>
                  <input type={type} value={(newElection as any)[name]} onChange={(e) => setNewElection((f) => ({ ...f, [name]: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900" />
                </div>
              ))}
              <div className="md:col-span-2 flex gap-3">
                <button type="submit" className="px-4 py-2 bg-primary-600 text-white rounded-lg text-sm hover:bg-primary-700">Create</button>
                <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 border border-slate-300 rounded-lg text-sm">Cancel</button>
              </div>
            </form>
          )}

          {loading ? <p className="text-slate-500">Loading…</p> : (
            <div className="space-y-4">
              {elections.map((e) => (
                <div key={e.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-5">
                  <div className="flex justify-between items-start mb-2">
                    <h3 className="font-semibold">{e.title}</h3>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${statusColor[e.status] ?? ""}`}>{e.status}</span>
                  </div>
                  <p className="text-sm text-slate-500 mb-1">{e.description}</p>
                  <p className="text-xs text-slate-400">{format(new Date(e.startTime), "MMM d, yyyy HH:mm")} → {format(new Date(e.endTime), "MMM d, yyyy HH:mm")} · {e.totalVotes} votes</p>
                  <div className="flex gap-2 mt-3 flex-wrap">
                    {e.status === "DRAFT" && <button onClick={() => lifecycleAction(e.id, "open")} className="px-3 py-1 bg-green-600 text-white text-xs rounded-lg hover:bg-green-700">Open</button>}
                    {e.status === "OPEN" && <button onClick={() => lifecycleAction(e.id, "close")} className="px-3 py-1 bg-yellow-600 text-white text-xs rounded-lg hover:bg-yellow-700">Close</button>}
                    {e.status === "CLOSED" && <button onClick={() => lifecycleAction(e.id, "tally")} className="px-3 py-1 bg-blue-600 text-white text-xs rounded-lg hover:bg-blue-700">Tally</button>}
                    {e.status === "TALLIED" && <button onClick={() => lifecycleAction(e.id, "publish")} className="px-3 py-1 bg-purple-600 text-white text-xs rounded-lg hover:bg-purple-700">Publish</button>}
                    {e.status === "DRAFT" && (
                      <button onClick={() => toggleCandidatePanel(e.id)} className="px-3 py-1 bg-slate-700 text-white text-xs rounded-lg hover:bg-slate-800">
                        {managingCandidatesFor === e.id ? "Hide Candidates" : `Manage Candidates (${e.candidates?.length ?? 0})`}
                      </button>
                    )}
                    <Link to={`/results/${e.id}`} className="px-3 py-1 border border-slate-300 dark:border-slate-600 text-xs rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800">Results</Link>
                  </div>

                  {/* ── Candidate management panel (DRAFT only) ── */}
                  {e.status === "DRAFT" && managingCandidatesFor === e.id && (
                    <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-700">
                      <h4 className="text-sm font-semibold mb-3">Candidates</h4>

                      {/* Existing candidates */}
                      {e.candidates && e.candidates.length > 0 ? (
                        <ul className="mb-4 space-y-1">
                          {e.candidates.map((c: Candidate) => (
                            <li key={c.id} className="flex items-center gap-3 text-sm bg-slate-50 dark:bg-slate-800 rounded-lg px-3 py-2">
                              <span className="font-medium">{c.name}</span>
                              <span className="text-slate-500">{c.party}</span>
                              <span className="text-slate-400 text-xs">· {c.constituency}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-slate-400 mb-4">No candidates yet. Add at least 2 before opening the election.</p>
                      )}

                      {/* Add candidate form */}
                      <form onSubmit={(ev) => addCandidate(ev, e.id)} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {[
                          { key: "name", placeholder: "Candidate name" },
                          { key: "party", placeholder: "Party" },
                          { key: "constituency", placeholder: "Constituency" },
                        ].map(({ key, placeholder }) => (
                          <input
                            key={key}
                            type="text"
                            placeholder={placeholder}
                            value={(candidateForm as any)[key]}
                            onChange={(ev) => setCandidateForm((f) => ({ ...f, [key]: ev.target.value }))}
                            required
                            className="px-3 py-2 text-sm border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-900"
                          />
                        ))}
                        <button
                          type="submit"
                          disabled={addingCandidate}
                          className="sm:col-span-3 px-4 py-2 bg-primary-600 text-white text-sm rounded-lg hover:bg-primary-700 disabled:opacity-50"
                        >
                          {addingCandidate ? "Adding…" : "+ Add Candidate"}
                        </button>
                      </form>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Admins tab ── */}
      {tab === "admins" && (
        <div>
          <h2 className="text-xl font-semibold mb-4">Admin Management</h2>
          <form onSubmit={sendInvite} className="flex gap-3 mb-6">
            <input type="email" placeholder="new-admin@example.com" value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)} required
              className="flex-1 px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800" />
            <button type="submit" className="px-4 py-2 bg-primary-600 text-white rounded-lg text-sm hover:bg-primary-700">Send Invite</button>
          </form>
          <div className="space-y-3">
            {admins.map((a) => (
              <div key={a.id} className="flex justify-between items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-5 py-3">
                <div>
                  <p className="font-medium">{a.email}</p>
                  <p className="text-xs text-slate-500">{a.role} · joined {format(new Date(a.createdAt), "MMM d, yyyy")}</p>
                </div>
                {a.active ? (
                  <button onClick={() => revokeAdmin(a.id)} className="px-3 py-1 border border-red-300 text-red-600 text-xs rounded-lg hover:bg-red-50">Revoke</button>
                ) : (
                  <span className="text-xs text-red-500 font-medium">Revoked</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Audit tab ── */}
      {tab === "audit" && (
        <div>
          <h2 className="text-xl font-semibold mb-4">Action History</h2>
          <div className="space-y-2">
            {audit.map((a) => (
              <div key={a.id} className="flex justify-between items-center bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-lg px-4 py-3 text-sm">
                <div>
                  <span className="font-medium">{a.action}</span>
                  <span className="text-slate-400 ml-2">({a.entityType})</span>
                  {a.txHash && <code className="ml-3 text-xs text-slate-400">{a.txHash.slice(0, 18)}…</code>}
                </div>
                <span className="text-xs text-slate-400">{format(new Date(a.createdAt), "MMM d HH:mm")}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
