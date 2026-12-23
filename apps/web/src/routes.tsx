import type { ComponentType } from "react";
import { Navigate, type RouteObject } from "react-router";
import { Loading } from "./components/ui";
import PublicOrderPage from "./pages/PublicOrderPage";

/** O cliente que abre o link não baixa o painel: cada tela dele vem à parte. */
const lazy = (load: () => Promise<{ default: ComponentType }>) => async () => ({
  Component: (await load()).default,
});
const guard = (name: "Protected" | "OfficeOnly" | "OwnerOnly") => async () => ({
  Component: (await import("./components/Guards"))[name],
});

const hydrateFallbackElement = <Loading blocks={1} className="m-6 h-40" />;

export const routes: RouteObject[] = [
  { path: "/os/:token", element: <PublicOrderPage /> },
  { path: "/", element: <Navigate to="/painel" replace /> },
  { path: "/entrar", hydrateFallbackElement, lazy: lazy(() => import("./pages/LoginPage")) },
  {
    path: "/painel",
    hydrateFallbackElement,
    lazy: guard("Protected"),
    children: [
      {
        lazy: guard("OfficeOnly"),
        children: [
          { path: "ordens/:id/imprimir", lazy: lazy(() => import("./pages/order/PrintPage")) },
        ],
      },
      {
        lazy: async () => ({ Component: (await import("./components/AppShell")).AppShell }),
        children: [
          { index: true, element: <Navigate to="ordens" replace /> },
          { path: "ordens", lazy: lazy(() => import("./pages/OrdersPage")) },
          { path: "ordens/:id", lazy: lazy(() => import("./pages/order/OrderPage")) },
          { path: "conta", lazy: lazy(() => import("./pages/AccountPage")) },
          {
            lazy: guard("OfficeOnly"),
            children: [
              { path: "ordens/nova", lazy: lazy(() => import("./pages/NewOrderPage")) },
              { path: "clientes", lazy: lazy(() => import("./pages/CustomersPage")) },
              { path: "clientes/:id", lazy: lazy(() => import("./pages/CustomerPage")) },
            ],
          },
          {
            lazy: guard("OwnerOnly"),
            children: [
              { path: "equipe", lazy: lazy(() => import("./pages/UsersPage")) },
              { path: "oficina", lazy: lazy(() => import("./pages/ShopPage")) },
            ],
          },
          { path: "*", lazy: lazy(() => import("./pages/NotFoundPage")) },
        ],
      },
    ],
  },
  {
    path: "*",
    hydrateFallbackElement,
    lazy: lazy(() => import("./pages/PublicNotFoundPage")),
  },
];
