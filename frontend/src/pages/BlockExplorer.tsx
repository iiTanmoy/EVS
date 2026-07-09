import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import api from "../services/api";

interface TxData {
  tx: {
    hash: string;
    from: string;
    to: string;
    blockNumber: number;
    data: string;
  };
  receipt: {
    status: number;
    blockNumber: number;
    gasUsed: string;
    transactionHash: string;
  };
}

export default function BlockExplorer() {
  const { txHash } = useParams<{ txHash: string }>();
  const [data, setData] = useState<TxData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!txHash) return;
    api.get<TxData>(`/public/tx/${txHash}`)
      .then((r) => setData(r.data))
      .catch((err) => setError(err.response?.data?.error ?? "Transaction not found"))
      .finally(() => setLoading(false));
  }, [txHash]);

  const row = (label: string, value: React.ReactNode) => (
    <tr className="border-b border-slate-100 dark:border-slate-800">
      <td className="py-3 pr-4 text-sm font-medium text-slate-500 w-48">{label}</td>
      <td className="py-3 text-sm font-mono break-all">{value}</td>
    </tr>
  );

  return (
    <div className="max-w-3xl mx-auto px-4 py-12">
      <h1 className="text-2xl font-bold mb-2">Transaction Details</h1>
      <p className="text-slate-500 dark:text-slate-400 mb-6 text-sm">
        Verify that your vote was permanently recorded on the blockchain.
      </p>

      {loading && <p className="text-slate-500">Fetching from blockchain…</p>}
      {error && <div className="text-red-500 p-4 bg-red-50 dark:bg-red-900/20 rounded-xl">{error}</div>}

      {data && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-6">
          <div className="flex items-center gap-2 mb-6">
            <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${data.receipt.status === 1 ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>
              {data.receipt.status === 1 ? "Success" : "Failed"}
            </span>
            <span className="text-xs text-slate-400">Block #{data.receipt.blockNumber}</span>
          </div>
          <table className="w-full">
            <tbody>
              {row("Transaction Hash", data.tx.hash)}
              {row("From", data.tx.from)}
              {row("To (Contract)", data.tx.to)}
              {row("Block Number", data.receipt.blockNumber.toLocaleString())}
              {row("Gas Used", data.receipt.gasUsed.toLocaleString())}
              {row("Status", data.receipt.status === 1 ? "✅ Confirmed" : "❌ Failed")}
            </tbody>
          </table>
          <p className="text-xs text-slate-400 mt-6">
            This transaction hash is proof your vote was counted. The on-chain data stores only an
            encrypted commitment — your candidate choice is never revealed on-chain in real time.
          </p>
        </div>
      )}
    </div>
  );
}
