import { Link } from "react-router";
import { PageHeader } from "../components/ui";
import { buttonClass } from "../lib/button-class";

export default function NotFoundPage() {
  return (
    <>
      <PageHeader title="Página não encontrada">
        O endereço pode ter mudado ou o seu cargo não tem acesso a ela.
      </PageHeader>
      <Link to="/painel" className={buttonClass("secondary")}>
        Voltar para as ordens
      </Link>
    </>
  );
}
