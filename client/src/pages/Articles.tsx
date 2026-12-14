import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api } from "../api";
import { useAuth } from "../auth/AuthContext";
import type { Article, ArticleCategory } from "../types";
import { ARTICLE_CATEGORIES } from "../types";
import { useToast } from "../components/ToastContext";
import { useSortableData } from "../useSortableData";

interface ArticleDraft {
  name: string;
  category: ArticleCategory | "";
  price: string;
}

export default function Articles() {
  const { showToast } = useToast();
  // Same article name can exist in two laveries at a different price; the
  // owner needs to see which laverie each row belongs to.
  const { activeShopId, shopName } = useAuth();
  const showShopColumn = !activeShopId;
  const [articles, setArticles] = useState<Article[]>([]);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<ArticleCategory | "">("");
  const [price, setPrice] = useState("");
  const [error, setError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ArticleDraft>({ name: "", category: "", price: "" });

  const { sorted, toggleSort, sortIndicator } = useSortableData(articles);

  function load() {
    api<Article[]>("/articles").then(setArticles);
  }

  useEffect(load, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api("/articles", {
        method: "POST",
        body: JSON.stringify({ name, category: category || undefined, price: Number(price) }),
      });
      setName("");
      setCategory("");
      setPrice("");
      load();
      showToast("Article ajouté");
    } catch {
      setError("Impossible de créer l'article");
    }
  }

  function startEdit(article: Article) {
    setEditingId(article.id);
    setDraft({ name: article.name, category: article.category ?? "", price: String(article.price) });
  }

  async function saveEdit(id: string) {
    try {
      await api(`/articles/${id}`, {
        method: "PUT",
        body: JSON.stringify({
          name: draft.name,
          category: draft.category || null,
          price: Number(draft.price),
        }),
      });
      setEditingId(null);
      load();
      showToast("Article modifié");
    } catch {
      showToast("Impossible d'enregistrer les modifications", "error");
    }
  }

  async function toggleActive(article: Article) {
    try {
      if (article.active) {
        await api(`/articles/${article.id}`, { method: "DELETE" });
        showToast("Article désactivé");
      } else {
        await api(`/articles/${article.id}`, { method: "PUT", body: JSON.stringify({ active: true }) });
        showToast("Article réactivé");
      }
      load();
    } catch {
      showToast("Action impossible", "error");
    }
  }

  return (
    <div>
      <h2>Articles &amp; tarifs</h2>
      <form className="inline-form" onSubmit={handleSubmit}>
        <input placeholder="Nom" value={name} onChange={(e) => setName(e.target.value)} required />
        <select value={category} onChange={(e) => setCategory(e.target.value as ArticleCategory | "")}>
          <option value="">Aucune catégorie</option>
          {ARTICLE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <input
          placeholder="Prix"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          type="number"
          min="0"
          step="0.01"
          required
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
            <th className="sortable" onClick={() => toggleSort("category")}>
              Catégorie <span className="sort-arrow">{sortIndicator("category")}</span>
            </th>
            <th className="sortable" onClick={() => toggleSort("price")}>
              Prix <span className="sort-arrow">{sortIndicator("price")}</span>
            </th>
            {showShopColumn && <th>Laverie</th>}
            <th>Statut</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((a) =>
            editingId === a.id ? (
              <tr key={a.id}>
                <td>
                  <input
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  />
                </td>
                <td>
                  <select
                    value={draft.category}
                    onChange={(e) =>
                      setDraft({ ...draft, category: e.target.value as ArticleCategory | "" })
                    }
                  >
                    <option value="">Aucune catégorie</option>
                    {ARTICLE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={draft.price}
                    onChange={(e) => setDraft({ ...draft, price: e.target.value })}
                  />
                </td>
                {showShopColumn && <td>{shopName(a.shopId)}</td>}
                <td>{a.active ? "Actif" : "Inactif"}</td>
                <td className="actions-cell">
                  <button type="button" className="primary" onClick={() => saveEdit(a.id)}>
                    Enregistrer
                  </button>
                  <button type="button" onClick={() => setEditingId(null)}>
                    Annuler
                  </button>
                </td>
              </tr>
            ) : (
              <tr key={a.id} className={a.active ? undefined : "overdue-row"}>
                <td>{a.name}</td>
                <td>{a.category || "—"}</td>
                <td>{a.price.toLocaleString()} F</td>
                {showShopColumn && <td>{shopName(a.shopId)}</td>}
                <td>{a.active ? "Actif" : "Inactif"}</td>
                <td className="actions-cell">
                  <button type="button" onClick={() => startEdit(a)}>
                    Modifier
                  </button>
                  <button type="button" onClick={() => toggleActive(a)}>
                    {a.active ? "Désactiver" : "Réactiver"}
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
