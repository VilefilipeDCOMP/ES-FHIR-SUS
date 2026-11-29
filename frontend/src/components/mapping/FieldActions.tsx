type Props = {
  caminho: string;
  ordem?: {
    primeiro: boolean;
    ultimo: boolean;
    onMover: (caminho: string, deslocamento: -1 | 1) => void;
  };
  onConstante?: () => void;
};

export function FieldActions({ caminho, ordem, onConstante }: Props) {
  if (!ordem && !onConstante) return null;
  return (
    <div className="flex items-center justify-end gap-1 px-2 pb-1.5">
      {onConstante && (
        <button type="button" aria-label={`Adicionar constante em ${caminho}`} onClick={onConstante}
          className="mr-auto rounded px-1.5 py-1 text-[11px] font-medium text-violet-700 hover:bg-violet-50">
          + Constante
        </button>
      )}
      {ordem && <>
      <button type="button" disabled={ordem.primeiro} aria-label={`Subir ${caminho} na coluna Legado`}
        onClick={() => ordem.onMover(caminho, -1)}
        className="rounded border border-slate-200 px-2 py-0.5 text-xs text-slate-700 enabled:hover:bg-slate-100 disabled:opacity-30">
        ↑
      </button>
      <button type="button" disabled={ordem.ultimo} aria-label={`Descer ${caminho} na coluna Legado`}
        onClick={() => ordem.onMover(caminho, 1)}
        className="rounded border border-slate-200 px-2 py-0.5 text-xs text-slate-700 enabled:hover:bg-slate-100 disabled:opacity-30">
        ↓
      </button>
      </>}
    </div>
  );
}
