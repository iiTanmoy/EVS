import React, { useEffect, useState } from "react";
import { format } from "date-fns";
import api from "../services/api";
import type { AuditLog } from "../types";

export default function AuditTrail() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const LIMIT = 50;

  useEffect(() => {
    setLoading(true);
    api.get<{ logs: AuditLog[]; total: number }>(`/public/audit?page=${page}&limit=${LIMIT}`)
      .then((r) => { setLogs(r.data.logs); setTotal(r.data.total); })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [page]);

  return (
    <div className="max-w-5xl mx-auto px-4 py-12">
      <h1 className="text-3xl font-bold mb-2">Public Audit Trail</h1>
      <p className="text-slate-500 dark:text-slate-400 mb-8">
        Every state-changing action is logged here and emitted as a blockchain event.
        Anyone can independently verify these entries against the on-chain event log.
      </p>

      {loading ? (
        <p className="text-slate-500">Loading…</p>
      ) : (
        <>
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden mb-6">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800">
                <tr>
                  {["Action", "Entity", "Tx Hash", "Timestamp"].map((h) => (
                    <th key={h} className="text-left px-4 py-3 font-medium text-slate-600 dark:text-slate-400">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id} className="border-t border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="px-4 py-3 font-medium">{l.action}</td>
                    <td className="px-4 py-3 text-slate-500">{l.entityType}{l.entityId ? ` (${l.entityId.slice(0, 8)}…)` : ""}</td>
                    <td className="px-4 py-3">
                      {l.txHash ? (
                        <a href={`/explorer/${l.txHash}`} className="text-primary-600 hover:underline font-mono text-xs">
                          {l.txHash.slice(0, 16)}…
                        </a>
                      ) : <span className="text-slate-400">—</span>}
                    </td>
                    <td className="px-4 py-3 text-slate-500">{format(new Date(l.createdAt), "MMM d, yyyy HH:mm:ss")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-between items-center text-sm text-slate-500">
            <span>{total} total entries</span>
            <div className="flex gap-2">
              <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}
                className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40">← Prev</button>
              <span className="px-3 py-1.5">Page {page} of {Math.ceil(total / LIMIT)}</span>
              <button onClick={() => setPage((p) => p + 1)} disabled={page >= Math.ceil(total / LIMIT)}
                className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40">Next →</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
