import type { Role, User } from "@ordemcerta/api/contracts";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Dialog } from "../components/Dialog";
import {
  Button,
  Checkbox,
  ErrorState,
  FormError,
  Loading,
  PageHeader,
  SelectField,
  TextField,
} from "../components/ui";
import { api, fieldErrors } from "../lib/api";
import { ROLE } from "../lib/labels";
import { onSubmit } from "../lib/submit";
import { useSave } from "../lib/use-save";

/** O que muda com o cargo, para quem está criando o acesso. */
const ACCESS: Record<Role, string> = {
  MECHANIC: "Vê só as ordens dele, sem valores.",
  ATTENDANT: "Cuida do balcão, sem ver custo interno nem margem.",
  OWNER: "Vê e muda tudo.",
};

export default function UsersPage() {
  const [editing, setEditing] = useState<User | "new" | null>(null);
  const users = useQuery({ queryKey: ["users"], queryFn: () => api<User[]>("/users") });

  return (
    <>
      <PageHeader
        title="Equipe"
        action={
          <Button onClick={() => setEditing("new")}>
            <Plus className="size-5" aria-hidden="true" />
            Novo acesso
          </Button>
        }
      >
        Quem entra no sistema e o que cada um vê.
      </PageHeader>

      {users.error && <ErrorState error={users.error} onRetry={() => void users.refetch()} />}
      {users.isPending && <Loading blocks={4} className="h-16" />}
      {users.data && (
        <ul className="divide-y divide-rule border-y border-print">
          {users.data.map((user) => (
            <li
              key={user.id}
              className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-1 py-3 sm:px-3"
            >
              <div className="min-w-0 leading-snug">
                <h2 className="text-base">
                  {user.name}
                  {!user.active && (
                    <span className="ml-2 rounded-sm border border-dashed border-edge px-1.5 pt-0.5 text-sm text-soft">
                      Sem acesso
                    </span>
                  )}
                </h2>
                <p className="wrap-anywhere text-soft">
                  {ROLE[user.role]}, {user.email}
                </p>
              </div>
              {user.isDemo ? (
                <p className="text-sm text-soft">Conta de demonstração, não muda</p>
              ) : (
                <Button look="secondary" onClick={() => setEditing(user)}>
                  Editar<span className="sr-only"> {user.name}</span>
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <UserDialog
          user={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function UserDialog({ user, onClose }: { user?: User; onClose: () => void }) {
  const [role, setRole] = useState<Role>(user?.role ?? "MECHANIC");
  const save = useSave({
    send: (form: FormData) =>
      api(user ? `/users/${user.id}` : "/users", {
        method: user ? "PUT" : "POST",
        body: {
          name: form.get("name"),
          email: form.get("email"),
          role,
          active: form.has("active"),
          password: form.get("password") || undefined,
        },
      }),
    done: "Acesso salvo",
    onDone: onClose,
  });
  const errors = fieldErrors(save.error);

  return (
    <Dialog title={user ? "Editar acesso" : "Novo acesso"} onClose={onClose}>
      <form onSubmit={onSubmit(save.mutate)} className="grid gap-4" noValidate>
        <TextField
          label="Nome"
          name="name"
          autoComplete="off"
          defaultValue={user?.name}
          error={errors.name}
        />
        <TextField
          label="E-mail"
          name="email"
          type="email"
          autoComplete="off"
          defaultValue={user?.email}
          error={errors.email}
        />
        <SelectField
          label="Cargo"
          value={role}
          onChange={(event) => setRole(event.target.value as Role)}
          hint={ACCESS[role]}
          error={errors.role}
        >
          {(Object.keys(ACCESS) as Role[]).map((value) => (
            <option key={value} value={value}>
              {ROLE[value]}
            </option>
          ))}
        </SelectField>
        <TextField
          label={user ? "Senha nova (opcional)" : "Senha inicial"}
          name="password"
          type="password"
          autoComplete="new-password"
          hint="Pelo menos 10 caracteres. A pessoa pode trocar depois em Minha conta."
          error={errors.password}
        />
        <Checkbox name="active" defaultChecked={user?.active ?? true}>
          Pode entrar no sistema
        </Checkbox>
        <FormError error={save.error} />
        <Button type="submit" busy={save.isPending} className="justify-self-end">
          Salvar acesso
        </Button>
      </form>
    </Dialog>
  );
}
