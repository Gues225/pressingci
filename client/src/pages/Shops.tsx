import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api } from "../api";
import { useAuth } from "../auth/AuthContext";
import type { Shop } from "../types";
import { useToast } from "../components/ToastContext";
import { useSortableData } from "../useSortableData";

interface ShopDraft {
  name: string;
  address: string;
  phone: string;
}

const EMPTY_DRAFT: ShopDraft = { name: "", address: "", phone: "" };

export default function Shops() {
  const { showToast } = useToast();
  const { activeShopId, selectShop, refreshShops } = useAuth();
  const [shops, setShops] = useState<Shop[]>([]);
  const [draft, setDraft] = useState<ShopDraft>(EMPTY_DRAFT);
  const [error, setError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<ShopDraft>(EMPTY_DRAFT);

  const { sorted, toggleSort, sortIndicator } = useSortableData(shops, "name");

  async function load() {
    const list = await api<Shop[]>("/shops");
    setShops(list);
    // Keeps the sidebar switcher in sync (renames, new laverie, closure).
    await refreshShops().catch(() => undefined);
  }

  useEffect(() => {
    load().catch(() => setError("Impossible de charger les laveries"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const created = await api<Shop>("/shops", {
        method: "POST",
        body: JSON.stringify({
          name: draft.name,
          address: draft.address || undefined,
          phone: draft.phone || undefined,
        }),
      });
      setDraft(EMPTY_DRAFT);
      await load();
      showToast("Laverie créée");
      // Jump straight into the new laverie: that's almost always the next
      // thing the owner wants to do (add its articles, staff, clients).
      if (created?.id) selectShop(created.id);
    } catch {
      setError("Impossible de créer la laverie");
    }
  }

  function startEdit(shop: Shop) {
    setEditingId(shop.id);
    setEditDraft({
      name: shop.name,
      address: shop.address ?? "",
      phone: shop.phone ?? "",
    });
  }

  async function saveEdit(id: string) {
    try {
      await api(`/shops/${id}`, {
        method: "PUT",
        body: JSON.stringify({
          name: editDraft.name,
          address: editDraft.address,
          phone: editDraft.phone,
        }),
      });
      setEditingId(null);
      await load();
      showToast("Laverie modifiée");
    } catch {
      showToast("Impossible d'enregistrer les modifications", "error");
    }
  }

  async function toggleActive(shop: Shop) {
    setError(null);
    try {
      await api(`/shops/${shop.id}`, {
        method: "PUT",
        body: JSON.stringify({ active: !shop.active }),
      });
      await load();
      showToast(shop.active ? "Laverie fermée" : "Laverie réactivée");
    } catch {
      // The server refuses to close the last open laverie.
      setError(
        shop.active
          ? "Impossible de fermer la dernière laverie ouverte"
          : "Action impossible"
      );
    }
  }

  return (
    <div>
      <h2>Laveries</h2>
      <p className="hint">
        Chaque laverie a ses propres clients, articles, commandes, stock et dépenses.
        La laverie sélectionnée dans le menu latéral détermine les données affichées
        et celles qui reçoivent les nouvelles saisies.
      </p>

      <form className="inline-form" onSubmit={handleSubmit}>
        <input
          placeholder="Nom de la laverie"
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          required
        />
        <input
          placeholder="Adresse"
          value={draft.address}
          onChange={(e) => setDraft({ ...draft, address: e.target.value })}
        />
        <input
          placeholder="Téléphone"
          value={draft.phone}
          onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
        />
        <button type="submit">Ajouter</button>
      </form>
      {error && <p className="error">{error}</p>}

      <table>
        <thead>
          <tr>
            <th className="sortable" onClick={() => toggleSort("name")}>
              Nom <span className="sort-arrow">{sortIndicator("name")}</span>
            </th>
            <th>Adresse</th>
            <th>Téléphone</th>
            <th>Employés</th>
            <th>Clients</th>
            <th>Commandes</th>
            <th>Statut</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((shop) =>
            editingId === shop.id ? (
              <tr key={shop.id}>
                <td>
                  <input
                    value={editDraft.name}
                    onChange={(e) => setEditDraft({ ...editDraft, name: e.target.value })}
                  />
                </td>
                <td>
                  <input
                    value={editDraft.address}
                    onChange={(e) => setEditDraft({ ...editDraft, address: e.target.value })}
                  />
                </td>
                <td>
                  <input
                    value={editDraft.phone}
                    onChange={(e) => setEditDraft({ ...editDraft, phone: e.target.value })}
                  />
                </td>
                <td>{shop._count?.employees ?? "—"}</td>
                <td>{shop._count?.clients ?? "—"}</td>
                <td>{shop._count?.orders ?? "—"}</td>
                <td>{shop.active ? "Ouverte" : "Fermée"}</td>
                <td className="actions-cell">
                  <button type="button" className="primary" onClick={() => saveEdit(shop.id)}>
                    Enregistrer
                  </button>
                  <button type="button" onClick={() => setEditingId(null)}>
                    Annuler
                  </button>
                </td>
              </tr>
            ) : (
              <tr key={shop.id} className={shop.active ? undefined : "overdue-row"}>
                <td>
                  {shop.name}
                  {shop.id === activeShopId && <span className="badge">sélectionnée</span>}
                </td>
                <td>{shop.address || "—"}</td>
                <td>{shop.phone || "—"}</td>
                <td>{shop._count?.employees ?? 0}</td>
                <td>{shop._count?.clients ?? 0}</td>
                <td>{shop._count?.orders ?? 0}</td>
                <td>{shop.active ? "Ouverte" : "Fermée"}</td>
                <td className="actions-cell">
                  <button type="button" onClick={() => selectShop(shop.id)}>
                    Ouvrir
                  </button>
                  <button type="button" onClick={() => startEdit(shop)}>
                    Modifier
                  </button>
                  <button type="button" onClick={() => toggleActive(shop)}>
                    {shop.active ? "Fermer" : "Réactiver"}
                  </button>
                </td>
              </tr>
            )
          )}
        </tbody>
      </table>
    </div>
  );
}
