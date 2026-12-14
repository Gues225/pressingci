import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { api, ApiError } from "../api";
import { useAuth } from "../auth/AuthContext";
import type { Article, ArticleCategory, ArticleRecipe, StockItem } from "../types";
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
  const { activeShopId, shopName, employee } = useAuth();
  const showShopColumn = !activeShopId;
  const canEditRecipe = employee?.role === "ADMIN" || employee?.role === "GERANT";
  const [articles, setArticles] = useState<Article[]>([]);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<ArticleCategory | "">("");
  const [price, setPrice] = useState("");
  const [error, setError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ArticleDraft>({ name: "", category: "", price: "" });

  // Recipe editor: which consumables treating one unit of the article uses.
  const [recipeArticle, setRecipeArticle] = useState<Article | null>(null);
  const [recipeLines, setRecipeLines] = useState<{ stockItemId: string; quantity: string }[]>([]);
  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [recipeError, setRecipeError] = useState<string | null>(null);
  const [recipeLoading, setRecipeLoading] = useState(false);
  const recipeDialogRef = useRef<HTMLDialogElement>(null);

  // Native modal: the browser handles focus containment, Esc and focus return.
  // `closedby=any` adds click-outside dismissal where supported (progressive
  // enhancement; Esc already works everywhere).
  useEffect(() => {
    const dialog = recipeDialogRef.current;
    if (!recipeArticle || !dialog || dialog.open) return;
    dialog.setAttribute("closedby", "any");
    dialog.showModal();
  }, [recipeArticle]);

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

  async function openRecipe(article: Article) {
    setRecipeArticle(article);
    setRecipeError(null);
    setRecipeLoading(true);
    setRecipeLines([]);
    try {
      const [recipe, items] = await Promise.all([
        api<ArticleRecipe>(`/articles/${article.id}/products`),
        api<StockItem[]>("/stock"),
      ]);
      setStockItems(items);
      setRecipeLines(
        recipe.lines.map((line) => ({
          stockItemId: line.stockItemId,
          quantity: String(line.quantity),
        }))
      );
    } catch (err) {
      setRecipeError(err instanceof ApiError ? err.message : "Impossible de charger la recette");
    } finally {
      setRecipeLoading(false);
    }
  }

  function updateRecipeLine(index: number, patch: Partial<{ stockItemId: string; quantity: string }>) {
    setRecipeLines((prev) => prev.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  }

  function addRecipeLine() {
    setRecipeLines((prev) => [...prev, { stockItemId: "", quantity: "1" }]);
  }

  function removeRecipeLine(index: number) {
    setRecipeLines((prev) => prev.filter((_, i) => i !== index));
  }

  async function saveRecipe() {
    if (!recipeArticle) return;
    setRecipeError(null);
    const lines = recipeLines
      .filter((line) => line.stockItemId && Number(line.quantity) > 0)
      .map((line) => ({ stockItemId: line.stockItemId, quantity: Number(line.quantity) }));
    try {
      await api(`/articles/${recipeArticle.id}/products`, {
        method: "PUT",
        body: JSON.stringify({ lines }),
      });
      recipeDialogRef.current?.close();
      showToast("Recette enregistrée");
    } catch (err) {
      setRecipeError(err instanceof ApiError ? err.message : "Impossible d'enregistrer la recette");
    }
  }

  // Only the consumables of the article's own laverie can go into its recipe:
  // the server refuses a foreign stock item, so don't even offer it.
  const recipeStockItems = recipeArticle
    ? stockItems.filter((item) => item.shopId === recipeArticle.shopId)
    : [];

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
                  <button type="button" onClick={() => openRecipe(a)}>
                    Recette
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

      {recipeArticle && (
        <dialog
          ref={recipeDialogRef}
          className="modal history-modal"
          aria-labelledby="recipe-title"
          onClose={() => setRecipeArticle(null)}
        >
            <h3 id="recipe-title">Recette — {recipeArticle.name}</h3>
            <p className="hint">
              Produits consommés pour traiter une unité de cet article. Ils sont déduits du stock
              de la laverie via « Déduire stock » sur la commande.
            </p>

            {recipeLoading ? (
              <p>Chargement...</p>
            ) : (
              <>
                {recipeLines.map((line, index) => (
                  <div className="order-item-row" key={index}>
                    <select
                      value={line.stockItemId}
                      onChange={(e) => updateRecipeLine(index, { stockItemId: e.target.value })}
                      disabled={!canEditRecipe}
                    >
                      <option value="">Produit</option>
                      {recipeStockItems.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} ({item.quantity} {item.unit} en stock)
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="0"
                      step="0.001"
                      value={line.quantity}
                      onChange={(e) => updateRecipeLine(index, { quantity: e.target.value })}
                      disabled={!canEditRecipe}
                      aria-label="Quantité consommée"
                    />
                    {canEditRecipe && (
                      <button type="button" onClick={() => removeRecipeLine(index)} aria-label="Retirer">
                        ✕
                      </button>
                    )}
                  </div>
                ))}
                {recipeLines.length === 0 && (
                  <p>Aucun produit dans la recette : la commande ne déduira rien du stock.</p>
                )}
                {canEditRecipe && (
                  <button type="button" onClick={addRecipeLine}>
                    + Ajouter un produit
                  </button>
                )}
              </>
            )}

            {recipeError && <p className="error">{recipeError}</p>}
            <div className="modal-actions">
              <button type="button" onClick={() => recipeDialogRef.current?.close()}>
                Fermer
              </button>
              {canEditRecipe && (
                <button type="button" className="primary" onClick={saveRecipe}>
                  Enregistrer
                </button>
              )}
            </div>
        </dialog>
      )}
    </div>
  );
}
