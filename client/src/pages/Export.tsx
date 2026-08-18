import { useState } from "react";
import { downloadFile } from "../api";
import { useToast } from "../components/ToastContext";
import { firstOfMonthInputValue, todayInputValue } from "../dateUtils";

interface ExportTarget {
  key: string;
  label: string;
  path: string;
  filename: string;
}

const TARGETS: ExportTarget[] = [
  { key: "orders", label: "Commandes", path: "/orders/export", filename: "commandes.csv" },
  { key: "payments", label: "Paiements", path: "/payments/export", filename: "paiements.csv" },
  { key: "expenses", label: "Dépenses", path: "/expenses/export", filename: "depenses.csv" },
];

export default function Export() {
  const { showToast } = useToast();
  const [from, setFrom] = useState(firstOfMonthInputValue());
  const [to, setTo] = useState(todayInputValue());
  const [downloading, setDownloading] = useState<string | null>(null);

  async function handleDownload(target: ExportTarget) {
    setDownloading(target.key);
    try {
      const params = new URLSearchParams();
      if (from) params.set("from", new Date(`${from}T00:00:00.000Z`).toISOString());
      if (to) params.set("to", new Date(`${to}T23:59:59.999Z`).toISOString());
      await downloadFile(`${target.path}?${params}`, target.filename);
      showToast(`Export "${target.label}" téléchargé`);
    } catch {
      showToast(`Impossible d'exporter "${target.label}"`, "error");
    } finally {
      setDownloading(null);
    }
  }

  return (
    <div>
      <h2>Export comptable</h2>
      <p>
        Téléchargez les commandes, paiements ou dépenses d'une période au format CSV, prêt à ouvrir
        dans Excel ou tout tableur.
      </p>

      <div className="inline-form">
        <label>
          Du
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          Au
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>

      <div className="export-cards">
        {TARGETS.map((target) => (
          <div className="export-card" key={target.key}>
            <h3>{target.label}</h3>
            <button
              type="button"
              className="primary"
              disabled={downloading === target.key}
              onClick={() => handleDownload(target)}
            >
              {downloading === target.key ? "Téléchargement..." : "Télécharger CSV"}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
