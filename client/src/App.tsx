import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "./auth/AuthContext";
import Layout from "./components/Layout";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Clients from "./pages/Clients";
import Orders from "./pages/Orders";
import Articles from "./pages/Articles";
import Employees from "./pages/Employees";

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<Layout />}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/clients" element={<Clients />} />
            <Route path="/commandes" element={<Orders />} />
            <Route path="/articles" element={<Articles />} />
            <Route path="/employes" element={<Employees />} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
