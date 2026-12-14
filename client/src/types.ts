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

/**
 * A laverie (shop). The owner runs several of them; every business row
 * belongs to exactly one, and the active one is sent as X-Shop-Id by api().
 */
export interface Shop {
  id: string;
  name: string;
  address?: string | null;
  phone?: string | null;
  active: boolean;
  createdAt: string;
  _count?: { employees: number; orders: number; clients: number };
}

export interface Employee {
  id: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
  /** Laverie the employee works in. NULL for the owner (ADMIN). */
  shopId?: string | null;
  shopName?: string | null;
  shop?: { id: string; name: string } | null;
  /** True while the account still has a bootstrap/admin-set password. */
  mustChangePassword?: boolean;
}

export interface Client {
  id: string;
  shopId: string;
  name: string;
  phone: string;
  email?: string | null;
  address?: string | null;
  createdAt: string;
}

export interface Article {
  id: string;
  shopId: string;
  name: string;
  category: ArticleCategory | null;
  price: number;
  active: boolean;
}

/**
 * One line of an article's treatment recipe: how much of a stock item
 * (detergent, hanger...) treating one unit of the article consumes.
 */
export interface ArticleProductLine {
  id: string;
  shopId: string;
  articleId: string;
  stockItemId: string;
  quantity: number;
  stockItem: {
    id: string;
    name: string;
    unit: string;
    quantity: number;
    active: boolean;
  };
}

export interface ArticleRecipe {
  article: { id: string; name: string };
  lines: ArticleProductLine[];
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
  /** Drawer session the payment was taken in, if one was open. */
  cashSessionId?: string | null;
  createdAt: string;
}

export interface CashTotals {
  byMethod: Record<PaymentMethod, number>;
  total: number;
  count: number;
}

export interface CashPaymentLine extends Payment {
  order?: { id: string; reference: string; client: { name: string } };
}

export interface CashSession {
  id: string;
  shopId: string;
  employeeId: string;
  employee: { id: string; name: string };
  openedAt: string;
  closedAt: string | null;
  openingFloat: number;
  countedCash: number | null;
  note: string | null;
  payments?: CashPaymentLine[];
}

/** Response of GET /cash/current: the open drawer (if any) plus today. */
export interface CashCurrent {
  session: CashSession | null;
  sessionTotals: CashTotals | null;
  expectedCash: number | null;
  today: CashTotals & { payments: CashPaymentLine[] };
}

export interface CashSessionEntry extends CashSession {
  totals: CashTotals;
  expectedCash: number;
  difference: number | null;
}

export interface Order {
  id: string;
  shopId: string;
  shop?: { id: string; name: string };
  reference: string;
  status: OrderStatus;
  client: Client;
  employee: Employee;
  items: OrderItem[];
  payments: Payment[];
  dueDate?: string | null;
  /** Set once the treatment products have been deducted from stock. */
  stockConsumedAt?: string | null;
  createdAt: string;
}

export interface StockItem {
  id: string;
  shopId: string;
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
  shopId: string;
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

export interface ActivityLog {
  id: string;
  shopId?: string | null;
  shop?: { id: string; name: string } | null;
  employee: { id: string; name: string } | null;
  action: string;
  entityType: string;
  entityId: string | null;
  details: string | null;
  createdAt: string;
}

export const ACTIVITY_ENTITY_TYPES = [
  "Auth",
  "Client",
  "Article",
  "Order",
  "Payment",
  "Employee",
  "Expense",
  "Shop",
  "CashSession",
] as const;

export const ACTIVITY_ENTITY_LABELS: Record<string, string> = {
  Auth: "Connexion",
  Client: "Client",
  Article: "Article",
  Order: "Commande",
  Payment: "Paiement",
  Employee: "Employé",
  Expense: "Dépense",
  Shop: "Laverie",
  CashSession: "Caisse",
};

export const ACTIVITY_ACTION_LABELS: Record<string, string> = {
  LOGIN_SUCCESS: "Connexion réussie",
  LOGIN_FAILED: "Échec de connexion",
  LOGIN_BLOCKED: "Connexion refusée (compte verrouillé)",
  ACCOUNT_LOCKED: "Compte verrouillé",
  LOGOUT: "Déconnexion",
  CLIENT_CREATED: "Client créé",
  CLIENT_UPDATED: "Client modifié",
  CLIENT_DELETED: "Client supprimé",
  ARTICLE_CREATED: "Article créé",
  ARTICLE_UPDATED: "Article modifié",
  ARTICLE_REACTIVATED: "Article réactivé",
  ARTICLE_DEACTIVATED: "Article désactivé",
  ARTICLE_RECIPE_UPDATED: "Recette produits modifiée",
  ORDER_CREATED: "Commande créée",
  ORDER_UPDATED: "Commande modifiée",
  ORDER_STATUS_CHANGED: "Statut de commande changé",
  ORDER_PRODUCTS_CONSUMED: "Produits déduits du stock",
  PAYMENT_RECORDED: "Paiement enregistré",
  CASH_OPENED: "Caisse ouverte",
  CASH_CLOSED: "Caisse clôturée",
  EMPLOYEE_CREATED: "Employé créé",
  EMPLOYEE_PASSWORD_RESET: "Mot de passe réinitialisé",
  EMPLOYEE_ACTIVATED: "Employé activé",
  EMPLOYEE_DEACTIVATED: "Employé désactivé",
  EXPENSE_CREATED: "Dépense créée",
  EXPENSE_UPDATED: "Dépense modifiée",
  EXPENSE_DELETED: "Dépense supprimée",
  EMPLOYEE_SHOP_CHANGED: "Employé changé de laverie",
  SHOP_CREATED: "Laverie créée",
  SHOP_UPDATED: "Laverie modifiée",
  SHOP_REACTIVATED: "Laverie réactivée",
};
