import { useSyncExternalStore } from "react";

// Modo claro/escuro do painel. A escolha fica salva no navegador
// (localStorage) e é aplicada como classe "dark" no <html>, que é o que
// ativa a paleta .dark de src/styles.css e o seletor dark: do Tailwind.
//
// Padrão espelha lojas-filtro-store.ts: um store mínimo + useSyncExternalStore.

export type Tema = "claro" | "escuro";

const STORAGE_KEY = "dreamice:tema";

const COR_TELA = { claro: "#faf8f5", escuro: "#1f1b18" } as const;

function lerTemaSalvo(): Tema {
  if (typeof window === "undefined") return "escuro";
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "claro" ? "claro" : "escuro";
  } catch {
    return "escuro";
  }
}

function aplicarTema(tema: Tema) {
  if (typeof document === "undefined") return;
  const raiz = document.documentElement;
  raiz.classList.toggle("dark", tema === "escuro");
  raiz.style.colorScheme = tema === "escuro" ? "dark" : "light";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", COR_TELA[tema]);
}

let tema: Tema = lerTemaSalvo();
const ouvintes = new Set<() => void>();

function emitir() {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, tema);
    } catch {
      /* noop */
    }
  }
  aplicarTema(tema);
  ouvintes.forEach((o) => o());
}

// Aplica o tema salvo assim que o módulo é carregado no navegador.
if (typeof document !== "undefined") aplicarTema(tema);

export const temaStore = {
  get: () => tema,
  set: (novo: Tema) => {
    if (novo === tema) return;
    tema = novo;
    emitir();
  },
  alternar: () => temaStore.set(tema === "escuro" ? "claro" : "escuro"),
  subscribe: (fn: () => void) => {
    ouvintes.add(fn);
    return () => {
      ouvintes.delete(fn);
    };
  },
};

export function useTema() {
  const temaAtual = useSyncExternalStore(temaStore.subscribe, temaStore.get, temaStore.get);
  return { tema: temaAtual, definirTema: temaStore.set, alternarTema: temaStore.alternar };
}
