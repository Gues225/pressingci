import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api } from "../api";
import type { Article } from "../types";
import { useAuth } from "../auth/AuthContext";

export default function Articles() {
  const { employee } = useAuth();
  const canManage = employee?.role === "ADMIN" || employee?.role === "GERANT";
  const [articles, setArticles] = useState<Article[]>([]);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [price, setPrice] = useState("");
  const [error, setError] = useState<string | null>(null);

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
        body: JSON.stringify({ name, category, price: Number(price) }),
      });
      setName("");
      setCategory("");
      setPrice("");
      load();
    } catch {
      setError("Impossible de créer l'article");
    }
  }

  return (
    <div>
      <h2>Articles &amp; tarifs</h2>
      {canManage && (
        <form className="inline-form" onSubmit={handleSubmit}>
          <input placeholder="Nom" value={name} onChange={(e) => setName(e.target.value)} required />
          <input
            placeholder="Catégorie"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            required
          />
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
      )}
      {error && <p className="error">{error}</p>}
      <table>
        <thead>
          <tr>
            <th>Nom</th>
            <th>Catégorie</th>
            <th>Prix</th>
          </tr>
        </thead>
        <tbody>
          {articles.map((a) => (
            <tr key={a.id}>
              <td>{a.name}</td>
              <td>{a.category}</td>
              <td>{a.price.toLocaleString()} F</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
