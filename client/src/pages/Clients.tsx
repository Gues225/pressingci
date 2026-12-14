import { useEffect, useState } from "react";
import type { FormEvent, MouseEvent } from "react";
import { api, ApiError } from "../api";
import { useAuth } from "../auth/AuthContext";
import type { Client, Order, PaginatedResult } from "../types";
import { STATUS_LABELS } from "../types";
import { useToast } from "../components/ToastContext";
import Pagination from "../components/Pagination";

type ClientWithOrders = Client & { orders: Order[] };

interface ClientDraft {
  name: string;
  phone: string;
  email: string;
  address: string;
}

const emptyDraft: ClientDraft = { name: "", phone: "", email: "", address: "" };

type SortField = "name" | "phone" | "createdAt";

export default function Clients() {
  const { showToast } = useToast();
  // Owner viewing every laverie: two clients can share a name and a phone
  // across shops, so the laverie has to be visible to tell them apart.
  const { activeShopId, shopName } = useAuth();
  const showShopColumn = !activeShopId;
  const [result, setResult] = useState<PaginatedResult<Client> | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState<SortField>("createdAt");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);

  const [selectedClient, setSelectedClient] = useState<ClientWithOrders | null>(null);

  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [draft, setDraft] = useState<ClientDraft>(emptyDraft);
  const [editError, setEditError] = useState<string | null>(null);

  function load() {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: "15",
      sortBy,
      sortDir,
    });
    if (search) params.set("search", search);
    api<PaginatedResult<Client>>(`/clients?${params}`).then(setResult);
  }

  useEffect(load, [page, sortBy, sortDir, search]);

  function toggleSort(field: SortField) {
    if (sortBy === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(field);
      setSortDir("asc");
    }
    setPage(1);
  }

  function sortIndicator(field: SortField) {
    if (sortBy !== field) return null;
    return sortDir === "asc" ? "▲" : "▼";
  }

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
      showToast("Client ajouté");
    } catch {
      setError("Impossible de créer le client (vérifiez les champs)");
    }
  }

  async function openHistory(client: Client) {
    const detail = await api<ClientWithOrders>(`/clients/${client.id}`);
    setSelectedClient(detail);
  }

  function openEdit(e: MouseEvent, client: Client) {
    e.stopPropagation();
    setEditingClient(client);
    setEditError(null);
    setDraft({
      name: client.name,
      phone: client.phone,
      email: client.email || "",
      address: client.address || "",
    });
  }

  async function handleEditSubmit(e: FormEvent) {
    e.preventDefault();
    if (!editingClient) return;
    setEditError(null);
    try {
      await api(`/clients/${editingClient.id}`, {
        method: "PUT",
        body: JSON.stringify({
          name: draft.name,
          phone: draft.phone,
          email: draft.email || undefined,
          address: draft.address || undefined,
        }),
      });
      setEditingClient(null);
      load();
      showToast("Client modifié");
    } catch {
      setEditError("Impossible d'enregistrer les modifications");
    }
  }

  async function handleDelete(e: MouseEvent, client: Client) {
    e.stopPropagation();
    if (!window.confirm(`Supprimer le client ${client.name} ?`)) return;
    try {
      await api(`/clients/${client.id}`, { method: "DELETE" });
      load();
      showToast("Client supprimé");
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Suppression impossible";
      showToast(message, "error");
    }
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

      <div className="inline-form">
        <input
          placeholder="Rechercher (nom, téléphone)"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </div>

      <table>
        <thead>
          <tr>
            <th className="sortable" onClick={() => toggleSort("name")}>
              Nom <span className="sort-arrow">{sortIndicator("name")}</span>
            </th>
            <th className="sortable" onClick={() => toggleSort("phone")}>
              Téléphone <span className="sort-arrow">{sortIndicator("phone")}</span>
            </th>
            {showShopColumn && <th>Laverie</th>}
            <th>Email</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {result?.items.map((c) => (
            <tr key={c.id} className="clickable-row" onClick={() => openHistory(c)}>
              <td>{c.name}</td>
              <td>{c.phone}</td>
              {showShopColumn && <td>{shopName(c.shopId)}</td>}
              <td>{c.email || "—"}</td>
              <td className="actions-cell">
                <button type="button" onClick={(e) => openEdit(e, c)}>
                  Modifier
                </button>
                <button type="button" onClick={(e) => handleDelete(e, c)}>
                  Supprimer
                </button>
              </td>
            </tr>
          ))}
          {result && result.items.length === 0 && (
            <tr>
              <td colSpan={showShopColumn ? 5 : 4}>Aucun client trouvé.</td>
            </tr>
          )}
        </tbody>
      </table>

      {result && (
        <Pagination
          page={result.page}
          pageSize={result.pageSize}
          total={result.total}
          onPageChange={setPage}
        />
      )}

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

      {editingClient && (
        <div className="modal-backdrop" onClick={() => setEditingClient(null)}>
          <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={handleEditSubmit}>
            <h3>Modifier — {editingClient.name}</h3>
            <input
              placeholder="Nom"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              required
            />
            <input
              placeholder="Téléphone"
              value={draft.phone}
              onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
              required
            />
            <input
              placeholder="Email (optionnel)"
              type="email"
              value={draft.email}
              onChange={(e) => setDraft({ ...draft, email: e.target.value })}
            />
            <input
              placeholder="Adresse (optionnel)"
              value={draft.address}
              onChange={(e) => setDraft({ ...draft, address: e.target.value })}
            />
            {editError && <p className="error">{editError}</p>}
            <div className="modal-actions">
              <button type="button" onClick={() => setEditingClient(null)}>
                Annuler
              </button>
              <button type="submit" className="primary">
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
