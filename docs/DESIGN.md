# Design do CRM — guia para quem desenvolve

> Substitui o `docs/REDESIGN_PLAN.md` (maio/2026). A origem das decisões, as referências e a especificação tela a tela estão em [`plano-design-ux-crm.md`](plano-design-ux-crm.md) e nos anexos de [`plano-design-ux/`](plano-design-ux/). Este arquivo é o que consultar **ao escrever tela nova**.

**Direção: "extrato, não vitrine."** Papel branco, tinta grafite, uma fonte (Inter), números alinhados, cor só onde informa. A marca continua no logo, no azul (clicável, selecionado, foco) e no dourado (valor).

## Escopo

Os tokens do CRM interno valem só dentro de `<div data-app="crm">` (o layout de `src/app/(app)/layout.tsx`), por `:root:has([data-app="crm"])` em `src/app/globals.css`. Portais (parceiro, cliente), agenda pública e login **não** têm o atributo e mantêm o visual anterior até terem fase própria. Quando isso acontecer, o escopo é removido e os valores viram o padrão.

## Sete princípios (cada um permite dizer "isto está errado" olhando uma tela)

1. **Página é papel; cartão é objeto.** Cartão só para o que se move, se repete ou flutua (item de kanban, item de fila, grupo de números, diálogo). Seções de formulário, listas de rótulo/valor e a tabela principal ficam direto na página.
2. **Um botão azul cheio por tela.** Ação repetida em linha usa `tonal`. Ação destrutiva nunca no primeiro nível.
3. **Cor é informação.** Azul = clicável/selecionado; verde = ganho; âmbar = atenção com prazo; vermelho = atrasado/erro; dourado = Perfil A. **Status do funil não tem cor própria**: ícone de progresso + nome.
4. **Uma família, poucos tamanhos.** Inter: 11 (`text-2xs`), 12 (`text-xs`), **13 (`text-sm`, o padrão)**, 16 (`text-base`, título de diálogo), 20 (`text-xl`, título de página), 24 (`text-2xl`, número). Caixa alta só em cabeçalho de tabela e rótulo de grupo.
5. **Número em primeiro lugar.** Algarismos tabulares, R$ sem centavos onde eles são zero (`Money`).
6. **Densidade onde se trabalha.** Linha de 36 px, controle de 32 px, filtros em uma linha, nenhum controle permanente com mais de 48 px acima do conteúdo.
7. **Nada cru chega à tela.** Sem chave interna, UUID, rota de API ou jargão; um estado vazio por tela.

## Tokens (utilitários Tailwind)

| Para | Use |
|---|---|
| Texto | `text-fg-primary` · `text-fg-secondary` · `text-fg-tertiary` · `text-text-link` |
| Superfície | `bg-background` (página) · `bg-sunken` (moldura) · `bg-raised` · `bg-muted` · `bg-hover` · `bg-selected` |
| Borda | `border-line-subtle` · `border-line` · `border-line-strong` |
| Ação | `bg-primary` (botão) · `text-brand` (ícone, foco) · `bg-primary-soft text-primary-soft-fg` (tonal) |
| Semântica | `text-success-fg bg-success-bg` · `text-warning-fg bg-warning-bg` · `text-danger-fg bg-danger-bg` |
| Dourado | só `PerfilBadge`, "operação concluída" e a etiqueta "CRM" (`text-gold-text`) |
| Gráficos | `--chart-1…8`, `--chart-other` |
| Altura | `h-(--control-h)` controle · `h-(--row-h)` linha de tabela (mudam com a densidade) |

## Componentes

`src/components/ui/`: `button` (default · tonal · outline · ghost · destructive · destructive-solid · link), `badge`, `card`, `alert` (faixa de aviso), `dialog` (`size` sm/md/lg), `sheet`, `tabs` (`variant="line"` para páginas), `table`, `money-input`, `tooltip` (`Dica`), `popover`.
`src/components/shared/`: `PageHeader`, `PageWidth`, `StatGroup`/`Stat`, `DefinitionList`, `Section`, `EmptyState`, `Money`, `Toolbar`/`FilterChip`/`OpcoesFiltro`/`ChipsAtivos`, `SectionTabs` (abas de seção de uma área).
`src/components/leads/`: `StatusBadge`/`StatusIcon` (nome e ordem vêm da configuração do admin, por `StatusConfigProvider`), `PerfilBadge`, `useStatusFlow`/`StatusMenu` (único fluxo de mudar status).

Regras de uso: `docs/plano-design-ux/02-sistema-visual.md` seção 5 (anatomia e estados de cada um).

## Verificar

```bash
npm run check:design             # conta os padrões que o plano proíbe
node scripts/check-design.mjs --verbose | grep <arquivo>
npm run check:design:strict      # sai com erro se houver qualquer ocorrência
```

Proibido nas telas do CRM: `text-[Npx]`, `tracking-[…]`, `font-serif|display|mono|outfit`, `italic`, cor crua do Tailwind (`text-emerald-600`), `backdrop-blur`, `surface-frosted|vibrant|ethereal`, gradiente, `border-l-4`, `shadow-gold-glow`, `animate-fade-up`/`stagger`.

## Largura da página

Padrão 1360 px. A página pede outra devolvendo `<><PageWidth width="full" />…</>` (lista, kanban, tabelas) ou `width="form"` (760 px, formulários).

## Menu e seções

`src/components/shared/nav-config.ts` é a fonte única do menu por perfil, das abas de seção (`SECOES_LEADS`, `SECOES_RELATORIOS`) e dos destinos da busca rápida. Nenhum endereço de tela mudou; "Leads", "Relatórios" e "Configurações" agrupam telas que eram itens de menu.

## Atalhos de teclado

`src/lib/atalhos.ts` (lista e regras) e `src/components/shared/atalhos.tsx`. Na ficha, os elementos-alvo levam `data-atalho="contato|status|whatsapp"`.
