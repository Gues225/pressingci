import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api } from "../api";
import type { Expense, ExpenseCategory } from "../types";
import { EXPENSE_CATEGORIES } from "../types";
import { useAuth } from "../auth/AuthContext";
import { useToast } from "../components/ToastContext";
import { useSortableData } from "../useSortableData";

interface ExpenseDraft {
  label: string;
  category: ExpenseCategory | "";
  amount: string;
  date: string;
  note: string;
}

function todayInputValue() {
  // Use local calendar date, not UTC — toISOString() would show yesterday's
  // date for part of the day in timezones ahead of UTC.
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default function Expenses() {
  const { employee } = useAuth();
  const { showToast } = useToast();
  const canManage = employee?.role === "ADMIN" || employee?.role === "GERANT";
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [error, setError] = useState<string | null>(null);
  const { sorted, toggleSort, sortIndicator } = useSortableData(expenses, "date");

  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | "">("");
  const [from, setFrom] = useState(todayInputValue());
  const [to, setTo] = useState(todayInputValue());

  const [label, setLabel] = useState("");
  const [category, setCategory] = useState<ExpenseCategory | "">("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayInputValue());
  const [note, setNote] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ExpenseDraft>({
    label: "",
    category: "",
    amount: "",
    date: "",
    note: "",
  });

  function load() {
    const params = new URLSearchParams();
    if (categoryFilter) params.set("category", categoryFilter);
    if (from) params.set("from", new Date(`${from}T00:00:00.000Z`).toISOString());
    if (to) params.set("to", new Date(`${to}T23:59:59.999Z`).toISOString());
    const qs = params.toString();
    api<Expense[]>(`/expenses${qs ? `?${qs}` : ""}`).then(setExpenses);
  }

  useEffect(load, [categoryFilter, from, to]);

  const total = expenses.reduce((sum, e) => sum + e.amount, 0);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api("/expenses", {
        method: "POST",
        body: JSON.stringify({
          label,
          category: category || undefined,
          amount: Number(amount),
          date: date ? new Date(date).toISOString() : undefined,
          note: note || undefined,
        }),
      });
      setLabel("");
      setCategory("");
      setAmount("");
      setDate(todayInputValue());
      setNote("");
      load();
      showToast("Dépense enregistrée");
    } catch {
      setError("Impossible d'enregistrer cette dépense");
    }
  }

  function startEdit(expense: Expense) {
    setEditingId(expense.id);
    setDraft({
      label: expense.label,
      category: expense.category ?? "",
      amount: String(expense.amount),
      date: expense.date.slice(0, 10),
      note: expense.note ?? "",
    });
  }

  async function saveEdit(id: string) {
    try {
      await api(`/expenses/${id}`, {
        method: "PUT",
        body: JSON.stringify({
          label: draft.label,
          category: draft.category || null,
          amount: Number(draft.amount),
          date: draft.date ? new Date(draft.date).toISOString() : undefined,
          note: draft.note || undefined,
        }),
      });
      setEditingId(null);
      load();
      showToast("Dépense modifiée");
    } catch {
      showToast("Impossible d'enregistrer les modifications", "error");
    }
  }

  async function handleDelete(expense: Expense) {
    if (!window.confirm(`Supprimer la dépense "${expense.label}" ?`)) return;
    try {
      await api(`/expenses/${expense.id}`, { method: "DELETE" });
      load();
      showToast("Dépense supprimée");
    } catch {
      showToast("Suppression impossible", "error");
    }
  }

  return (
    <div>
      <h2>Dépenses</h2>

      {canManage && (
        <form className="inline-form" onSubmit={handleSubmit}>
          <input
            placeholder="Libellé"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            required
          />
          <select value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory | "")}>
            <option value="">Aucune catégorie</option>
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            placeholder="Montant"
            type="number"
            min="0"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
          />
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <input placeholder="Note (optionnel)" value={note} onChange={(e) => setNote(e.target.value)} />
          <button type="submit">Ajouter</button>
        </form>
      )}
      {error && <p className="error">{error}</p>}

      <div className="inline-form">
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as ExpenseCategory | "")}
        >
          <option value="">Toutes les catégories</option>
          {EXPENSE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <label>
          Du
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          Au
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>

      <p>
        <strong>Total sur la période : {total.toLocaleString()} F</strong>
      </p>

      <table>
        <thead>
          <tr>
            <th className="sortable" onClick={() => toggleSort("date")}>
              Date <span className="sort-arrow">{sortIndicator("date")}</span>
            </th>
            <th className="sortable" onClick={() => toggleSort("label")}>
              Libellé <span className="sort-arrow">{sortIndicator("label")}</span>
            </th>
            <th className="sortable" onClick={() => toggleSort("category")}>
              Catégorie <span className="sort-arrow">{sortIndicator("category")}</span>
            </th>
            <th className="sortable" onClick={() => toggleSort("amount")}>
              Montant <span className="sort-arrow">{sortIndicator("amount")}</span>
            </th>
            <th>Employé</th>
            {canManage && <th>Actions</th>}
          </tr>
        </thead>
        <tbody>
          {sorted.map((expense) =>
            editingId === expense.id ? (
              <tr key={expense.id}>
                <td>
                  <input
                    type="date"
                    value={draft.date}
                    onChange={(e) => setDraft({ ...draft, date: e.target.value })}
                  />
                </td>
                <td>
                  <input
                    value={draft.label}
                    onChange={(e) => setDraft({ ...draft, label: e.target.value })}
                  />
                </td>
                <td>
                  <select
                    value={draft.category}
                    onChange={(e) =>
                      setDraft({ ...draft, category: e.target.value as ExpenseCategory | "" })
                    }
                  >
                    <option value="">Aucune catégorie</option>
                    {EXPENSE_CATEGORIES.map((c) => (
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
                    value={draft.amount}
                    onChange={(e) => setDraft({ ...draft, amount: e.target.value })}
                  />
                </td>
                <td>{expense.employee.name}</td>
                <td className="actions-cell">
                  <button type="button" className="primary" onClick={() => saveEdit(expense.id)}>
                    Enregistrer
                  </button>
                  <button type="button" onClick={() => setEditingId(null)}>
                    Annuler
                  </button>
                </td>
              </tr>
            ) : (
              <tr key={expense.id}>
                <td>{new Date(expense.date).toLocaleDateString("fr-FR")}</td>
                <td>{expense.label}</td>
                <td>{expense.category || "—"}</td>
                <td>{expense.amount.toLocaleString()} F</td>
                <td>{expense.employee.name}</td>
                {canManage && (
                  <td className="actions-cell">
                    <button type="button" onClick={() => startEdit(expense)}>
                      Modifier
                    </button>
                    <button type="button" onClick={() => handleDelete(expense)}>
                      Supprimer
                    </button>
                  </td>
                )}
              </tr>
            )
          )}
          {expenses.length === 0 && (
            <tr>
              <td colSpan={canManage ? 6 : 5}>Aucune dépense sur cette période.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
