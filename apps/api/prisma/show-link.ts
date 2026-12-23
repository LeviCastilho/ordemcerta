/** O token só existe agora: depois disto, o banco só tem o hash. */
export function showLink(token: string | null): void {
  if (!token) return;
  const site = process.env.WEB_ORIGIN ?? "http://localhost:5177";
  console.log(`Página do cliente, com um orçamento para aprovar: ${site}/os/${token}`);
}
