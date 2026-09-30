<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->
- Conta demo: loja fixa id 999 (status 'demo', papel 'demo'); funções filtram "todas" excluindo 999 e forçam 999 para demo — mantém dados reais isolados do portfólio.
- Server functions de ação usam `exigirDono` (src/lib/dono-middleware.ts) — impede demo/contas sem papel de agir na Shopee.
