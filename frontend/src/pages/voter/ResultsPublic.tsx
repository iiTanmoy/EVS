import React, { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import api from "../../services/api";
import type { Election } from "../../types";

export default function ResultsPublic() {
  const { id } = useParams<{ id: string }>();
  const [election, setElection] = useState<Election | null>(null);
  const [error, setError] = useState<string>("");

  useEffect(() => {
    api.get<Election>(`/public/elections/${id}/results`)
      .then((r) => setElection(r.data))
      .catch((err) => setError(err.response?.data?.error ?? "Failed to load results"));
  }, [id]);

  if (error) return <div className="text-center py-20 text-red-500">{error}</div>;
  if (!election) return <div className="text-center py-20 text-slate-500">Loading…</div>;

  const sorted = [...election.candidates].sort((a, b) => b.voteCount - a.voteCount);
  const winner = sorted[0];
  const chartData = sorted.map((c) => ({ name: c.name, votes: c.voteCount }));

  return (
    <div className="max-w-4xl mx-auto px-4 py-12">
      <div className="mb-8">
        <span className="text-xs font-medium bg-purple-100 dark:bg-purple-900 text-purple-700 dark:text-purple-300 px-2 py-0.5 rounded-full">{election.status}</span>
        <h1 className="text-3xl font-bold mt-2 mb-1">{election.title}</h1>
        <p className="text-slate-500 dark:text-slate-400">{election.description}</p>
      </div>

      {winner && (
        <div className="bg-primary-50 dark:bg-primary-900/30 border border-primary-200 dark:border-primary-700 rounded-xl p-5 mb-8 flex items-center gap-4">
          <div className="text-4xl">🏆</div>
          <div>
            <p className="text-sm font-medium text-primary-600 dark:text-primary-400">Winner</p>
            <p className="text-xl font-bold">{winner.name}</p>
            <p className="text-sm text-slate-500">{winner.party} · {winner.voteCount.toLocaleString()} votes</p>
          </div>
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-6 mb-8">
        <h2 className="font-semibold mb-4">Vote Distribution</h2>
        <ResponsiveContainer width="100%" height={300}>
          <BarChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="name" tick={{ fontSize: 12 }} />
            <YAxis tick={{ fontSize: 12 }} />
            <Tooltip />
            <Bar dataKey="votes" fill="#3b82f6" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden mb-8">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800">
            <tr>
              {["Rank", "Candidate", "Party", "Constituency", "Votes", "Share"].map((h) => (
                <th key={h} className="text-left px-4 py-3 font-medium text-slate-600 dark:text-slate-400">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((c, i) => (
              <tr key={c.id} className="border-t border-slate-100 dark:border-slate-800">
                <td className="px-4 py-3 font-medium">#{i + 1}</td>
                <td className="px-4 py-3 font-medium">{c.name}</td>
                <td className="px-4 py-3 text-slate-500">{c.party}</td>
                <td className="px-4 py-3 text-slate-500">{c.constituency}</td>
                <td className="px-4 py-3 font-semibold">{c.voteCount.toLocaleString()}</td>
                <td className="px-4 py-3 text-slate-500">
                  {election.totalVotes > 0 ? ((c.voteCount / election.totalVotes) * 100).toFixed(1) : "0"}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-slate-400 text-center">
        Total votes: {election.totalVotes.toLocaleString()} ·
        Results are independently verifiable from on-chain data. <Link to="/audit" className="text-primary-600 hover:underline">View audit trail →</Link>
      </p>
    </div>
  );
}
