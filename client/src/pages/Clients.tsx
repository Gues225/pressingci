import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api } from "../api";
import type { Client } from "../types";

export default function Clients() {
  const [clients, setClients] = useState<Client[]>([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);

  function load() {
    api<Client[]>("/clients").then(setClients);
  }

  useEffect(load, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api("/clients", {
        method: "POST",
        body: JSON.stringify({ name, phone, email: email || undefined }),
      });
      setName("");
      setPhone("");
      setEmail("");
      load();
    } catch {
      setError("Impossible de créer le client (vérifiez les champs)");
    }
  }

  return (
    <div>
      <h2>Clients</h2>
      <form className="inline-form" onSubmit={handleSubmit}>
        <input placeholder="Nom" value={name} onChange={(e) => setName(e.target.value)} required />
        <input
          placeholder="Téléphone"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          required
        />
        <input
          placeholder="Email (optionnel)"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          type="email"
        />
        <button type="submit">Ajouter</button>
      </form>
      {error && <p className="error">{error}</p>}
      <table>
        <thead>
          <tr>
            <th>Nom</th>
            <th>Téléphone</th>
            <th>Email</th>
          </tr>
        </thead>
        <tbody>
          {clients.map((c) => (
            <tr key={c.id}>
              <td>{c.name}</td>
              <td>{c.phone}</td>
              <td>{c.email || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
