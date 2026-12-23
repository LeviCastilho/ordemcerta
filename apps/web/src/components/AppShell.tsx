import type { Role } from "@ordemcerta/api/contracts";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut, Menu, X } from "lucide-react";
import { useState } from "react";
import { Link, NavLink, Outlet, ScrollRestoration, useNavigate } from "react-router";
import { api } from "../lib/api";
import { ROLE, VIA } from "../lib/labels";
import { useUser } from "../lib/session";
import { toast } from "../lib/toast";
import { Logo } from "./marks";
import { QuickSearch } from "./QuickSearch";
import { Toaster } from "./Toaster";

const EVERYONE: Role[] = ["OWNER", "ATTENDANT", "MECHANIC"];
const LINKS: { to: string; label: string; roles: Role[] }[] = [
  { to: "/painel/ordens", label: "Ordens", roles: EVERYONE },
  { to: "/painel/clientes", label: "Clientes", roles: ["OWNER", "ATTENDANT"] },
  { to: "/painel/equipe", label: "Equipe", roles: ["OWNER"] },
  { to: "/painel/oficina", label: "Oficina", roles: ["OWNER"] },
  { to: "/painel/conta", label: "Minha conta", roles: EVERYONE },
];

/** O talão: a capa azul em cima e, presa nela, a via de quem está logado. */
export function AppShell() {
  const user = useUser();
  const [menuOpen, setMenuOpen] = useState(false);
  const signOut = useSignOut();
  const MenuIcon = menuOpen ? X : Menu;

  return (
    <div data-via={user.role} className="mx-auto max-w-[82rem] lg:px-6 lg:pb-14">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-sm focus:bg-ink focus:px-4 focus:py-2 focus:text-white"
      >
        Pular para o conteúdo
      </a>
      <header className="bg-print text-white [--focus:var(--color-white)]">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-2 px-4 pt-3 pb-3 sm:px-6 lg:px-9 lg:pt-4">
          <Link to="/painel" className="flex min-h-11 items-center gap-2.5 text-xl font-extrabold">
            <Logo />
            OrdemCerta
          </Link>
          <button
            type="button"
            aria-expanded={menuOpen}
            aria-controls="menu"
            onClick={() => setMenuOpen(!menuOpen)}
            className="ml-auto flex min-h-11 items-center gap-2 rounded-sm px-2 font-bold lg:hidden"
          >
            <MenuIcon className="size-5" aria-hidden="true" />
            Menu
          </button>
          {user.role !== "MECHANIC" && (
            <div className="order-last basis-full lg:order-none lg:max-w-sm lg:grow lg:basis-0">
              <QuickSearch />
            </div>
          )}
          <div className="ml-auto hidden items-center gap-5 lg:flex">
            <p className="text-right leading-tight">
              <span className="block font-bold">{user.name}</span>
              <span className="text-sm">{ROLE[user.role]}</span>
            </p>
            <SignOutButton onClick={signOut} />
          </div>
        </div>
        <div id="menu" className={`${menuOpen ? "block" : "hidden"} pb-2 lg:block lg:pb-0`}>
          <nav aria-label="Principal" className="grid px-2 lg:flex lg:gap-1 lg:px-7">
            {LINKS.filter(({ roles }) => roles.includes(user.role)).map(({ to, label }) => (
              <NavLink
                key={to}
                to={to}
                onClick={() => setMenuOpen(false)}
                className="flex min-h-11 items-center rounded-sm px-4 pt-0.5 font-bold transition-colors hover:bg-white/15 aria-[current=page]:bg-via aria-[current=page]:text-print lg:rounded-b-none"
              >
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="mt-2 flex items-center justify-between gap-4 border-t border-white/30 px-6 pt-2 lg:hidden">
            <p>
              {user.name}, {ROLE[user.role].toLowerCase()}
            </p>
            <SignOutButton onClick={signOut} />
          </div>
        </div>
      </header>
      <main
        id="conteudo"
        className="perforated min-w-0 bg-via px-4 pt-7 pb-6 sm:px-6 lg:stacked lg:px-9 lg:pt-8"
      >
        {user.isDemo && (
          <p className="mb-5 text-sm">
            <strong>Demonstração.</strong> Oficina fictícia. Qualquer visitante pode mexer aqui.
          </p>
        )}
        <Outlet />
        <p className="mt-10 border-t border-rule pt-3 text-sm text-print">{VIA[user.role]}</p>
      </main>
      <Toaster />
      <ScrollRestoration />
    </div>
  );
}

function SignOutButton({ onClick }: { onClick: () => Promise<void> }) {
  return (
    <button
      type="button"
      onClick={() => void onClick()}
      className="flex min-h-11 items-center gap-2 rounded-sm px-2 font-bold hover:bg-white/15"
    >
      <LogOut className="size-5" aria-hidden="true" />
      Sair
    </button>
  );
}

function useSignOut() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } catch {
      toast("Não deu para sair. Confira sua internet e tente de novo.", { failed: true });
      return;
    }
    await navigate("/entrar");
    // Nada do que esta pessoa viu pode sobrar para a próxima.
    queryClient.clear();
  };
}
