# Notas de merge e de entrega — redesign do CRM (30/11/2026)

Branch: **`redesign/crm-visual`** (partiu de `main` em `4b5ea29`). Sem push. 9 commits (E0–E1, E2, E3, E4, fluxos compartilhados, E6, E5+E7+E8+E9+E10, E11).

## Antes de mergear

1. **Apague as cópias não versionadas dos documentos do plano** no repositório principal (foram criadas durante a análise; a versão certa vem na branch e o Git recusaria sobrescrevê-las):
   ```bash
   rm -r docs/plano-design-ux docs/plano-design-ux-crm.md
   ```
2. **Trabalho não commitado.** O merge pede árvore limpa nos arquivos que a branch toca. Dos 29 arquivos que você tinha modificados quando o redesign começou, **só 4 são tocados também pela branch**; os demais não conflitam. Commite ou `git stash` o seu trabalho, faça o merge e reaplique o que está abaixo.
3. Nenhuma **migration** e nenhuma **dependência nova**. Saem duas fontes (Fraunces e Outfit) e uma tela de ilustrações.

## Os 4 arquivos que conflitam (e o que reaplicar)

| Arquivo | O que a branch fez | O que reaplicar do seu trabalho |
|---|---|---|
| `src/app/(app)/leads/[id]/page.tsx` | Reescrito (cabeçalho, Próximo passo, abas). O cartão do Perfil A (`LeadPerfilCard`) **não existe mais**; "Assumi o atendimento" vive no bloco Próximo passo. | Em `consultorJaFezContato(...)` (há um comentário no código), troque o corpo por `consultorFezContato(row.id)` de `src/lib/whatsapp/handoff.ts`. O `botAtivo={!consultorAssumiu}` do cartão antigo deixou de existir: a regra "Heloísa conduz" agora é `consultorFezContato` em `src/lib/leads/proximo-passo.ts`. |
| `src/components/leads/lead-detail-sections.tsx` | Reescrito. `LeadQualificacaoCard` continua, agora com `Badge`. | Reaplique `antesDaReuniao` (`qualifWhatsappStatus === "agenda"`): rótulo "Antes da reunião" e o texto "Marcou reunião pelo site. Se o cliente escrever antes dela, a Heloísa faz a qualificação." Em `src/lib/leads/situacao.ts` (linha da "Situação", `qualificacao`), mostre também "Antes da reunião". |
| `src/components/leads/lead-pre-analise-card.tsx` | Só trocou cores por tokens. | Reaplique 3 trechos: o bloco `<details>` de **Observações**; ` · INCOMPLETA` quando `matricula.completa === false`; e "entradas recorrentes" com `media_recorrente_mensal ?? media_entradas_mensal ?? 0`. |
| `src/components/minha-mesa/cadencia-actions.tsx` | Virou o gancho `useAcoesFila` (estrutura nova). | (a) Em "Revisei — dei retorno" (`revisar_docs`), a chamada a `/api/leads/{id}/interacoes` precisa de `metadata: { contato: true }`. (b) Em "Não atendeu" (ligação fora da cadência), `registrar("ligacao", "Não atendeu", "Registrado.", "nao_atendeu", { atendida: false })`. **Os dois mexem na regra "Heloísa × consultor" (§16): confira com `tests/contato-consultor.test.ts` depois de reaplicar.** |

`CLAUDE.md` também foi editado pela branch (§2, §6.5.1, §6.5.2 e a nova §18, no fim do arquivo). Se você mexeu nesses trechos, o conflito é de texto.

## Depois de mergear

- `npm run lint` (agora roda também `scripts/check-design.mjs --strict`), `npx tsc --noEmit`, `npm test`, `npm run build`. Na branch: `tsc` limpo, 911 testes, build de produção OK, check de design com 0 ocorrências (eram 945).
- **Entrar em cada perfil** (admin, consultor, marketing; o gerente não tem usuário) e percorrer: Minha mesa, Leads (lista e kanban), uma ficha CGI e uma de condomínio, Sem dono, Relatórios, Meu desempenho, Configurações, Parceiros. Nada disso foi visto com dados reais — só em páginas de teste com dados fictícios e, no SQL novo, contra o banco em modo leitura.
- Medir o dia do Rodrigo antes e depois (cinco tarefas cronometradas, seção 10 do plano).

