import type { CustomerDecision, OrderStatus } from "@ordemcerta/api/contracts";
import { formatMoment, formatPlate, STATUS_NAME } from "@ordemcerta/api/format";
import { Check, X } from "lucide-react";

/** Marca do OrdemCerta: um talão com as vias coloridas e a primeira conferida. */
export function Logo({ className = "size-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <path fill="#f2a9b5" d="M10 8h19v22H10z" />
      <path fill="#f6dc6b" d="M6.5 5h19v22h-19z" />
      <path
        fill="var(--color-white)"
        stroke="var(--color-print)"
        strokeWidth="1.5"
        d="M3 2h19v22H3z"
      />
      <path fill="var(--color-print)" d="M3 2h19v5H3z" />
      <path fill="none" stroke="var(--color-number)" strokeWidth="3.2" d="m7.5 14.5 4 4 7-8" />
    </svg>
  );
}

export function Plate({ plate, className = "" }: { plate: string; className?: string }) {
  const text = formatPlate(plate);
  return (
    <span
      className={`plate ${className}`}
      data-pattern={text.includes("-") ? "antiga" : "mercosul"}
    >
      {text}
    </span>
  );
}

export function OrderNumber({ id, className = "" }: { id: number; className?: string }) {
  return (
    <span className={`font-mono font-bold whitespace-nowrap text-number ${className}`}>
      Nº {id}
    </span>
  );
}

/** Preenchido quando a ordem está andando ou espera alguém. Só contorno quando está parada. */
const TAG: Record<OrderStatus, string> = {
  DRAFT: "border-dashed border-edge text-soft",
  AWAITING_APPROVAL: "border-warn bg-amber text-ink",
  APPROVED: "border-ok text-ok",
  IN_PROGRESS: "border-print bg-print text-white",
  WAITING_PART: "border-dashed border-warn text-warn",
  READY: "border-ok bg-ok text-white",
  DELIVERED: "border-ink text-ink",
  CANCELED: "border-edge text-soft line-through",
};

export function StatusTag({ status }: { status: OrderStatus }) {
  const name = STATUS_NAME[status];
  return (
    <span
      className={`inline-block rounded-sm border-[1.5px] px-2 pt-1 pb-0.5 text-sm leading-tight font-bold whitespace-nowrap ${TAG[status]}`}
    >
      {name[0]!.toUpperCase() + name.slice(1)}
    </span>
  );
}

const STEPS: { label: string; statuses: OrderStatus[] }[] = [
  { label: "Orçamento", statuses: ["DRAFT", "AWAITING_APPROVAL"] },
  { label: "Aprovada", statuses: ["APPROVED"] },
  { label: "Execução", statuses: ["IN_PROGRESS", "WAITING_PART"] },
  { label: "Pronta", statuses: ["READY"] },
  { label: "Entregue", statuses: ["DELIVERED"] },
];

/** Os quadradinhos do formulário: marcados até onde a ordem chegou. */
export function Track({ status }: { status: OrderStatus }) {
  const current = STEPS.findIndex(({ statuses }) => statuses.includes(status));
  if (current < 0) return null;
  return (
    <ol className="grid grid-cols-5 gap-1 sm:flex sm:flex-wrap sm:gap-x-6">
      {STEPS.map(({ label }, index) => {
        const done = index < current || status === "DELIVERED";
        return (
          <li
            key={label}
            aria-current={index === current ? "step" : undefined}
            className="grid content-start justify-items-center gap-1 text-center text-xs text-soft aria-[current=step]:font-bold aria-[current=step]:text-ink sm:flex sm:items-center sm:gap-2 sm:text-sm"
          >
            <span
              className={`flex size-5 shrink-0 items-center justify-center border-[1.5px] border-print ${done ? "text-print" : index === current ? "bg-print text-white" : "bg-white/60"}`}
              aria-hidden="true"
            >
              {done && <Check className="size-4" strokeWidth={3} />}
              {!done && index === current && <X className="size-4" strokeWidth={3} />}
            </span>
            <span>
              {label}
              {done && <span className="sr-only"> (feito)</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** A resposta do cliente, como carimbo na folha. */
export function Stamp({ decision }: { decision: CustomerDecision }) {
  const approved = decision.kind === "APPROVED";
  return (
    <p className={`stamp ${approved ? "text-ok" : "text-number"}`}>
      <strong className="text-2xl leading-none font-black tracking-wide uppercase">
        {approved ? "Aprovado" : "Recusado"}
      </strong>
      <span className="mt-1 font-semibold">por {decision.name}</span>
      <span className="text-sm">{formatMoment(decision.at)}</span>
    </p>
  );
}
