import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { format, formatDistanceToNow } from "date-fns";
import api from "../services/api";
import type { Election } from "../types";

interface PastElection {
  id: string;
  title: string;
  endTime: string;
  totalVotes: number;
  winner: { name: string; party: string; voteCount: number } | null;
}

export default function Landing() {
  const [liveElections, setLiveElections] = useState<Election[]>([]);
  const [pastElections, setPastElections] = useState<PastElection[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.get<Election[]>("/public/elections"),
      api.get<PastElection[]>("/public/elections/past"),
    ])
      .then(([live, past]) => {
        setLiveElections(live.data);
        setPastElections(past.data);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="min-h-screen">
      {/* Hero */}
      <section className="bg-gradient-to-br from-primary-600 to-primary-900 text-white py-24 px-4">
        <div className="max-w-4xl mx-auto text-center">
          <h1 className="text-5xl font-extrabold mb-6 leading-tight">
            Secure, Transparent,<br />Blockchain-Verified Elections
          </h1>
          <p className="text-xl text-blue-100 mb-10 max-w-2xl mx-auto">
            Every vote is an encrypted commitment on-chain. Independently verifiable.
            Nobody — not even the admin — can see who you voted for in real time.
          </p>
          <div className="flex gap-4 justify-center flex-wrap">
            <Link to="/register" className="px-8 py-3 bg-white text-primary-700 font-semibold rounded-xl hover:bg-blue-50 transition">
              Register to Vote
            </Link>
            <Link to="/audit" className="px-8 py-3 border-2 border-white text-white font-semibold rounded-xl hover:bg-white/10 transition">
              View Audit Trail
            </Link>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="py-16 px-4 bg-white dark:bg-slate-900">
        <div className="max-w-5xl mx-auto">
          <h2 className="text-3xl font-bold text-center mb-12">How It Works</h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
            {[
              { step: "1", title: "Register", desc: "Submit your details and verify your identity with a one-time code sent to your email." },
              { step: "2", title: "Verify Face", desc: "A liveness check confirms you're physically present. Only an encrypted embedding is stored — never your photo." },
              { step: "3", title: "Cast Vote", desc: "Your vote is recorded as a cryptographic commitment on the blockchain. Not even real-time observers can see your choice." },
              { step: "4", title: "Verify Receipt", desc: "Get a transaction hash via email. Look up your transaction on our block explorer to confirm it was counted." },
            ].map((item) => (
              <div key={item.step} className="text-center">
                <div className="w-12 h-12 bg-primary-600 text-white rounded-full flex items-center justify-center text-xl font-bold mx-auto mb-4">
                  {item.step}
                </div>
                <h3 className="font-semibold text-lg mb-2">{item.title}</h3>
                <p className="text-slate-600 dark:text-slate-400 text-sm">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Active elections */}
      <section className="py-16 px-4 bg-slate-50 dark:bg-slate-800">
        <div className="max-w-5xl mx-auto">
          <h2 className="text-2xl font-bold mb-8">Active Elections</h2>
          {loading ? (
            <p className="text-slate-500">Loading…</p>
          ) : liveElections.length === 0 ? (
            <p className="text-slate-500 dark:text-slate-400">No elections are currently open.</p>
          ) : (
            <div className="grid md:grid-cols-2 gap-6">
              {liveElections.map((e) => (
                <div key={e.id} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-700 p-6">
                  <div className="flex justify-between items-start mb-2">
                    <h3 className="font-semibold text-lg">{e.title}</h3>
                    <span className="px-2 py-0.5 bg-green-100 dark:bg-green-900 text-green-700 dark:text-green-300 text-xs rounded-full font-medium">
                      {e.status}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mb-3">{e.description}</p>
                  <p className="text-xs text-slate-500">
                    Closes {formatDistanceToNow(new Date(e.endTime), { addSuffix: true })}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">{e.totalVotes} votes cast</p>
                  <Link to="/vote" className="mt-4 inline-block px-4 py-2 bg-primary-600 text-white text-sm rounded-lg hover:bg-primary-700">
                    Go to Voting Portal →
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Past elections */}
      <section className="py-16 px-4 bg-white dark:bg-slate-900">
        <div className="max-w-5xl mx-auto">
          <h2 className="text-2xl font-bold mb-8">Past Elections</h2>
          {loading ? (
            <p className="text-slate-500">Loading…</p>
          ) : pastElections.length === 0 ? (
            <p className="text-slate-500 dark:text-slate-400">No published results yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-700 text-left text-slate-500">
                    <th className="pb-3 pr-4">Election</th>
                    <th className="pb-3 pr-4">Date</th>
                    <th className="pb-3 pr-4">Winner</th>
                    <th className="pb-3 pr-4">Total Votes</th>
                    <th className="pb-3">Results</th>
                  </tr>
                </thead>
                <tbody>
                  {pastElections.map((e) => (
                    <tr key={e.id} className="border-b border-slate-100 dark:border-slate-800">
                      <td className="py-3 pr-4 font-medium">{e.title}</td>
                      <td className="py-3 pr-4 text-slate-500">{format(new Date(e.endTime), "MMM d, yyyy")}</td>
                      <td className="py-3 pr-4">
                        {e.winner ? `${e.winner.name} (${e.winner.party})` : "—"}
                      </td>
                      <td className="py-3 pr-4">{e.totalVotes.toLocaleString()}</td>
                      <td className="py-3">
                        <Link to={`/results/${e.id}`} className="text-primary-600 hover:underline">View →</Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