## O que foi verificado e o que não foi

**Verificado**
- `tsc`, `eslint`, 911 testes, build de produção.
- SQL novo contra o banco (só leitura): "Ver lista" dos cartões de saúde abre a lista com a **mesma contagem** do cartão (Gabriel 73/0/47, Rodrigo 19/0/8); a busca acha lead por telefone e por CPF com máscara; contadores do menu (28 sem dono, 5 em negociação, 1 duplicidade).
- Consultas novas da Minha mesa e da triagem rodadas em modo leitura (pelo agente), sem erro de SQL.
- Ficha, lista, mesa, relatórios, parceiros, configurações em páginas de teste: claro, escuro, 1440 px e 390 px (parte).
- O CSS compilado: os tokens do CRM sobrescrevem `text-sm`, `rounded-*` e fontes só dentro de `data-app="crm"`.
- Tamanho do arquivo do Inter: eixo `wght` 100–900 (o peso 600 existe).

**Não verificado**
- Qualquer tela com sessão real: gerente, consultor e marketing no navegador; formulários e ações (cadência, desfecho, atribuir, encerrar, fechar) contra as rotas reais; realtime.
- Efeitos de hover reais e animações (o painel do navegador estava oculto durante os testes).
- Celular em todas as telas (só ficha, lista, mesa, relatórios e algumas configurações).
- Os portais, a agenda pública e o login **não foram tocados**; o escopo por `data-app` deve mantê-los idênticos, mas a comparação visual com as capturas de referência não foi feita.
- O erro de React "Can't perform a React state update on a component that hasn't mounted yet" apareceu uma vez no servidor de desenvolvimento durante um redimensionamento com recarga de módulos; não voltou em abas novas.

## Mudanças de comportamento para você conhecer

- **Novo lead:** "Quem atende" abre em "Eu"; "Distribuir pelas regras" envia vazio e aciona o roteamento (antes, vazio era o padrão).
- **Condomínio:** a API não exige mais banco ao entrar em documentação enviada ou em negociação, e a ficha não mostra "Bancos e propostas" (`src/app/api/leads/[id]/status/route.ts`).
- **Mensagem pronta na ficha** abre o WhatsApp **e registra o contato** (como a Minha mesa já fazia). Isso tira a Heloísa do atendimento. "Só copiar" fica como segunda opção.
- **"Esfriando"/"sem contato" = 5 dias** em todas as telas. A coluna gerada `leads.esfriando` do banco continua em 3 dias (migration, fora do escopo): o ícone que depende dela diverge.
- **Visões salvas** saíram da barra da lista; tabela e rotas ficam.
- **Atividades** abre em 7 dias (antes "hoje"). **`/admin/consultores`** redireciona para `/meu-desempenho`.
- **Marketing** passa a ter a busca rápida (⌘K) funcionando, só por nome.
- **Busca da lista** com texto procura em todos os status.
- **Tipos de contato** no compositor da ficha: WhatsApp · Ligação · Reunião · Outro.
- **Sem dono:** a ferramenta de lote existe, mas **nenhum lead real foi encerrado ou atribuído**. O destino dos 25 parados há mais de 30 dias continua sendo decisão sua.
- **Gerente** pode abrir "Sem dono" (decisão 39), mas a aba não aparece no menu dele.

## Pendências conhecidas

- Coluna `leads.esfriando` em 3 dias (ver acima).
- `saved-views-menu.tsx`, a tabela `saved_lead_views` e as rotas `lead-views` sem uso na interface, guardados por 30 dias.
- Portais externos (parceiro, cliente), agenda pública e login: fase própria (F10 do plano), com a mesma linguagem visual.
- Tooltip do status ainda diz "Mudar status" (sem "(S)").
