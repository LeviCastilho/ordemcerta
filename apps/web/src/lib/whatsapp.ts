/**
 * Link que abre a conversa com a mensagem pronta. Quem envia é a pessoa.
 * Os telefones da demonstração usam o DDD 00, que não existe: neles, o WhatsApp
 * abre sem destinatário e quem está testando escolhe para quem mandar.
 */
export function whatsappLink(phone: string, message = ""): string {
  const to = phone.startsWith("5500") ? "" : phone;
  return `https://wa.me/${to}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
}
