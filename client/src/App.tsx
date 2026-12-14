import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "./auth/AuthContext";
import { ToastProvider } from "./components/ToastContext";
import Layout from "./components/Layout";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Clients from "./pages/Clients";
import Orders from "./pages/Orders";
import Articles from "./pages/Articles";
import Employees from "./pages/Employees";
import Shops from "./pages/Shops";
import Stock from "./pages/Stock";
import Expenses from "./pages/Expenses";
import Cash from "./pages/Cash";
import Export from "./pages/Export";
import Journal from "./pages/Journal";
import ChangePassword from "./pages/ChangePassword";

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/change-password" element={<ChangePassword />} />
            <Route element={<Layout />}>
              <Route path="/" element={<Dashboard />} />
              <Route path="/clients" element={<Clients />} />
              <Route path="/commandes" element={<Orders />} />
              <Route path="/articles" element={<Articles />} />
              <Route path="/stock" element={<Stock />} />
              <Route path="/depenses" element={<Expenses />} />
              <Route path="/caisse" element={<Cash />} />
              <Route path="/export" element={<Export />} />
              <Route path="/journal" element={<Journal />} />
              <Route path="/employes" element={<Employees />} />
              <Route path="/laveries" element={<Shops />} />
            </Route>
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
