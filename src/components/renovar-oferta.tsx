import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listarRenovacoes, ajustarRenovacao } from "@/lib/renovar.functions";
import { Switch } from "./ui/switch";

export function RenovarOferta({loja,oferta}:{loja:number;oferta:string}) {
  const buscar = useServerFn(listarRenovacoes);
  const salvar = useServerFn(ajustarRenovacao);
  const cache = useQueryClient();
  const [gravando,gravar] = useState(false);
  const [erro,avisar] = useState(false);
  const queryKey = ["renovacoes",loja];
  const consulta = useQuery({queryKey, queryFn:()=>buscar({data:loja}),
    retry:false, refetchInterval:60000,staleTime:15000});
  const regra = consulta.data?.find(r=>r.oferta===oferta || r.anterior===oferta);
  const ativa = regra?.ativa ?? false;
  const falhou = regra?.estado==="falha";
  const indisponivel = consulta.isError || consulta.isPending;
  async function mudar(valor:boolean) {
    gravar(true);
    avisar(false);
    try {
      await salvar({data:{loja,oferta:regra?.oferta ?? oferta,ativa:valor}});
    } catch {
      avisar(true);
    } finally {
      await cache.invalidateQueries({queryKey});
      gravar(false);
    }
  }
  return (
    <div className="col-span-full flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
      <label className="flex items-center gap-2 font-medium">
        <Switch checked={ativa} disabled={indisponivel || gravando}
          onCheckedChange={mudar} aria-label={"Renovar automaticamente a oferta "+oferta}/>
        Renovar automaticamente
      </label>
      <span className="text-muted-foreground">Todos os dias às 15h de Brasília</span>
      <span role="status" className={erro||falhou||consulta.isError?"text-destructive":ativa?"text-emerald-600 dark:text-emerald-400":"text-muted-foreground"}>
        {consulta.isError?"Configuração indisponível":consulta.isPending?"Consultando…":gravando?"Salvando…":erro?"Não foi possível salvar. Confira a chave.":falhou?"Falha na renovação":regra?.estado==="enviando"?"Renovando…":ativa?"Ativa":"Desativada"}
      </span>
      {regra?.mensagem && <span className="text-muted-foreground">{regra.mensagem}</span>}
    </div>
  );
}
