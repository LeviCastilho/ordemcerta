import { useMutation, useQueryClient } from "@tanstack/react-query";
import { RequestError } from "./api";
import { toast } from "./toast";

type Options<Data, Input> = {
  send: (input: Input) => Promise<Data>;
  /** Frase do aviso de sucesso. Sem ela, a própria tela já mostra o resultado. */
  done?: string;
  onDone?: (data: Data) => void;
};

/** Grava uma mudança do painel, atualiza o que está na tela e avisa que deu certo. */
export function useSave<Data, Input = void>({ send, done, onDone }: Options<Data, Input>) {
  const queryClient = useQueryClient();
  // Ordem, lista e indicadores dependem uns dos outros. Atualizar todos é mais seguro
  // que lembrar, em cada tela, quem depende de quem.
  const refresh = () => queryClient.invalidateQueries();
  return useMutation({
    mutationFn: send,
    onSuccess: async (data) => {
      await refresh();
      if (done) toast(done);
      onDone?.(data);
    },
    onError: (error) => {
      // Recusado pelo estado atual da ordem: alguém mexeu nela depois que esta tela abriu.
      if (error instanceof RequestError && error.status === 409) void refresh();
    },
  });
}
