import { NavLink, Outlet, Navigate } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { ROLE_LABELS } from "../types";

export default function Layout() {
  const { employee, logout, initializing } = useAuth();

  if (initializing) return null;
  if (!employee) return <Navigate to="/login" replace />;

  return (
    <div className="layout">
      <aside className="sidebar">
        <h1>Pressing</h1>
        <nav>
          <NavLink to="/">Tableau de bord</NavLink>
          <NavLink to="/clients">Clients</NavLink>
          <NavLink to="/commandes">Commandes</NavLink>
          <NavLink to="/articles">Articles</NavLink>
          <NavLink to="/stock">Stock</NavLink>
          <NavLink to="/depenses">Dépenses</NavLink>
          {employee.role === "ADMIN" && <NavLink to="/employes">Employés</NavLink>}
        </nav>
        <div className="user-box">
          <div>{employee.name}</div>
          <div className="role">{ROLE_LABELS[employee.role]}</div>
          <button onClick={logout}>Déconnexion</button>
        </div>
      </aside>
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
