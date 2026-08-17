import { useEffect, useState } from "react";
import { api } from "../api";
import type { Order, OrderStatus } from "../types";
import { STATUS_LABELS } from "../types";

export default function Dashboard() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [clientCount, setClientCount] = useState(0);

  useEffect(() => {
    api<Order[]>("/orders").then(setOrders);
    api<{ id: string }[]>("/clients").then((c) => setClientCount(c.length));
  }, []);

  const statusCounts = orders.reduce<Record<string, number>>((acc, o) => {
    acc[o.status] = (acc[o.status] || 0) + 1;
    return acc;
  }, {});

  const totalRevenue = orders
    .flatMap((o) => o.payments)
    .reduce((sum, p) => sum + p.amount, 0);

  return (
    <div>
      <h2>Tableau de bord</h2>
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-value">{orders.length}</div>
          <div className="stat-label">Commandes</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{clientCount}</div>
          <div className="stat-label">Clients</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{totalRevenue.toLocaleString()} F</div>
          <div className="stat-label">Encaissé</div>
        </div>
        {(Object.keys(STATUS_LABELS) as OrderStatus[]).map((status) => (
          <div className="stat-card" key={status}>
            <div className="stat-value">{statusCounts[status] || 0}</div>
            <div className="stat-label">{STATUS_LABELS[status]}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
