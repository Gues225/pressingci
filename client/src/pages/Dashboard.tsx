import { useEffect, useState } from "react";
import { api } from "../api";
import type { OrderStatus } from "../types";
import { STATUS_LABELS } from "../types";

interface Summary {
  totalOrders: number;
  totalClients: number;
  totalRevenue: number;
  totalDue: number;
  overdueCount: number;
  overdueOrders: { reference: string; clientName: string; dueDate: string }[];
  statusCounts: Record<string, number>;
  revenueByDay: { date: string; amount: number }[];
}

export default function Dashboard() {
  const [summary, setSummary] = useState<Summary | null>(null);

  useEffect(() => {
    api<Summary>("/dashboard/summary").then(setSummary);
  }, []);

  if (!summary) return <p>Chargement...</p>;

  const maxDay = Math.max(...summary.revenueByDay.map((d) => d.amount), 1);

  return (
    <div>
      <h2>Tableau de bord</h2>
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-value">{summary.totalOrders}</div>
          <div className="stat-label">Commandes</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{summary.totalClients}</div>
          <div className="stat-label">Clients</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{summary.totalRevenue.toLocaleString()} F</div>
          <div className="stat-label">Encaissé</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{summary.totalDue.toLocaleString()} F</div>
          <div className="stat-label">Restant dû</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{summary.overdueCount}</div>
          <div className="stat-label">En retard</div>
        </div>
        {(Object.keys(STATUS_LABELS) as OrderStatus[]).map((status) => (
          <div className="stat-card" key={status}>
            <div className="stat-value">{summary.statusCounts[status] || 0}</div>
            <div className="stat-label">{STATUS_LABELS[status]}</div>
          </div>
        ))}
      </div>

      <h3 className="section-title">Encaissements (7 derniers jours)</h3>
      <div className="revenue-chart">
        {summary.revenueByDay.map((day) => (
          <div className="revenue-bar-wrap" key={day.date}>
            <div
              className="revenue-bar"
              style={{ height: `${Math.max((day.amount / maxDay) * 100, 2)}%` }}
              title={`${day.amount.toLocaleString()} F`}
            />
            <div className="revenue-bar-label">
              {new Date(day.date).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })}
            </div>
          </div>
        ))}
      </div>

      <h3 className="section-title">Commandes en retard</h3>
      {summary.overdueOrders.length === 0 ? (
        <p>Aucune commande en retard.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Référence</th>
              <th>Client</th>
              <th>Échéance</th>
            </tr>
          </thead>
          <tbody>
            {summary.overdueOrders.map((o) => (
              <tr key={o.reference} className="overdue-row">
                <td>{o.reference}</td>
                <td>{o.clientName}</td>
                <td>{new Date(o.dueDate).toLocaleDateString("fr-FR")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
