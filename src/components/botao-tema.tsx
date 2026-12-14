import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTema } from "@/lib/tema-store";

// Botão de modo claro/escuro. Fica no topo de todas as telas, ao lado do
// olhinho; a preferência fica salva no navegador (src/lib/tema-store.ts).
export function BotaoTema() {
  const { tema, alternarTema } = useTema();
  const escuro = tema === "escuro";
  const rotulo = escuro ? "Mudar para modo claro" : "Mudar para modo escuro";
  return (
    <Button variant="ghost" size="icon" onClick={alternarTema} title={rotulo} aria-label={rotulo}>
      {escuro ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}
