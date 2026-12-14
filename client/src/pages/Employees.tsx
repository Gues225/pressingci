import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api } from "../api";
import { useAuth } from "../auth/AuthContext";
import type { Employee, Role } from "../types";
import { ROLE_LABELS } from "../types";
import { useToast } from "../components/ToastContext";
import { useSortableData } from "../useSortableData";

export default function Employees() {
  const { showToast } = useToast();
  // The laverie list is already loaded app-wide for the owner; reuse it
  // instead of hitting /shops a second time.
  const { shops } = useAuth();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("CAISSIER");
  const [shopId, setShopId] = useState("");
  const [error, setError] = useState<string | null>(null);

  const [resetTarget, setResetTarget] = useState<Employee | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetError, setResetError] = useState<string | null>(null);
  const { sorted, toggleSort, sortIndicator } = useSortableData(employees, "name");

  function load() {
    api<Employee[]>("/employees").then(setEmployees);
  }

  useEffect(load, []);

  // An owner (ADMIN) is cross-shop by design, so it never needs a laverie.
  const needsShop = role !== "ADMIN";

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (needsShop && !shopId) {
      setError("Sélectionnez la laverie de cet employé");
      return;
    }
    try {
      await api("/employees", {
        method: "POST",
        body: JSON.stringify({
          name,
          email,
          password,
          role,
          shopId: needsShop ? shopId : null,
        }),
      });
      setName("");
      setEmail("");
      setPassword("");
      setRole("CAISSIER");
      setShopId("");
      load();
      showToast("Employé créé");
    } catch {
      setError(
        "Impossible de créer l'employé (email déjà utilisé, mot de passe trop court ou laverie manquante)"
      );
    }
  }

  async function toggleActive(employee: Employee) {
    try {
      await api(`/employees/${employee.id}/active`, {
        method: "PUT",
        body: JSON.stringify({ active: !employee.active }),
      });
      load();
      showToast(employee.active ? "Employé désactivé" : "Employé activé");
    } catch {
      showToast("Action impossible", "error");
    }
  }

  async function changeShop(employee: Employee, nextShopId: string) {
    try {
      await api(`/employees/${employee.id}/shop`, {
        method: "PUT",
        body: JSON.stringify({ shopId: nextShopId || null }),
      });
      load();
      showToast("Laverie de l'employé mise à jour");
    } catch {
      showToast("Impossible de changer la laverie de cet employé", "error");
    }
  }

  function openReset(employee: Employee) {
    setResetTarget(employee);
    setNewPassword("");
    setResetError(null);
  }

  async function handleResetSubmit(e: FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    setResetError(null);
    try {
      await api(`/employees/${resetTarget.id}/password`, {
        method: "PUT",
        body: JSON.stringify({ password: newPassword }),
      });
      setResetTarget(null);
      showToast("Mot de passe réinitialisé");
    } catch {
      setResetError("Mot de passe invalide (12 caractères minimum)");
    }
  }

  return (
    <div>
      <h2>Employés</h2>
      <form className="inline-form" onSubmit={handleSubmit}>
        <input placeholder="Nom" value={name} onChange={(e) => setName(e.target.value)} required />
        <input
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          type="email"
          required
        />
        <input
          placeholder="Mot de passe (12 caractères min.)"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          type="password"
          minLength={12}
          required
        />
        <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
          <option value="CAISSIER">Caissier</option>
          <option value="GERANT">Gérant</option>
          <option value="ADMIN">Administrateur (propriétaire)</option>
        </select>
        <select
          value={needsShop ? shopId : ""}
          onChange={(e) => setShopId(e.target.value)}
          disabled={!needsShop}
          required={needsShop}
          aria-label="Laverie de l'employé"
        >
          <option value="">
            {needsShop ? "Choisir une laverie" : "Toutes les laveries (propriétaire)"}
          </option>
          {needsShop &&
            shops
              .filter((shop) => shop.active)
              .map((shop) => (
                <option key={shop.id} value={shop.id}>
                  {shop.name}
                </option>
              ))}
        </select>
        <button type="submit">Ajouter</button>
      </form>
      {error && <p className="error">{error}</p>}
      <table>
        <thead>
          <tr>
            <th className="sortable" onClick={() => toggleSort("name")}>
              Nom <span className="sort-arrow">{sortIndicator("name")}</span>
            </th>
            <th className="sortable" onClick={() => toggleSort("email")}>
              Email <span className="sort-arrow">{sortIndicator("email")}</span>
            </th>
            <th className="sortable" onClick={() => toggleSort("role")}>
              Rôle <span className="sort-arrow">{sortIndicator("role")}</span>
            </th>
            <th>Laverie</th>
            <th>Statut</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((emp) => (
            <tr key={emp.id}>
              <td>{emp.name}</td>
              <td>{emp.email}</td>
              <td>{ROLE_LABELS[emp.role]}</td>
              <td>
                {emp.role === "ADMIN" ? (
                  "Toutes les laveries"
                ) : (
                  <select
                    value={emp.shopId ?? ""}
                    onChange={(e) => changeShop(emp, e.target.value)}
                    aria-label={`Laverie de ${emp.name}`}
                  >
                    <option value="" disabled>
                      Choisir une laverie
                    </option>
                    {shops
                      .filter((shop) => shop.active || shop.id === emp.shopId)
                      .map((shop) => (
                        <option key={shop.id} value={shop.id}>
                          {shop.name}
                        </option>
                      ))}
                  </select>
                )}
              </td>
              <td>{emp.active ? "Actif" : "Inactif"}</td>
              <td className="actions-cell">
                <button type="button" onClick={() => toggleActive(emp)}>
                  {emp.active ? "Désactiver" : "Activer"}
                </button>
                <button type="button" onClick={() => openReset(emp)}>
                  Nouveau mot de passe
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {resetTarget && (
        <div className="modal-backdrop" onClick={() => setResetTarget(null)}>
          <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={handleResetSubmit}>
            <h3>Nouveau mot de passe — {resetTarget.name}</h3>
            <input
              type="password"
              placeholder="Nouveau mot de passe"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              minLength={12}
              required
            />
            {resetError && <p className="error">{resetError}</p>}
            <div className="modal-actions">
              <button type="button" onClick={() => setResetTarget(null)}>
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
