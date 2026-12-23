import type { OrderDetail, OrderPhoto, PhotoCategory } from "@ordemcerta/api/contracts";
import { Camera, Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { Dialog } from "../../components/Dialog";
import { Button, Cell, Checkbox, FormError, SelectField } from "../../components/ui";
import { api, fieldErrors } from "../../lib/api";
import { PHOTO } from "../../lib/labels";
import { useUser } from "../../lib/session";
import { onSubmit } from "../../lib/submit";
import { useSave } from "../../lib/use-save";

const CATEGORIES = Object.keys(PHOTO) as PhotoCategory[];

const categoryOptions = CATEGORIES.map((category) => (
  <option key={category} value={category}>
    {PHOTO[category]}
  </option>
));

export function PhotosCell({ order }: { order: OrderDetail }) {
  const { photos, allowed } = order;
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  // Da lista atual: depois de salvar, a janela mostra a foto como ela ficou.
  const open = photos.find(({ id }) => id === openId);

  return (
    <Cell
      title="Fotos"
      action={
        allowed.changes && (
          <Button look="secondary" onClick={() => setAdding(true)}>
            <Camera className="size-5" aria-hidden="true" />
            Enviar fotos
          </Button>
        )
      }
    >
      {photos.length === 0 ? (
        <p className="text-soft">
          {allowed.changes
            ? "Nenhuma foto. Uma imagem do defeito ajuda o cliente a entender o orçamento."
            : "Nenhuma foto nesta ordem."}
        </p>
      ) : (
        <div className="flex flex-wrap gap-x-6 gap-y-4">
          {CATEGORIES.map((category) => ({
            category,
            group: photos.filter((photo) => photo.category === category),
          }))
            .filter(({ group }) => group.length > 0)
            .map(({ category, group }) => (
              <div key={category}>
                <h3 className="mb-1.5 text-sm font-bold">{PHOTO[category]}</h3>
                <ul className="flex flex-wrap gap-3">
                  {group.map((photo, index) => (
                    <li key={photo.id}>
                      <button
                        type="button"
                        onClick={() => setOpenId(photo.id)}
                        className="block bg-white p-1 text-left shadow-[0_1px_4px_rgb(28_33_66/0.35)]"
                      >
                        <img
                          src={`/api/orders/${order.id}/photos/${photo.id}/thumb`}
                          alt={`${PHOTO[category]}, foto ${index + 1}`}
                          loading="lazy"
                          className="h-28 w-36 object-cover"
                        />
                        <Visibility visible={photo.visibleToCustomer} />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
        </div>
      )}
      {adding && <UploadDialog orderId={order.id} onClose={() => setAdding(false)} />}
      {open && (
        <PhotoDialog key={open.id} order={order} photo={open} onClose={() => setOpenId(null)} />
      )}
    </Cell>
  );
}

function Visibility({ visible }: { visible: boolean }) {
  const Icon = visible ? Eye : EyeOff;
  return (
    <span
      className={`flex items-center gap-1.5 px-1 pt-1.5 text-xs ${visible ? "font-bold text-print" : "text-soft"}`}
    >
      <Icon className="size-4" aria-hidden="true" />
      {visible ? "Cliente vê" : "Só a oficina"}
    </span>
  );
}

function UploadDialog({ orderId, onClose }: { orderId: number; onClose: () => void }) {
  const [count, setCount] = useState(0);
  const upload = useSave({
    send: (form: FormData) => api(`/orders/${orderId}/photos`, { method: "POST", body: form }),
    done: count === 1 ? "Foto enviada" : "Fotos enviadas",
    onDone: onClose,
  });
  return (
    <Dialog title="Enviar fotos" onClose={onClose}>
      <form onSubmit={onSubmit(upload.mutate)} className="grid gap-4" noValidate>
        <label className="grid gap-1">
          <span className="font-bold text-print">Fotos</span>
          <input
            type="file"
            name="photos"
            multiple
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => setCount(event.target.files?.length ?? 0)}
            className="w-full rounded-sm border border-edge p-2 file:mr-3 file:min-h-10 file:rounded-sm file:bg-print file:px-4 file:font-bold file:text-white"
          />
          <span className="text-sm text-soft">
            Até 6 por vez, em JPG, PNG ou WebP, com até 10&nbsp;MB cada.
          </span>
        </label>
        <SelectField
          label="Momento"
          name="category"
          defaultValue="BEFORE"
          error={fieldErrors(upload.error).category}
        >
          {categoryOptions}
        </SelectField>
        <p className="text-sm text-soft">
          O cliente só vê as fotos que o balcão liberar, uma por uma.
        </p>
        <FormError error={upload.error} />
        <Button
          type="submit"
          busy={upload.isPending}
          disabled={count === 0}
          className="justify-self-end"
        >
          {upload.isPending ? "Enviando" : "Enviar"}
        </Button>
      </form>
    </Dialog>
  );
}

function PhotoDialog({
  order,
  photo,
  onClose,
}: {
  order: OrderDetail;
  photo: OrderPhoto;
  onClose: () => void;
}) {
  const isOffice = useUser().role !== "MECHANIC";
  const [confirming, setConfirming] = useState(false);
  const path = `/orders/${order.id}/photos/${photo.id}`;
  const update = useSave({
    send: (change: Partial<OrderPhoto>) => {
      const { category, visibleToCustomer } = { ...photo, ...change };
      return api(path, { method: "PUT", body: { category, visibleToCustomer } });
    },
    done: "Foto atualizada",
  });
  const remove = useSave({
    send: () => api(path, { method: "DELETE" }),
    done: "Foto excluída",
    onDone: onClose,
  });

  return (
    <Dialog title={PHOTO[photo.category]} wide onClose={onClose}>
      <div className="grid gap-4">
        <img
          src={`/api${path}/full`}
          alt=""
          width={photo.width}
          height={photo.height}
          className="mx-auto max-h-[45dvh] w-auto object-contain sm:max-h-[60dvh]"
        />
        {isOffice && order.allowed.changes && (
          <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
            <div className="w-44">
              <SelectField
                label="Momento"
                value={photo.category}
                disabled={update.isPending}
                onChange={(event) =>
                  update.mutate({ category: event.target.value as PhotoCategory })
                }
              >
                {categoryOptions}
              </SelectField>
            </div>
            <Checkbox
              checked={photo.visibleToCustomer}
              disabled={update.isPending}
              onChange={(event) => update.mutate({ visibleToCustomer: event.target.checked })}
            >
              O cliente vê esta foto
            </Checkbox>
          </div>
        )}
        <FormError error={update.error ?? remove.error} />
        {photo.canDelete && (
          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-rule pt-4">
            {confirming && (
              <p className="basis-full font-bold sm:mr-auto sm:basis-auto">
                Excluir esta foto de vez?
              </p>
            )}
            {confirming && (
              <Button look="secondary" onClick={() => setConfirming(false)}>
                Voltar
              </Button>
            )}
            <Button
              look={confirming ? "danger" : "quiet"}
              busy={remove.isPending}
              onClick={() => (confirming ? remove.mutate() : setConfirming(true))}
            >
              Excluir foto
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  );
}
