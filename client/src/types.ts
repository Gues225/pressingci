export type Role = "ADMIN" | "GERANT" | "CAISSIER";
export type OrderStatus = "RECU" | "EN_TRAITEMENT" | "PRET" | "LIVRE" | "ANNULE";
export type PaymentMethod = "ESPECES" | "CARTE" | "MOBILE_MONEY";
export type ArticleCategory = "Lavage" | "Nettoyage à sec" | "Repassage";
export const ARTICLE_CATEGORIES: ArticleCategory[] = ["Lavage", "Nettoyage à sec", "Repassage"];

export type StockMovementType = "ENTREE" | "SORTIE";

export type ExpenseCategory =
  | "Fournitures"
  | "Salaires"
  | "Loyer"
  | "Électricité"
  | "Eau"
  | "Transport"
  | "Maintenance"
  | "Autre";

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  "Fournitures",
  "Salaires",
  "Loyer",
  "Électricité",
  "Eau",
  "Transport",
  "Maintenance",
  "Autre",
];

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface Employee {
  id: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
}

export interface Client {
  id: string;
  name: string;
  phone: string;
  email?: string | null;
  address?: string | null;
  createdAt: string;
}

export interface Article {
  id: string;
  name: string;
  category: ArticleCategory | null;
  price: number;
  active: boolean;
}

export interface OrderItem {
  id: string;
  articleId: string;
  article: Article;
  quantity: number;
  unitPrice: number;
}

export interface Payment {
  id: string;
  orderId: string;
  amount: number;
  method: PaymentMethod;
  createdAt: string;
}

export interface Order {
  id: string;
  reference: string;
  status: OrderStatus;
  client: Client;
  employee: Employee;
  items: OrderItem[];
  payments: Payment[];
  dueDate?: string | null;
  createdAt: string;
}

export interface StockItem {
  id: string;
  name: string;
  unit: string;
  quantity: number;
  minThreshold: number;
  active: boolean;
  createdAt: string;
}

export interface StockMovement {
  id: string;
  stockItemId: string;
  type: StockMovementType;
  quantity: number;
  note?: string | null;
  employee: Employee;
  createdAt: string;
}

export interface Expense {
  id: string;
  label: string;
  category: ExpenseCategory | null;
  amount: number;
  date: string;
  note?: string | null;
  employee: Employee;
  createdAt: string;
}

export const STATUS_LABELS: Record<OrderStatus, string> = {
  RECU: "Reçu",
  EN_TRAITEMENT: "En traitement",
  PRET: "Prêt",
  LIVRE: "Livré",
  ANNULE: "Annulé",
};

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Administrateur",
  GERANT: "Gérant",
  CAISSIER: "Caissier",
};
