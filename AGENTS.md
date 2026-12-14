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
- Inventory-only mobile routes share the existing inventory/auth components and authenticated gate, but use a menu-free shell and a scoped manifest; no app-shell service worker, so the main panel remains unchanged.
- Mobile inventory listens to a private data-free owner doorbell and invalidates existing stock queries with debounce/reconnect checks; RLS/RPCs remain the sole data authorization layer.
- Entry routes await the persisted session in client-only beforeLoad before rendering login; home redirects directly to the dashboard for signed-in users to avoid a login flash and extra navigation. Never infer authorization from a storage flag.
- Chat shipping context reads the buyer's latest order card within the conversation store, prioritizes persisted order dates/status, and resolves relative purchase periods against message timestamps in Brasília. A known shipping date bypasses redundant date/hour questions; forecasts never assert unconfirmed posting.
- Conta demo: loja fixa id 999 (status 'demo', papel 'demo'); funções filtram "todas" excluindo 999 e forçam 999 para demo — mantém dados reais isolados do portfólio.
- Server functions de ação usam `exigirDono` (src/lib/dono-middleware.ts) — impede demo/contas sem papel de agir na Shopee.
- DreamAI Ads reads use `consultar_ads` and security-invoker `ia_ads_diarios`/`ia_ads_produtos` views; raw Ads SQL is blocked to prevent shop totals being added to their campaign detail. Daily consolidation partitions by store and UTC business date, preferring an existing total even when zero.
- DreamAI uses extractive bounded model context while retaining the full UI transcript; complete recent tool cycles are preserved to avoid invalid follow-ups without an extra summarization call.
- DreamAI prioritizes authenticated dashboard/product/closed-DRE RPCs, caps detailed tool payloads with partial-result warnings, and forces the selected store (demo always 999) to reduce tokens without changing accounting.
- External agent reads use a shared-header-authenticated TanStack public GET endpoint and explicit column allowlists over service-role-only security-invoker views; exclude demo and preserve store IDs to prevent credential/PII exposure and cross-store ambiguity.
- Post-sale contact history is fetched on demand with a store/contact-scoped, owner-checked security-invoker RPC; keep orders and product variations joined by store to prevent cross-store history mixing and avoid loading every history with the contact table.
- Agent vendas_diario reads go through date-bounded RPC agente_vendas_diario (service_role only); the view aggregates all orders before filtering and times out.
- Agent vw_agente_ads_diario reads go through date-bounded RPC agente_ads_diario; the view joins the all-orders sales view and times out.
- Inventory valuation uses store-scoped current purchase costs with the Products screen's principal-store SKU fallback; manual kit factors come only from the SKU unit suffix, linked factors remain authoritative, and each physical balance is counted once. Missing or conflicting costs stay unvalued to avoid fabricated totals.
- Inventory summary text fits its measured container after hydration using ResizeObserver, keeping labels and full numeric values on one line without changing their underlying data.
- Quick inventory entries resolve a selected SKU to its existing physical stock item and call estoque_movimentar with type entrada; this preserves atomic increments and shared variation balances.
- New inventory registration validates fields with shared schemas and an insert-only database trigger; manual creation captures its SKU reference directly from the main field, with optional description/image, while edits and movements retain legacy identities and minimums unchanged.
- Inventory renders the persisted item name on every viewport and refreshes its existing owner-checked list every 15 seconds while visible, on focus and reconnect; keep SKU identity separate and do not overwrite open edit drafts during refresh.
- Inventory links are unique per physical item and variation, not globally; sale triggers iterate every link atomically and movement uniqueness includes store/order/variation/item, with legacy-history guards and deterministic item ordering to prevent repeated or cross-store debits and refunds.

- Inventory mobile uses a two-column summary and a single compact action row with labeled icon controls; desktop retains text actions, keeping inventory data and operations unchanged.
- Clearing inventory history only sets a per-store hidden-before cutoff (estoque_historico_limpezas); stock movements are never deleted because they prevent duplicate sale debits/refunds.
- Stock entries go through estoque_entrada_com_custo: weighted average cost on estoque_itens.custo_medio, paid price kept on the movement, and linked single-item variations get a new produto_custos row from today via registrar_custo (mixed kits untouched) so closed months never change.
- Shopee chat auto-reply runs inside the existing sync-chat cron with one contextual model call: approved active topic answers ground natural replies and missing-data questions; fitment assertions remain deterministic from store+item facts, shipping dates use a pure Brasília business-day calculator, and unknown information hands off internally with WhatsApp and 24h silence, without sending a transfer message to the buyer. Unique message reservation prevents duplicate replies; automation stays owner-controlled. Without a conversation product card, select only active positive fitment facts joined to available same-store products and attach a product message; never request the buyer's listing link.
