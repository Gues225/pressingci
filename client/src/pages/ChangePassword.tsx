import { useState } from "react";
import type { FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { ApiError } from "../api";

const MIN_LENGTH = 12;

// Reached two ways: after a login whose account still carries the
// server-side mustChangePassword flag, or from the "changer mon mot de passe"
// link. Until the server clears that flag, every other API route answers 403.
export default function ChangePassword() {
  const { employee, changePassword, logout, initializing } = useAuth();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (initializing) return null;
  if (!employee) return <Navigate to="/login" replace />;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (newPassword.length < MIN_LENGTH) {
      setError(`Le nouveau mot de passe doit contenir au moins ${MIN_LENGTH} caractères.`);
      return;
    }
    if (newPassword !== confirm) {
      setError("Les deux saisies du nouveau mot de passe ne correspondent pas.");
      return;
    }
    setSubmitting(true);
    try {
      await changePassword(currentPassword, newPassword);
      navigate("/", { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Impossible de changer le mot de passe");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="login-page">
      <form className="login-card" onSubmit={handleSubmit}>
        <h1>Nouveau mot de passe</h1>
        {employee.mustChangePassword && (
          <p>
            Ce compte utilise encore un mot de passe provisoire. Choisissez-en un personnel avant
            de continuer.
          </p>
        )}
        <label>
          Mot de passe actuel
          <input
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            type="password"
            autoComplete="current-password"
            required
          />
        </label>
        <label>
          Nouveau mot de passe
          <input
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            type="password"
            autoComplete="new-password"
            minLength={MIN_LENGTH}
            required
          />
        </label>
        <label>
          Confirmer le nouveau mot de passe
          <input
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            type="password"
            autoComplete="new-password"
            minLength={MIN_LENGTH}
            required
          />
        </label>
        <p className="hint">12 caractères minimum.</p>
        {error && <p className="error">{error}</p>}
        <button type="submit" disabled={submitting}>
          {submitting ? "Enregistrement..." : "Enregistrer"}
        </button>
        <button type="button" className="link-button" onClick={logout}>
          Se déconnecter
        </button>
      </form>
    </div>
  );
}
