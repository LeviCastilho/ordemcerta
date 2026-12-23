import { useEffect, useState } from "react";

/** O valor depois de uma pausa na digitação, para não chamar a API a cada tecla. */
export function useDebounced(value: string, delay = 250): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}
