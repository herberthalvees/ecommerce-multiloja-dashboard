export function apresentarMovimentoEstoque(quantidade: number): {
  direcao: "entrada" | "saida";
  quantidade: number;
} {
  return {
    direcao: quantidade < 0 ? "saida" : "entrada",
    quantidade: Math.abs(quantidade),
  };
}
