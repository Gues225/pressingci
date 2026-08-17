import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api } from "../api";
import type { Client, Order } from "../types";
import { STATUS_LABELS } from "../types";

type ClientWithOrders = Client & { orders: Order[] };

export default function Clients() {
  const [clients, setClients] = useState<Client[]>([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);

  const [selectedClient, setSelectedClient] = useState<ClientWithOrders | null>(null);

  function load() {
    api<Client[]>("/clients").then(setClients);
  }

  useEffect(load, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api("/clients", {
        method: "POST",
        body: JSON.stringify({ name, phone, email: email || undefined }),
      });
      setName("");
      setPhone("");
      setEmail("");
      load();
    } catch {
      setError("Impossible de créer le client (vérifiez les champs)");
    }
  }

  async function openHistory(client: Client) {
    const detail = await api<ClientWithOrders>(`/clients/${client.id}`);
    setSelectedClient(detail);
  }

  function orderTotal(order: Order) {
    return order.items.reduce((sum, it) => sum + it.unitPrice * it.quantity, 0);
  }

  return (
    <div>
      <h2>Clients</h2>
      <form className="inline-form" onSubmit={handleSubmit}>
        <input placeholder="Nom" value={name} onChange={(e) => setName(e.target.value)} required />
        <input
          placeholder="Téléphone"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          required
        />
        <input
          placeholder="Email (optionnel)"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          type="email"
        />
        <button type="submit">Ajouter</button>
      </form>
      {error && <p className="error">{error}</p>}
      <table>
        <thead>
          <tr>
            <th>Nom</th>
            <th>Téléphone</th>
            <th>Email</th>
          </tr>
        </thead>
        <tbody>
          {clients.map((c) => (
            <tr key={c.id} className="clickable-row" onClick={() => openHistory(c)}>
              <td>{c.name}</td>
              <td>{c.phone}</td>
              <td>{c.email || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {selectedClient && (
        <div className="modal-backdrop" onClick={() => setSelectedClient(null)}>
          <div className="modal history-modal" onClick={(e) => e.stopPropagation()}>
            <h3>Historique — {selectedClient.name}</h3>
            <p>
              {selectedClient.phone}
              {selectedClient.email ? ` · ${selectedClient.email}` : ""}
            </p>
            {selectedClient.orders.length === 0 ? (
              <p>Aucune commande pour ce client.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Référence</th>
                    <th>Date</th>
                    <th>Statut</th>
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedClient.orders.map((order) => (
                    <tr key={order.id}>
                      <td>{order.reference}</td>
                      <td>{new Date(order.createdAt).toLocaleDateString("fr-FR")}</td>
                      <td>{STATUS_LABELS[order.status]}</td>
                      <td>{orderTotal(order).toLocaleString()} F</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="modal-actions">
              <button type="button" onClick={() => setSelectedClient(null)}>
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
