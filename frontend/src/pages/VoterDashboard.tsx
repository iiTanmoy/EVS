import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { formatDistanceToNow } from "date-fns";
import api from "../services/api";
import WebcamVerification from "../components/webcam/WebcamVerification";
import toast from "react-hot-toast";
import type { Election } from "../types";

export default function VoterDashboard() {
  const navigate = useNavigate();
  const [elections, setElections] = useState<Election[]>([]);
  const [selected, setSelected] = useState<Election | null>(null);
  const [selectedCandidate, setSelectedCandidate] = useState<string>("");
  const [faceVerified, setFaceVerified] = useState(false);
  const [faceLocked, setFaceLocked] = useState(false);
  const [voting, setVoting] = useState(false);
  const [receipt, setReceipt] = useState<{ txHash?: string; voteId: string } | null>(null);
  const [showWebcam, setShowWebcam] = useState(false);
  const [hasEmbedding, setHasEmbedding] = useState<boolean | null>(null);

  useEffect(() => {
    api.get<Election[]>("/public/elections")
      .then((r) => setElections(r.data.filter((e) => e.status === "OPEN")))
      .catch(console.error);

    api.get<{ hasEmbedding: boolean }>("/verify/face/status")
      .then((r) => setHasEmbedding(r.data.hasEmbedding))
      .catch(() => setHasEmbedding(false));
  }, []);

  const handleCastVote = async () => {
    if (!selected || !selectedCandidate) { toast.error("Select a candidate"); return; }
    if (faceLocked) { toast.error("Booth is locked. Retry face verification."); return; }
    setVoting(true);
    try {
      const { data } = await api.post("/vote/cast", { electionId: selected.id, candidateId: selectedCandidate });
      setReceipt(data);
      toast.success("Vote cast! Check your email for the transaction hash.");
    } catch (err: any) {
      toast.error(err.response?.data?.error ?? "Vote failed");
    } finally {
      setVoting(false);
    }
  };

  if (receipt) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <div className="text-6xl mb-4">✅</div>
        <h1 className="text-2xl font-bold mb-2">Vote Recorded</h1>
        <p className="text-slate-500 mb-4">Your vote has been permanently recorded on the blockchain.</p>
        {receipt.txHash && (
          <div className="bg-slate-50 dark:bg-slate-800 rounded-xl p-4 text-left mb-4">
            <p className="text-xs text-slate-500 mb-1">Transaction Hash</p>
            <code className="text-xs break-all">{receipt.txHash}</code>
          </div>
        )}
        <a href={`/explorer/${receipt.txHash}`} className="text-primary-600 hover:underline text-sm">
          Verify on Block Explorer →
        </a>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-10">
      <h1 className="text-3xl font-bold mb-2">Voter Portal</h1>
      <p className="text-slate-500 dark:text-slate-400 mb-8">Select an election, verify your identity, and cast your vote.</p>

      {hasEmbedding === false && (
        <div className="mb-6 p-4 bg-amber-50 dark:bg-amber-900/30 border border-amber-300 dark:border-amber-600 rounded-xl flex items-start gap-3">
          <span className="text-amber-500 text-xl">⚠</span>
          <div>
            <p className="font-semibold text-amber-800 dark:text-amber-300 text-sm">Face identity not registered</p>
            <p className="text-sm text-amber-700 dark:text-amber-400 mt-0.5">
              You must register your face before you can vote. Identity verification will fail without it.
            </p>
            <button
              onClick={() => navigate("/register-face")}
              className="mt-2 px-3 py-1.5 bg-amber-600 text-white text-xs rounded-lg hover:bg-amber-700"
            >
              Register Face Now →
            </button>
          </div>
        </div>
      )}

      {elections.length === 0 && (
        <div className="text-center py-16 text-slate-500">No elections are currently open for voting.</div>
      )}

      <div className="grid md:grid-cols-2 gap-6 mb-10">
        {elections.map((e) => (
          <div
            key={e.id}
            onClick={() => { setSelected(e); setSelectedCandidate(""); setFaceVerified(false); setShowWebcam(false); }}
            className={`cursor-pointer rounded-xl border p-5 transition hover:border-primary-500 ${selected?.id === e.id ? "border-primary-500 ring-2 ring-primary-200 dark:ring-primary-800" : "border-slate-200 dark:border-slate-700"}`}
          >
            <div className="flex justify-between mb-2">
              <h3 className="font-semibold">{e.title}</h3>
              <span className="text-xs bg-green-100 dark:bg-green-900 text-green-700 dark:text-green-300 px-2 py-0.5 rounded-full">OPEN</span>
            </div>
            <p className="text-sm text-slate-500">{e.description}</p>
            <p className="text-xs text-slate-400 mt-2">Closes {formatDistanceToNow(new Date(e.endTime), { addSuffix: true })}</p>
          </div>
        ))}
      </div>

      {selected && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-6">
          <h2 className="text-xl font-semibold mb-4">Cast Vote: {selected.title}</h2>

          {/* Step 1: Face verification */}
          <div className="mb-6">
            <h3 className="font-medium mb-3">Step 1: Identity Verification</h3>
            {!showWebcam && !faceVerified && (
              <button onClick={() => setShowWebcam(true)} className="px-4 py-2 border border-primary-500 text-primary-600 rounded-lg text-sm hover:bg-primary-50">
                Start Webcam Verification
              </button>
            )}
            {showWebcam && !faceVerified && (
              <WebcamVerification
                mode="verify"
                isActive={showWebcam && !faceLocked}
                onSuccess={() => setFaceVerified(true)}
                onLockout={() => setFaceLocked(true)}
              />
            )}
            {faceVerified && <p className="text-green-600 dark:text-green-400 text-sm font-medium">✓ Identity verified</p>}
            {faceLocked && <p className="text-red-600 dark:text-red-400 text-sm font-medium">✗ Booth locked — see webcam panel</p>}
          </div>

          {/* Step 2: Select candidate */}
          <div className="mb-6">
            <h3 className="font-medium mb-3">Step 2: Select Candidate</h3>
            <div className="space-y-2">
              {selected.candidates.filter((c) => c.active).map((c) => (
                <label key={c.id} className={`flex items-center gap-3 p-3 border rounded-lg cursor-pointer ${selectedCandidate === c.id ? "border-primary-500 bg-primary-50 dark:bg-primary-900/20" : "border-slate-200 dark:border-slate-700"}`}>
                  <input
                    type="radio"
                    name="candidate"
                    value={c.id}
                    checked={selectedCandidate === c.id}
                    onChange={() => setSelectedCandidate(c.id)}
                    className="accent-primary-600"
                  />
                  <div>
                    <p className="font-medium">{c.name}</p>
                    <p className="text-xs text-slate-500">{c.party} · {c.constituency}</p>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* Step 3: Cast */}
          <button
            onClick={handleCastVote}
            disabled={voting || !selectedCandidate || faceLocked}
            className="w-full py-3 bg-primary-600 text-white font-semibold rounded-xl hover:bg-primary-700 disabled:opacity-60"
          >
            {voting ? "Recording vote on blockchain…" : "Cast Vote Securely"}
          </button>
          <p className="text-xs text-slate-400 mt-2 text-center">
            Your vote is stored as an encrypted commitment. Choices are only revealed during official tallying.
          </p>
        </div>
      )}
    </div>
  );
}
