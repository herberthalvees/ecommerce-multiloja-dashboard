// Miniatura + título de um produto, para usar dentro de SelectItem (dropdowns de filtro).
// A imagem é espelhada automaticamente no botão do select quando a opção está escolhida.
export function OpcaoProduto({
  imagem,
  nome,
  max = 55,
  tam = "h-5 w-5",
}: {
  imagem: string | null | undefined;
  nome: string;
  max?: number;
  tam?: string;
}) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      {imagem ? (
        <img
          src={imagem}
          alt=""
          loading="lazy"
          className={`${tam} shrink-0 rounded object-cover`}
        />
      ) : (
        <span className={`${tam} shrink-0 rounded bg-muted`} />
      )}
      <span className="truncate">{nome.length > max ? nome.slice(0, max) + "…" : nome}</span>
    </span>
  );
}
