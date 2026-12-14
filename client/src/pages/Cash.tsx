import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api, ApiError } from "../api";
import { useAuth } from "../auth/AuthContext";
import type {
  CashCurrent,
  CashPaymentLine,
  CashSessionEntry,
  PaginatedResult,
  PaymentMethod,
} from "../types";
import { useToast } from "../components/ToastContext";

const METHOD_LABELS: Record<PaymentMethod, string> = {
  ESPECES: "Espèces",
  CARTE: "Carte",
  MOBILE_MONEY: "Mobile Money",
};

function formatDateTime(value: string | null) {
  return value ? new Date(value).toLocaleString("fr-FR") : "—";
}

function PaymentTable({ payments }: { payments: CashPaymentLine[] }) {
  if (payments.length === 0) return <p className="hint">Aucun encaissement.</p>;
  return (
    <table>
      <thead>
        <tr>
          <th>Heure</th>
          <th>Commande</th>
          <th>Client</th>
          <th>Moyen</th>
          <th>Montant</th>
        </tr>
      </thead>
      <tbody>
        {payments.map((payment) => (
          <tr key={payment.id}>
            <td>{new Date(payment.createdAt).toLocaleTimeString("fr-FR")}</td>
            <td>{payment.order?.reference ?? "—"}</td>
            <td>{payment.order?.client.name ?? "—"}</td>
            <td>{METHOD_LABELS[payment.method]}</td>
            <td>{payment.amount.toLocaleString()} F</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Cash() {
  const { employee } = useAuth();
  const { showToast } = useToast();
  const canManage = employee?.role === "ADMIN" || employee?.role === "GERANT";

  const [current, setCurrent] = useState<CashCurrent | null>(null);
  const [sessions, setSessions] = useState<CashSessionEntry[]>([]);
  const [openingFloat, setOpeningFloat] = useState("");
  const [countedCash, setCountedCash] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  function load() {
    api<CashCurrent>("/cash/current").then(setCurrent);
    if (canManage) {
      api<PaginatedResult<CashSessionEntry>>("/cash/sessions?pageSize=20").then((res) =>
        setSessions(res.items)
      );
    }
  }

  useEffect(load, [canManage]);

  async function openDrawer(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api("/cash/open", {
        method: "POST",
        body: JSON.stringify({ openingFloat: Number(openingFloat || 0) }),
      });
      setOpeningFloat("");
      load();
      showToast("Caisse ouverte");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Impossible d'ouvrir la caisse");
    }
  }

  async function closeDrawer(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const result = await api<{ difference: number }>("/cash/close", {
        method: "POST",
        body: JSON.stringify({
          countedCash: Number(countedCash),
          note: note.trim() || undefined,
        }),
      });
      setCountedCash("");
      setNote("");
      load();
      const difference = result.difference;
      showToast(
        difference === 0
          ? "Caisse clôturée, aucun écart"
          : `Caisse clôturée, écart de ${difference.toLocaleString()} F`,
        difference === 0 ? "success" : "error"
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Impossible de clôturer la caisse");
    }
  }

  if (!current) return <p>Chargement...</p>;

  const session = current.session;

  return (
    <div>
      <h2>Caisse</h2>
      {error && <p className="error">{error}</p>}

      {session ? (
        <>
          <p className="hint">
            Ouverte le {formatDateTime(session.openedAt)} par {session.employee.name}.
          </p>
          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-value">{session.openingFloat.toLocaleString()} F</div>
              <div className="stat-label">Fond de caisse</div>
            </div>
            <div className="stat-card">
              <div className="stat-value">
                {current.sessionTotals?.byMethod.ESPECES.toLocaleString() ?? 0} F
              </div>
              <div className="stat-label">Espèces encaissées</div>
            </div>
            <div className="stat-card">
              <div className="stat-value">{current.expectedCash?.toLocaleString() ?? 0} F</div>
              <div className="stat-label">Attendu en caisse</div>
            </div>
            <div className="stat-card">
              <div className="stat-value">{current.sessionTotals?.total.toLocaleString() ?? 0} F</div>
              <div className="stat-label">Total encaissé</div>
            </div>
          </div>

          <h3>Encaissements de la session</h3>
          <PaymentTable payments={session.payments ?? []} />

          <form className="inline-form" onSubmit={closeDrawer}>
            <input
              type="number"
              min="0"
              step="0.01"
              placeholder="Espèces comptées"
              value={countedCash}
              onChange={(e) => setCountedCash(e.target.value)}
              required
            />
            <input
              placeholder="Note (optionnel)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <button type="submit" className="primary">
              Clôturer la caisse
            </button>
          </form>
        </>
      ) : (
        <form className="inline-form" onSubmit={openDrawer}>
          <input
            type="number"
            min="0"
            step="0.01"
            placeholder="Fond de caisse"
            value={openingFloat}
            onChange={(e) => setOpeningFloat(e.target.value)}
          />
          <button type="submit" className="primary">
            Ouvrir la caisse
          </button>
        </form>
      )}

      <h3>Encaissements du jour</h3>
      <p className="hint">
        {current.today.count} paiement(s) — {current.today.total.toLocaleString()} F, dont{" "}
        {current.today.byMethod.ESPECES.toLocaleString()} F en espèces.
      </p>
      <PaymentTable payments={current.today.payments} />

      {canManage && (
        <>
          <h3>Historique des caisses</h3>
          <table>
            <thead>
              <tr>
                <th>Ouverture</th>
                <th>Clôture</th>
                <th>Employé</th>
                <th>Fond</th>
                <th>Attendu</th>
                <th>Compté</th>
                <th>Écart</th>
              </tr>
            </thead>
            <tbody>
              {sessions.map((entry) => (
                <tr key={entry.id} className={entry.difference ? "overdue-row" : undefined}>
                  <td>{formatDateTime(entry.openedAt)}</td>
                  <td>{formatDateTime(entry.closedAt)}</td>
                  <td>{entry.employee.name}</td>
                  <td>{entry.openingFloat.toLocaleString()} F</td>
                  <td>{entry.expectedCash.toLocaleString()} F</td>
                  <td>{entry.countedCash === null ? "—" : `${entry.countedCash.toLocaleString()} F`}</td>
                  <td>{entry.difference === null ? "—" : `${entry.difference.toLocaleString()} F`}</td>
                </tr>
              ))}
              {sessions.length === 0 && (
                <tr>
                  <td colSpan={7}>Aucune caisse clôturée.</td>
                </tr>
              )}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
