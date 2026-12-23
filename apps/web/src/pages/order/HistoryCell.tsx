import type { HistoryEntry } from "@ordemcerta/api/contracts";
import { formatMoment } from "@ordemcerta/api/format";
import { useState } from "react";
import { Button, Cell } from "../../components/ui";
import { describeEntry } from "../../lib/history";

const RECENT = 6;

export function HistoryCell({ history }: { history: HistoryEntry[] }) {
  const [all, setAll] = useState(false);
  const visible = all ? history : history.slice(0, RECENT);
  return (
    <Cell title="Histórico">
      <ol className="grid gap-3">
        {visible.map((entry) => (
          <li key={entry.id} className="leading-snug">
            <p className="wrap-anywhere">
              <strong>{entry.actor}</strong> {describeEntry(entry)}
            </p>
            <p className="text-sm text-soft">{formatMoment(entry.createdAt)}</p>
          </li>
        ))}
      </ol>
      {visible.length < history.length && (
        <Button look="quiet" className="-ml-1" onClick={() => setAll(true)}>
          Ver o histórico completo
        </Button>
      )}
    </Cell>
  );
}
