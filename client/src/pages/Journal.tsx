import { useEffect, useState } from "react";
import { api } from "../api";
import { useAuth } from "../auth/AuthContext";
import type { ActivityLog, PaginatedResult } from "../types";
import { ACTIVITY_ACTION_LABELS, ACTIVITY_ENTITY_LABELS, ACTIVITY_ENTITY_TYPES } from "../types";
import Pagination from "../components/Pagination";

export default function Journal() {
  const { activeShopId } = useAuth();
  const showShopColumn = !activeShopId;
  const [result, setResult] = useState<PaginatedResult<ActivityLog> | null>(null);
  const [entityType, setEntityType] = useState("");
  const [page, setPage] = useState(1);

  function load() {
    const params = new URLSearchParams({ page: String(page), pageSize: "30" });
    if (entityType) params.set("entityType", entityType);
    api<PaginatedResult<ActivityLog>>(`/activity?${params}`).then(setResult);
  }

  useEffect(load, [entityType, page]);

  return (
    <div>
      <h2>Journal d'activité</h2>

      <div className="inline-form">
        <select
          value={entityType}
          onChange={(e) => {
            setEntityType(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Toutes les catégories</option>
          {ACTIVITY_ENTITY_TYPES.map((t) => (
            <option key={t} value={t}>
              {ACTIVITY_ENTITY_LABELS[t]}
            </option>
          ))}
        </select>
      </div>

      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Employé</th>
            {showShopColumn && <th>Laverie</th>}
            <th>Action</th>
            <th>Détails</th>
          </tr>
        </thead>
        <tbody>
          {result?.items.map((entry) => (
            <tr key={entry.id}>
              <td>{new Date(entry.createdAt).toLocaleString("fr-FR")}</td>
              <td>{entry.employee?.name ?? "—"}</td>
              {showShopColumn && <td>{entry.shop?.name ?? "—"}</td>}
              <td>{ACTIVITY_ACTION_LABELS[entry.action] ?? entry.action}</td>
              <td>{entry.details ?? "—"}</td>
            </tr>
          ))}
          {result && result.items.length === 0 && (
            <tr>
              <td colSpan={showShopColumn ? 5 : 4}>Aucune activité trouvée.</td>
            </tr>
          )}
        </tbody>
      </table>

      {result && (
        <Pagination
          page={result.page}
          pageSize={result.pageSize}
          total={result.total}
          onPageChange={setPage}
        />
      )}
    </div>
  );
}
