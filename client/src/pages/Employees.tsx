import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api } from "../api";
import type { Employee, Role } from "../types";
import { ROLE_LABELS } from "../types";
import { useToast } from "../components/ToastContext";
import { useSortableData } from "../useSortableData";

export default function Employees() {
  const { showToast } = useToast();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("CAISSIER");
  const [error, setError] = useState<string | null>(null);

  const [resetTarget, setResetTarget] = useState<Employee | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetError, setResetError] = useState<string | null>(null);
  const { sorted, toggleSort, sortIndicator } = useSortableData(employees, "name");

  function load() {
    api<Employee[]>("/employees").then(setEmployees);
  }

  useEffect(load, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api("/employees", {
        method: "POST",
        body: JSON.stringify({ name, email, password, role }),
      });
      setName("");
      setEmail("");
      setPassword("");
      setRole("CAISSIER");
      load();
      showToast("Employé créé");
    } catch {
      setError("Impossible de créer l'employé (email déjà utilisé ou mot de passe trop court)");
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
      setResetError("Mot de passe invalide (6 caractères minimum)");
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
          placeholder="Mot de passe"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          type="password"
          required
        />
        <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
          <option value="CAISSIER">Caissier</option>
          <option value="GERANT">Gérant</option>
          <option value="ADMIN">Administrateur</option>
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
              minLength={6}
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
