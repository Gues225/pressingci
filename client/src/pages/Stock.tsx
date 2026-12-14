import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api } from "../api";
import type { StockItem, StockMovement, StockMovementType } from "../types";
import { useAuth } from "../auth/AuthContext";
import { useToast } from "../components/ToastContext";
import { useSortableData } from "../useSortableData";

interface StockDraft {
  name: string;
  unit: string;
  minThreshold: string;
}

function isLowStock(item: StockItem) {
  return item.quantity <= item.minThreshold;
}

export default function Stock() {
  const { employee, activeShopId, shopName } = useAuth();
  const showShopColumn = !activeShopId;
  const { showToast } = useToast();
  const canManage = employee?.role === "ADMIN" || employee?.role === "GERANT";
  const [items, setItems] = useState<StockItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const { sorted, toggleSort, sortIndicator } = useSortableData(items);

  const [name, setName] = useState("");
  const [unit, setUnit] = useState("");
  const [minThreshold, setMinThreshold] = useState("0");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<StockDraft>({ name: "", unit: "", minThreshold: "0" });

  const [movementItem, setMovementItem] = useState<StockItem | null>(null);
  const [movementType, setMovementType] = useState<StockMovementType>("ENTREE");
  const [movementQuantity, setMovementQuantity] = useState("");
  const [movementNote, setMovementNote] = useState("");
  const [movementError, setMovementError] = useState<string | null>(null);

  const [historyItem, setHistoryItem] = useState<StockItem | null>(null);
  const [history, setHistory] = useState<StockMovement[]>([]);

  function load() {
    api<StockItem[]>("/stock").then(setItems);
  }

  useEffect(load, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api("/stock", {
        method: "POST",
        body: JSON.stringify({ name, unit, minThreshold: Number(minThreshold) }),
      });
      setName("");
      setUnit("");
      setMinThreshold("0");
      load();
      showToast("Article de stock ajouté");
    } catch {
      setError("Impossible de créer cet article de stock");
    }
  }

  function startEdit(item: StockItem) {
    setEditingId(item.id);
    setDraft({ name: item.name, unit: item.unit, minThreshold: String(item.minThreshold) });
  }

  async function saveEdit(id: string) {
    try {
      await api(`/stock/${id}`, {
        method: "PUT",
        body: JSON.stringify({
          name: draft.name,
          unit: draft.unit,
          minThreshold: Number(draft.minThreshold),
        }),
      });
      setEditingId(null);
      load();
      showToast("Article de stock modifié");
    } catch {
      showToast("Impossible d'enregistrer les modifications", "error");
    }
  }

  function openMovement(item: StockItem) {
    setMovementItem(item);
    setMovementType("ENTREE");
    setMovementQuantity("");
    setMovementNote("");
    setMovementError(null);
  }

  async function submitMovement(e: FormEvent) {
    e.preventDefault();
    if (!movementItem) return;
    setMovementError(null);
    try {
      await api(`/stock/${movementItem.id}/movements`, {
        method: "POST",
        body: JSON.stringify({
          type: movementType,
          quantity: Number(movementQuantity),
          note: movementNote || undefined,
        }),
      });
      setMovementItem(null);
      load();
      showToast("Mouvement de stock enregistré");
    } catch {
      setMovementError("Mouvement impossible (stock insuffisant ou quantité invalide)");
    }
  }

  async function openHistory(item: StockItem) {
    setHistoryItem(item);
    const data = await api<StockMovement[]>(`/stock/${item.id}/movements`);
    setHistory(data);
  }

  return (
    <div>
      <h2>Stock</h2>
      {canManage && (
        <form className="inline-form" onSubmit={handleSubmit}>
          <input placeholder="Nom" value={name} onChange={(e) => setName(e.target.value)} required />
          <input
            placeholder="Unité (litre, kg, unité...)"
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            required
          />
          <input
            placeholder="Seuil d'alerte"
            type="number"
            min="0"
            step="0.01"
            value={minThreshold}
            onChange={(e) => setMinThreshold(e.target.value)}
          />
          <button type="submit">Ajouter</button>
        </form>
      )}
      {error && <p className="error">{error}</p>}
      <table>
        <thead>
          <tr>
            <th className="sortable" onClick={() => toggleSort("name")}>
              Nom <span className="sort-arrow">{sortIndicator("name")}</span>
            </th>
            <th className="sortable" onClick={() => toggleSort("quantity")}>
              Quantité <span className="sort-arrow">{sortIndicator("quantity")}</span>
            </th>
            <th>Unité</th>
            <th className="sortable" onClick={() => toggleSort("minThreshold")}>
              Seuil d'alerte <span className="sort-arrow">{sortIndicator("minThreshold")}</span>
            </th>
            {showShopColumn && <th>Laverie</th>}
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((item) =>
            editingId === item.id ? (
              <tr key={item.id}>
                <td>
                  <input
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  />
                </td>
                <td>{item.quantity}</td>
                <td>
                  <input
                    value={draft.unit}
                    onChange={(e) => setDraft({ ...draft, unit: e.target.value })}
                  />
                </td>
                <td>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={draft.minThreshold}
                    onChange={(e) => setDraft({ ...draft, minThreshold: e.target.value })}
                  />
                </td>
                {showShopColumn && <td>{shopName(item.shopId)}</td>}
                <td className="actions-cell">
                  <button type="button" className="primary" onClick={() => saveEdit(item.id)}>
                    Enregistrer
                  </button>
                  <button type="button" onClick={() => setEditingId(null)}>
                    Annuler
                  </button>
                </td>
              </tr>
            ) : (
              <tr key={item.id} className={isLowStock(item) ? "overdue-row" : undefined}>
                <td>{item.name}</td>
                <td>
                  {item.quantity} {item.unit}
                  {isLowStock(item) && <span className="badge-overdue">Stock bas</span>}
                </td>
                <td>{item.unit}</td>
                <td>{item.minThreshold}</td>
                {showShopColumn && <td>{shopName(item.shopId)}</td>}
                <td className="actions-cell">
                  {canManage && (
                    <>
                      <button type="button" onClick={() => openMovement(item)}>
                        Mouvement
                      </button>
                      <button type="button" onClick={() => startEdit(item)}>
                        Modifier
                      </button>
                    </>
                  )}
                  <button type="button" onClick={() => openHistory(item)}>
                    Historique
                  </button>
                </td>
              </tr>
            )
          )}
        </tbody>
      </table>

      {movementItem && (
        <div className="modal-backdrop" onClick={() => setMovementItem(null)}>
          <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={submitMovement}>
            <h3>Mouvement — {movementItem.name}</h3>
            <p>
              Quantité actuelle : {movementItem.quantity} {movementItem.unit}
            </p>
            <select
              value={movementType}
              onChange={(e) => setMovementType(e.target.value as StockMovementType)}
            >
              <option value="ENTREE">Entrée (réapprovisionnement)</option>
              <option value="SORTIE">Sortie (consommation)</option>
            </select>
            <input
              type="number"
              min="0"
              step="0.01"
              placeholder="Quantité"
              value={movementQuantity}
              onChange={(e) => setMovementQuantity(e.target.value)}
              required
            />
            <input
              placeholder="Note (optionnel)"
              value={movementNote}
              onChange={(e) => setMovementNote(e.target.value)}
            />
            {movementError && <p className="error">{movementError}</p>}
            <div className="modal-actions">
              <button type="button" onClick={() => setMovementItem(null)}>
                Annuler
              </button>
              <button type="submit" className="primary">
                Enregistrer
              </button>
            </div>
          </form>
        </div>
      )}

      {historyItem && (
        <div className="modal-backdrop" onClick={() => setHistoryItem(null)}>
          <div className="modal history-modal" onClick={(e) => e.stopPropagation()}>
            <h3>Historique — {historyItem.name}</h3>
            {history.length === 0 ? (
              <p>Aucun mouvement enregistré.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Type</th>
                    <th>Quantité</th>
                    <th>Employé</th>
                    <th>Note</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((m) => (
                    <tr key={m.id}>
                      <td>{new Date(m.createdAt).toLocaleString("fr-FR")}</td>
                      <td>{m.type === "ENTREE" ? "Entrée" : "Sortie"}</td>
                      <td>{m.quantity}</td>
                      <td>{m.employee.name}</td>
                      <td>{m.note || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="modal-actions">
              <button type="button" onClick={() => setHistoryItem(null)}>
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
