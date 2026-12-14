import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api, ApiError, downloadFile } from "../api";
import { useAuth } from "../auth/AuthContext";
import type { Article, Client, Order, OrderStatus, PaginatedResult, PaymentMethod } from "../types";
import { STATUS_LABELS } from "../types";
import { useToast } from "../components/ToastContext";
import Pagination from "../components/Pagination";

interface DraftItem {
  articleId: string;
  quantity: number;
}

type SortField = "reference" | "status" | "dueDate";

export function isOverdue(order: Order) {
  if (!order.dueDate) return false;
  if (order.status === "LIVRE" || order.status === "ANNULE") return false;
  return new Date(order.dueDate) < new Date();
}

export default function Orders() {
  const { showToast } = useToast();
  // When the owner hasn't picked a laverie, the list mixes every shop's
  // orders: without a column saying which one, two "CMD-2026-0001" rows
  // would look like a duplicate.
  const { activeShopId, employee } = useAuth();
  const showShopColumn = !activeShopId;
  const canManage = employee?.role === "ADMIN" || employee?.role === "GERANT";
  const [result, setResult] = useState<PaginatedResult<Order> | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [articles, setArticles] = useState<Article[]>([]);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<OrderStatus | "">("");
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState<SortField>("reference");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const [clientId, setClientId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [items, setItems] = useState<DraftItem[]>([{ articleId: "", quantity: 1 }]);
  const [error, setError] = useState<string | null>(null);

  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("ESPECES");

  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [editItems, setEditItems] = useState<DraftItem[]>([]);
  const [editDueDate, setEditDueDate] = useState("");
  const [editError, setEditError] = useState<string | null>(null);

  const activeArticles = articles.filter((a) => a.active);

  function load() {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: "15",
      sortBy,
      sortDir,
    });
    if (search) params.set("search", search);
    if (statusFilter) params.set("status", statusFilter);
    api<PaginatedResult<Order>>(`/orders?${params}`).then(setResult);
  }

  useEffect(load, [search, statusFilter, page, sortBy, sortDir]);

  useEffect(() => {
    api<Client[]>("/clients").then(setClients);
    api<Article[]>("/articles").then(setArticles);
  }, []);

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

  function updateItem(index: number, patch: Partial<DraftItem>) {
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  }

  function addItemRow() {
    setItems((prev) => [...prev, { articleId: "", quantity: 1 }]);
  }

  function removeItemRow(index: number) {
    setItems((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const validItems = items.filter((it) => it.articleId && it.quantity > 0);
    if (!clientId || validItems.length === 0) {
      setError("Sélectionnez un client et au moins un article");
      return;
    }
    try {
      await api("/orders", {
        method: "POST",
        body: JSON.stringify({
          clientId,
          items: validItems,
          dueDate: dueDate ? new Date(dueDate).toISOString() : undefined,
        }),
      });
      setClientId("");
      setDueDate("");
      setItems([{ articleId: "", quantity: 1 }]);
      load();
      showToast("Commande créée");
    } catch {
      setError("Impossible de créer la commande");
    }
  }

  function openEdit(order: Order) {
    setEditingOrder(order);
    setEditError(null);
    setEditItems(order.items.map((it) => ({ articleId: it.articleId, quantity: it.quantity })));
    setEditDueDate(order.dueDate ? order.dueDate.slice(0, 10) : "");
  }

  function updateEditItem(index: number, patch: Partial<DraftItem>) {
    setEditItems((prev) => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  }

  function addEditItemRow() {
    setEditItems((prev) => [...prev, { articleId: "", quantity: 1 }]);
  }

  function removeEditItemRow(index: number) {
    setEditItems((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleEditSubmit(e: FormEvent) {
    e.preventDefault();
    if (!editingOrder) return;
    setEditError(null);
    const validItems = editItems.filter((it) => it.articleId && it.quantity > 0);
    if (validItems.length === 0) {
      setEditError("Ajoutez au moins un article");
      return;
    }
    try {
      await api(`/orders/${editingOrder.id}`, {
        method: "PUT",
        body: JSON.stringify({
          items: validItems,
          dueDate: editDueDate ? new Date(editDueDate).toISOString() : null,
        }),
      });
      setEditingOrder(null);
      load();
      showToast("Commande modifiée");
    } catch {
      setEditError("Impossible d'enregistrer les modifications");
    }
  }

  async function updateStatus(order: Order, status: OrderStatus) {
    try {
      await api(`/orders/${order.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      load();
      showToast(`Statut mis à jour : ${STATUS_LABELS[status]}`);
    } catch {
      showToast("Impossible de changer le statut", "error");
    }
  }

  async function addPayment(e: FormEvent) {
    e.preventDefault();
    if (!selectedOrder) return;
    try {
      await api("/payments", {
        method: "POST",
        body: JSON.stringify({
          orderId: selectedOrder.id,
          amount: Number(paymentAmount),
          method: paymentMethod,
        }),
      });
      setPaymentAmount("");
      load();
      setSelectedOrder(null);
      showToast("Paiement enregistré");
    } catch {
      showToast("Impossible d'enregistrer le paiement", "error");
    }
  }

  async function consumeStock(order: Order) {
    try {
      await api(`/orders/${order.id}/consume`, { method: "POST" });
      load();
      showToast("Produits déduits du stock");
    } catch (err) {
      showToast(
        err instanceof ApiError ? err.message : "Impossible de déduire les produits du stock",
        "error"
      );
    }
  }

  function orderTotal(order: Order) {
    return order.items.reduce((sum, it) => sum + it.unitPrice * it.quantity, 0);
  }

  function orderPaid(order: Order) {
    return order.payments.reduce((sum, p) => sum + p.amount, 0);
  }

  return (
    <div>
      <h2>Commandes</h2>

      <form className="order-form" onSubmit={handleCreate}>
        <h3>Nouvelle commande</h3>
        <select value={clientId} onChange={(e) => setClientId(e.target.value)} required>
          <option value="">Sélectionner un client</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.phone})
            </option>
          ))}
        </select>

        {items.map((item, index) => (
          <div className="order-item-row" key={index}>
            <select
              value={item.articleId}
              onChange={(e) => updateItem(index, { articleId: e.target.value })}
              required
            >
              <option value="">Article</option>
              {activeArticles.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} — {a.price.toLocaleString()} F
                </option>
              ))}
            </select>
            <input
              type="number"
              min="1"
              value={item.quantity}
              onChange={(e) => updateItem(index, { quantity: Number(e.target.value) })}
            />
            {items.length > 1 && (
              <button type="button" onClick={() => removeItemRow(index)}>
                ✕
              </button>
            )}
          </div>
        ))}
        <button type="button" onClick={addItemRow}>
          + Ajouter un article
        </button>

        <label>
          Date d'échéance (optionnel)
          <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </label>

        {error && <p className="error">{error}</p>}
        <button type="submit" className="primary">
          Créer la commande
        </button>
      </form>

      <div className="inline-form">
        <input
          placeholder="Rechercher (référence, client, téléphone)"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as OrderStatus | "");
            setPage(1);
          }}
        >
          <option value="">Tous les statuts</option>
          {(Object.keys(STATUS_LABELS) as OrderStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      </div>

      <table>
        <thead>
          <tr>
            <th className="sortable" onClick={() => toggleSort("reference")}>
              Référence <span className="sort-arrow">{sortIndicator("reference")}</span>
            </th>
            {showShopColumn && <th>Laverie</th>}
            <th>Client</th>
            <th className="sortable" onClick={() => toggleSort("status")}>
              Statut <span className="sort-arrow">{sortIndicator("status")}</span>
            </th>
            <th className="sortable" onClick={() => toggleSort("dueDate")}>
              Échéance <span className="sort-arrow">{sortIndicator("dueDate")}</span>
            </th>
            <th>Total</th>
            <th>Payé</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {result?.items.map((order) => (
            <tr key={order.id} className={isOverdue(order) ? "overdue-row" : undefined}>
              <td>
                {order.reference}
                {order.stockConsumedAt && (
                  <span className="badge" title="Les produits de traitement ont été déduits du stock">
                    Stock déduit
                  </span>
                )}
              </td>
              {showShopColumn && <td>{order.shop?.name ?? "—"}</td>}
              <td>{order.client.name}</td>
              <td>
                <select
                  value={order.status}
                  onChange={(e) => updateStatus(order, e.target.value as OrderStatus)}
                >
                  {(Object.keys(STATUS_LABELS) as OrderStatus[]).map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABELS[s]}
                    </option>
                  ))}
                </select>
              </td>
              <td>
                {order.dueDate ? new Date(order.dueDate).toLocaleDateString("fr-FR") : "—"}
                {isOverdue(order) && <span className="badge-overdue">En retard</span>}
              </td>
              <td>{orderTotal(order).toLocaleString()} F</td>
              <td>{orderPaid(order).toLocaleString()} F</td>
              <td className="actions-cell">
                {order.status !== "LIVRE" && order.status !== "ANNULE" && (
                  <button type="button" onClick={() => openEdit(order)}>
                    Modifier
                  </button>
                )}
                <button type="button" onClick={() => setSelectedOrder(order)}>
                  Encaisser
                </button>
                {canManage && order.status !== "ANNULE" && !order.stockConsumedAt && (
                  <button type="button" onClick={() => consumeStock(order)}>
                    Déduire stock
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    downloadFile(`/orders/${order.id}/ticket`, `${order.reference}-ticket.pdf`)
                  }
                >
                  Ticket
                </button>
                <button
                  type="button"
                  onClick={() => downloadFile(`/orders/${order.id}/invoice`, `${order.reference}.pdf`)}
                >
                  Facture
                </button>
              </td>
            </tr>
          ))}
          {result && result.items.length === 0 && (
            <tr>
              <td colSpan={showShopColumn ? 8 : 7}>Aucune commande trouvée.</td>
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

      {selectedOrder && (
        <div className="modal-backdrop" onClick={() => setSelectedOrder(null)}>
          <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={addPayment}>
            <h3>Paiement — {selectedOrder.reference}</h3>
            <p>
              Total: {orderTotal(selectedOrder).toLocaleString()} F — Déjà payé:{" "}
              {orderPaid(selectedOrder).toLocaleString()} F
            </p>
            <input
              type="number"
              min="0"
              step="0.01"
              placeholder="Montant"
              value={paymentAmount}
              onChange={(e) => setPaymentAmount(e.target.value)}
              required
            />
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
            >
              <option value="ESPECES">Espèces</option>
              <option value="CARTE">Carte</option>
              <option value="MOBILE_MONEY">Mobile Money</option>
            </select>
            <div className="modal-actions">
              <button type="button" onClick={() => setSelectedOrder(null)}>
                Annuler
              </button>
              <button type="submit" className="primary">
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}

      {editingOrder && (
        <div className="modal-backdrop" onClick={() => setEditingOrder(null)}>
          <form
            className="modal history-modal"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleEditSubmit}
          >
            <h3>Modifier — {editingOrder.reference}</h3>

            {editItems.map((item, index) => (
              <div className="order-item-row" key={index}>
                <select
                  value={item.articleId}
                  onChange={(e) => updateEditItem(index, { articleId: e.target.value })}
                  required
                >
                  <option value="">Article</option>
                  {activeArticles.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} — {a.price.toLocaleString()} F
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min="1"
                  value={item.quantity}
                  onChange={(e) => updateEditItem(index, { quantity: Number(e.target.value) })}
                />
                {editItems.length > 1 && (
                  <button type="button" onClick={() => removeEditItemRow(index)}>
                    ✕
                  </button>
                )}
              </div>
            ))}
            <button type="button" onClick={addEditItemRow}>
              + Ajouter un article
            </button>

            <label>
              Date d'échéance (optionnel)
              <input
                type="date"
                value={editDueDate}
                onChange={(e) => setEditDueDate(e.target.value)}
              />
            </label>

            {editError && <p className="error">{editError}</p>}
            <div className="modal-actions">
              <button type="button" onClick={() => setEditingOrder(null)}>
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
