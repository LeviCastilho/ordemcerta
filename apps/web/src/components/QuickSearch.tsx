import { Search } from "lucide-react";
import { useState, type MouseEvent } from "react";
import { MIN_SEARCH, VehicleHits } from "./VehicleHits";

/** Busca do balcão, presente em todas as telas: o cliente chega e a placa já resolve. */
export function QuickSearch() {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const showHits = open && query.trim().length >= MIN_SEARCH;

  function closeOnLink(event: MouseEvent) {
    if (!(event.target as Element).closest("a")) return;
    setQuery("");
    setOpen(false);
  }

  return (
    <search
      className="relative block"
      onFocus={() => setOpen(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpen(false);
      }}
    >
      <label className="relative block">
        <span className="sr-only">Busca rápida por placa, nome ou telefone</span>
        <Search
          className="pointer-events-none absolute inset-y-0 left-3 my-auto size-5 text-print"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          placeholder="Placa, nome ou telefone"
          autoComplete="off"
          className="field-input border-white pl-10"
        />
      </label>
      {showHits && (
        // Com tabIndex, clicar em qualquer ponto da lista não conta como sair da busca.
        <div
          tabIndex={-1}
          onClick={closeOnLink}
          className="absolute inset-x-0 top-full z-30 mt-1.5 max-h-[70dvh] overflow-y-auto rounded-sm bg-white px-4 py-1 text-ink shadow-[0_12px_32px_rgb(28_33_66/0.35)] outline-none [--focus:var(--color-ink)] lg:min-w-136"
        >
          <VehicleHits query={query} />
        </div>
      )}
    </search>
  );
}
