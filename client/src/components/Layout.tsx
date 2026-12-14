import { useEffect, useState } from "react";
import { NavLink, Outlet, Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { ROLE_LABELS } from "../types";

export default function Layout() {
  const { employee, logout, initializing, shops, activeShopId, selectShop } = useAuth();
  const [navOpen, setNavOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setNavOpen(false);
  }, [location.pathname]);

  if (initializing) return null;
  if (!employee) return <Navigate to="/login" replace />;
  // Server-enforced gate: no other page can load until the provisional
  // password is replaced, so send the user straight to the form.
  if (employee.mustChangePassword) return <Navigate to="/change-password" replace />;

  return (
    <div className="layout">
      <aside className={navOpen ? "sidebar nav-open" : "sidebar"}>
        <h1>Pressing</h1>
        <button
          type="button"
          className="mobile-nav-toggle"
          onClick={() => setNavOpen((open) => !open)}
          aria-label="Ouvrir le menu"
        >
          ☰
        </button>

        {/* The owner runs several laveries: every page below shows and writes
            the data of whichever one is selected here. A gérant/caissier is
            pinned to their own laverie by the server, so they get a label
            instead of a switcher. */}
        {employee.role === "ADMIN" ? (
          <div className="shop-switcher">
            <label htmlFor="shop-switcher-select">Laverie</label>
            <select
              id="shop-switcher-select"
              value={activeShopId ?? ""}
              onChange={(e) => selectShop(e.target.value || null)}
            >
              <option value="">Toutes les laveries</option>
              {shops.map((shop) => (
                <option key={shop.id} value={shop.id} disabled={!shop.active}>
                  {shop.name}
                  {shop.active ? "" : " (fermée)"}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <p className="shop-badge">
            {employee.shopName ?? "Aucune laverie assignée"}
          </p>
        )}

        <nav>
          <NavLink to="/">Tableau de bord</NavLink>
          <NavLink to="/clients">Clients</NavLink>
          <NavLink to="/commandes">Commandes</NavLink>
          <NavLink to="/articles">Articles</NavLink>
          <NavLink to="/stock">Stock</NavLink>
          <NavLink to="/depenses">Dépenses</NavLink>
          <NavLink to="/caisse">Caisse</NavLink>
          {(employee.role === "ADMIN" || employee.role === "GERANT") && (
            <NavLink to="/export">Export</NavLink>
          )}
          {employee.role === "ADMIN" && <NavLink to="/laveries">Laveries</NavLink>}
          {employee.role === "ADMIN" && <NavLink to="/employes">Employés</NavLink>}
          {employee.role === "ADMIN" && <NavLink to="/journal">Journal</NavLink>}
        </nav>
        <div className="user-box">
          <div>{employee.name}</div>
          <div className="role">{ROLE_LABELS[employee.role]}</div>
          <NavLink to="/change-password">Changer mon mot de passe</NavLink>
          <button onClick={logout}>Déconnexion</button>
        </div>
      </aside>
      <main className="content">
        {/* Remount the page on laverie change: each page loads its own data in
            a mount effect, so a key swap is what makes the switch take effect
            without every page having to watch activeShopId itself. */}
        <Outlet key={activeShopId ?? "all"} />
      </main>
    </div>
  );
}
