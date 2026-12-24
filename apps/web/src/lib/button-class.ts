const BUTTON = {
  primary: "bg-print px-4 text-white hover:bg-print-deep",
  secondary: "border border-edge bg-white px-4 text-ink hover:border-ink",
  /** Folha do talão: quem usa escolhe a cor da via. */
  copy: "border border-edge px-4 text-print hover:border-ink",
  danger: "bg-number px-4 text-white hover:bg-number-deep",
  /** Só texto, para o que é raro ou desfaz alguma coisa. */
  quiet: "px-1 text-print underline underline-offset-4 hover:text-ink",
} as const;

export type ButtonStyle = keyof typeof BUTTON;

export const buttonClass = (style: ButtonStyle = "primary") =>
  `inline-flex min-h-11 items-center justify-center gap-2 rounded-sm py-2 text-base leading-tight font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${BUTTON[style]}`;
