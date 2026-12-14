import { useEffect } from "react";

// Ordenação universal: clique no título (th) de qualquer tabela do painel.
// Cabeçalhos que já têm botão próprio (ordenação interna) são ignorados.

export function valorCelula(txt: string): number | string {
  const t = txt.trim();
  if (!t || t === "—" || t === "-") return "";
  const limpo = t.replace(/R\$|%|x|\s/gi, "");
  if (/^-?[\d.]*,?\d+$/.test(limpo) && /\d/.test(limpo)) {
    const pontoDecimal = !limpo.includes(",") && /^-?\d+\.\d{1,2}$/.test(limpo);
    const n = Number(pontoDecimal ? limpo : limpo.replace(/\./g, "").replace(",", "."));
    if (!Number.isNaN(n)) return n;
  }
  const d = t.match(/^(\d{2})\/(\d{2})(?:\/(\d{2,4}))?(?:\s+(\d{2}):(\d{2}))?/);
  if (d) {
    const ano = d[3] ? (d[3].length === 2 ? 2000 + +d[3] : +d[3]) : 2000;
    return new Date(ano, +d[2] - 1, +d[1], +(d[4] ?? 0), +(d[5] ?? 0)).getTime();
  }
  return t.toLowerCase();
}

function comparar(a: number | string, b: number | string) {
  if (a === "" && b !== "") return 1;
  if (b === "" && a !== "") return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), "pt-BR", { numeric: true });
}

export function useTabelasOrdenaveis() {
  useEffect(() => {
    const marcar = () => {
      document.querySelectorAll<HTMLTableCellElement>("main table thead th").forEach((th) => {
        if (th.dataset.ord || th.querySelector("button, input")) return;
        if (!th.textContent?.trim()) return;
        th.dataset.ord = "1";
        th.style.cursor = "pointer";
        th.style.userSelect = "none";
        th.title = "Clique para ordenar";
        const s = document.createElement("span");
        s.className = "ord-ind";
        s.style.marginLeft = "4px";
        s.style.fontSize = "10px";
        s.style.opacity = "0.6";
        s.textContent = "↕";
        th.appendChild(s);
      });
    };
    const onClick = (e: MouseEvent) => {
      const th = (e.target as HTMLElement).closest<HTMLTableCellElement>("th[data-ord]");
      if (!th) return;
      const table = th.closest("table");
      const tbody = table?.querySelector("tbody");
      if (!table || !tbody) return;
      const row = th.parentElement as HTMLTableRowElement;
      const idx = Array.from(row.children).indexOf(th);
      const dir = th.dataset.dir === "asc" ? "desc" : "asc";
      table.querySelectorAll<HTMLElement>("th[data-ord]").forEach((o) => {
        delete o.dataset.dir;
        const i = o.querySelector(".ord-ind");
        if (i) i.textContent = "↕";
      });
      th.dataset.dir = dir;
      const ind = th.querySelector(".ord-ind");
      if (ind) ind.textContent = dir === "asc" ? "▲" : "▼";
      const linhas = Array.from(tbody.rows).filter((r) => r.cells.length > idx);
      const m = dir === "asc" ? 1 : -1;
      linhas
        .map((r) => ({ r, v: valorCelula(r.cells[idx]?.innerText ?? "") }))
        .sort((a, b) => comparar(a.v, b.v) * m)
        .forEach(({ r }) => tbody.appendChild(r));
    };
    marcar();
    const obs = new MutationObserver(marcar);
    obs.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("click", onClick);
    return () => {
      obs.disconnect();
      document.removeEventListener("click", onClick);
    };
  }, []);
}
