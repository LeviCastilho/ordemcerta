import { Link } from "react-router";
import { buttonClass } from "../lib/button-class";

export default function PublicNotFoundPage() {
  return (
    <div className="mx-auto max-w-2xl sm:px-4 sm:pt-8">
      <title>Página não encontrada</title>
      <div className="h-3 bg-print" />
      <main className="perforated grid justify-items-start gap-4 bg-white px-4 py-14 sm:px-8">
        <h1 className="text-3xl">Esta página não existe</h1>
        <p className="text-lg text-soft">
          Se você recebeu um link da oficina, confira se ele veio inteiro na mensagem.
        </p>
        <Link to="/entrar" className={buttonClass("secondary")}>
          Entrar como equipe da oficina
        </Link>
      </main>
    </div>
  );
}
