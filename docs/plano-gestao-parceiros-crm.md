# Plano — Gestão completa do Programa de Parceiros dentro do CRM

> 04/12/2026 · Só planejamento: nada daqui foi implementado.
> Base: código do CRM em produção (`f64b66e`), mais três análises independentes (inventário técnico, contrato por produto e desenho de produto).
> As decisões marcadas com **[decidido]** foram tomadas por delegação ("tome as decisões por mim").

---

## 0. Onde estamos hoje

| Tema | Hoje | Problema |
|---|---|---|
| Dono do parceiro | `parceiros.consultor_id` existe e aparece como "responsável" | É **ignorado** quando chega um lead: a indicação do portal cai no rodízio comum (`indicacoes.ts:181`) |
| Quem cadastra parceiro | Só admin (API e página) | Consultores não conseguem trazer os próprios parceiros |
| Emitir contrato | **Não existe no CRM**. O contrato nasce quando o parceiro abre a página do portal | O admin não controla o quê nem quando vai para assinatura |
| Produto no contrato | v3, v4 e v5 cobrem CGI e Condomínio juntos, sempre | Parceiro só de condomínio assina cláusulas de CGI. Incluir um produto bloqueia o portal inteiro |
| Lista de parceiros | Filtros por estágio, segmento e responsável. Até 300 linhas, sem período | Não dá para ver "quem mandou lead no mês", conversão ou dias parado. Sem CSV e sem ações em massa |
| Permissões | 4 perfis fixos, nenhuma permissão por usuário | Não há como ligar "módulo parceiros" só para alguns usuários |
| Histórico de dono | Só um evento solto na timeline | Não dá para medir cada dono pelo período em que teve o parceiro |
| Prospects (site) | Entram sem dono, no filtro "Triagem" | Atribuir funciona, mas não há visão de funil nem alertas |

---

## 1. Princípios do desenho

1. **Uma pessoa por parceiro.** Cada parceiro tem um **responsável** (o dono da carteira), que conduz do primeiro contato ao fechamento e continua com ele depois. Os leads do parceiro vão para esse responsável.
2. **O contrato descreve só o que o parceiro faz.** Parceiro de condomínio recebe contrato só de condomínio. Incluir um produto gera uma versão nova e completa, que substitui a anterior. Enquanto a nova não é assinada, o produto antigo continua liberado.
3. **Valores continuam restritos**, conforme o CLAUDE.md §5 e §14: comissão e valor liberado só para admin.
4. **Fatos são calculados, não marcados.** "Esfriando", "inativo" e "contrato parado" vêm das datas, ninguém marca à mão.
5. **Os alertas ficam no módulo Parceiros, não na Minha Mesa.** A Minha Mesa já foi limpa disso a seu pedido. O módulo ganha uma faixa "Precisa de você" e um contador no menu.

---

## 2. Permissões e módulo por usuário

### 2.1 Habilitação **[decidido]**
- Migration: `users.modulo_parceiros boolean not null default false`.
- **Admin** e **gerente** têm o módulo sem precisar marcar.
- Liga e desliga em **Configurações → Usuários → [usuário]**. Só o admin faz isso.
- Helpers novos em `src/lib/auth/permissions.ts`:
  - `temModuloParceiros(user)`
  - ações `parceiro.create`, `parceiro.manage_own`, `parceiro.assign` e `parceiro.contract_emit` no `checkPermission`.
- O item "Parceiros" do menu aparece para admin, gerente e quem tem o módulo. O consultor sem módulo deixa de ver o item: hoje ele vê "os parceiros que atende", e isso passa a depender do módulo.
  - **Migração:** ligar o módulo para todo consultor que hoje é responsável por algum parceiro, para ninguém perder acesso.

### 2.2 Matriz **[decidido]**

| | Admin | Gerente | Usuário com módulo | Usuário sem módulo |
|---|---|---|---|---|
| Ver parceiros | todos | todos | **a própria carteira** | nenhum (vê só o nome do parceiro no lead) |
| Cadastrar parceiro | sim | sim | sim (vira o responsável) | não |
| Editar dados | sim | sim | os seus (e-mail e documento travam depois do convite; aí só admin) | não |
| Emitir contrato e convidar | sim, com qualquer % | sim, com o % padrão | os seus, **com o % padrão** | não |
| Percentual fora do padrão | **só admin** | não | não | não |
| Contra-assinar | **só admin** | não | não | não |
| Atribuir e reatribuir parceiro, triagem | sim | sim | não (pode "Pedir transferência") | não |
| Indicações dos seus parceiros | todas | todas | todas: etapa, consultor e datas, **sem valores** | não |
| Valor liberado e valor de comissão | sim | não | não | não |
| Situação da comissão (prevista, a pagar, paga, vencimento) | sim | sim | **sim, sem valor** | não |
| PIX e nota fiscal do parceiro | sim | não | não | não |
| Ligar o módulo para usuários | sim | não | não | não |

O usuário com módulo vê a **situação** da comissão, sem o valor, para responder ao parceiro "já foi pago?". O valor continua restrito ao admin. É uma flexibilização pequena da regra do §14, e o CLAUDE.md será atualizado junto.

---

## 3. Carteira, atribuição e roteamento

### 3.1 De onde vem o responsável
- **Usuário com módulo cadastra o parceiro:** vira o responsável na hora e o estágio começa em "Em contato", sem passar pela triagem.
  - Antes de salvar, o sistema procura duplicidade por CPF/CNPJ, e-mail e WhatsApp. Se já existir, mostra "Este parceiro já está na carteira de Fulano" e oferece **Pedir transferência**, que avisa o admin. **[decidido]** Vale quem cadastrou primeiro.
- **Formulário do site** (`/api/webhooks/parceiro`): entra **sem responsável**, na **Triagem**. O admin ou o gerente atribui a um usuário com módulo, e esse usuário conduz até o fechamento e fica com o parceiro.
- **Distribuição automática da triagem** (Fase C, opcional): rodízio entre usuários com módulo, configurável. Desligada por padrão.

### 3.2 Lead de parceiro vai para o responsável **[decidido]**
- Função nova `responsavelDoParceiro(parceiroId)` em `src/lib/parceiros/atribuicao.ts`. Devolve o `consultor_id` se o usuário estiver ativo e tiver o módulo; senão, `null`.
- Ela é chamada **antes** de `aplicarRoteamento`, para não gastar a vez do rodízio, em três lugares:
  1. `src/lib/portal-parceiro/indicacoes.ts:181`: indicação pelo portal.
  2. `src/app/api/webhooks/lead/route.ts:807`: site e portal legado, depois de resolver o `parceiroId`.
  3. `src/app/api/leads/route.ts:137`: criação manual com parceiro, quando quem cria é admin ou gerente.
- A regra aplicada fica registrada como **"Carteira do parceiro"** no evento de atribuição.
- Os prazos de primeiro contato, o SLA e o aviso por WhatsApp continuam valendo para quem recebe.
- **Sem responsável válido** (parceiro na triagem, ou responsável desativado): segue o roteamento normal e aparece o alerta "parceiro sem responsável".
- **Condomínio:** uma chave em Configurações → Parceiros, "Leads de condomínio dos parceiros vão para: **o responsável pelo parceiro** (padrão) | as regras de roteamento". Ela cobre o caso de alguém se especializar em condomínio. **[decidido]**
- **Ligar um parceiro a um lead já existente** (`lead-parceiro-editar.tsx`): o diálogo pergunta "Atribuir também ao responsável pelo parceiro?". Nunca reatribui sozinho.

### 3.3 Reatribuir um parceiro **[decidido]**
- Diálogo "Transferir parceiro" (um parceiro ou vários) com o novo responsável e o motivo. Ele mostra os leads em andamento com esta seleção já feita:
  - **Vão para o novo responsável** os leads em `novo`, `conversa_inicial`, `reuniao_agendada`, `aguardando_resposta` e `aguardando_documentacao`.
  - **Ficam com quem está** os leads de `documentacao_enviada` em diante (`aguardando_cadastro`, `em_negociacao`), porque o cliente e o banco já se relacionam com essa pessoa.
  - Fechados, perdidos e desqualificados nunca mudam.
  - O admin pode marcar e desmarcar lead a lead.
- A lógica de reatribuição de lead sai de dentro da rota `api/leads/[id]/atribuicao` para `src/lib/leads/atribuicao.ts`, com reuniões abertas, a Heloísa cedendo a vez e o e-mail. Assim a mesma lógica serve aos dois fluxos.
- **Histórico:** tabela nova `parceiro_carteira_historico (parceiro_id, user_id, de, ate, motivo, feito_por)`. Também gera um evento `mudanca_atribuicao` na timeline do parceiro e de cada lead movido, e entra no audit log. Coluna nova `parceiros.atribuido_por`.
- **Desativar um usuário** que tem carteira: o diálogo de desativação exige escolher para quem vai a carteira (todos para uma pessoa, ou para a triagem).
- Reatribuir **um lead sozinho** não muda o responsável pelo parceiro. O responsável continua vendo esse lead pela ficha do parceiro, só para leitura.

---

## 4. Contrato por produto (CGI, Condomínio ou os dois)

### 4.1 Escolha **[decidido]**: contrato único, montado por produto, com versão consolidada
Cada emissão gera um contrato **completo**, com só os módulos dos produtos marcados. Incluir um produto depois gera uma versão nova e completa que **substitui** a anterior. Isso já está previsto na cláusula 6.4 da v5.

Por que não "contrato base + termo aditivo":
- O aditivo em cima de um contrato antigo (v1 ou v2) herdaria definições antigas.
- O acordo ficaria espalhado em vários documentos.
- A verificação pública teria de juntar as peças.

O parceiro só de condomínio recebe um contrato menor, sem nada de CGI.

### 4.2 Texto (v6)
- **Partes comuns**, tiradas da v5 aprovada:
  - Resumo: o que você faz, o que não pode fazer, como sair.
  - Validade da indicação, valor líquido, nota fiscal, condutas, LGPD, anticorrupção, encerramento e assinatura.
- **Módulos por produto:**
  - Resumo "Quanto recebe" e "Quando recebe", uma linha por produto.
  - Cláusula 2.1 (CGI) e cláusula 2.2 (Condomínio, com devolução e recálculo).
- **Reescritas:**
  - 1.1 vira "Este contrato cobre: {produtos}".
  - Cláusula nova: "Para incluir outra modalidade, a Credios emite nova versão…".
  - 2.5 (nota fiscal) fica neutra em relação ao produto.
  - Linha "Esta versão substitui o contrato CRD-…" quando houver contrato anterior.
- `montarModeloV6(produtos)` numera as cláusulas na montagem, para não sobrar "2.2" sem "2.1".
- O texto de condomínio segue a regra do §14: crédito próprio, **sem** citar financiadores ou bancos.
- V3, V4 e V5 ficam intactas. Um teste com sha256 fixo garante isso.

### 4.3 Dados (migration)
- **`parceiro_contratos`:**
  - `produtos text[]`, com CHECK limitado a CGI e CONDOMINIO.
  - `comissoes_bps jsonb`, por exemplo `{"CGI":300,"CONDOMINIO":300}`.
  - `substitui_id`.
  - `emitido_por`.
  - Preenchimento dos que já existem: v1/v2 → `{CGI}`; v3 a v5 → `{CGI,CONDOMINIO}`.
- **`parceiros`:**
  - `comissao_condominio_bps`; vazio = 300.
  - `produtos_contratados text[]`, uma cópia derivada do que o contrato vigente cobre. Deixa a sessão e os filtros baratos e só é escrita por `recalcularProdutosContratados`.
- `hashDosDados` passa a incluir produtos e percentuais. Mudar qualquer um deles antes da assinatura refaz a minuta sozinho, pelo mecanismo que já existe.

### 4.4 Liberação por produto (fim do bloqueio total)
- `produtosLiberados = habilitados no cadastro ∩ cobertos por contrato assinado`.
- O portal **só bloqueia tudo** quando não sobra nenhum produto liberado.
- Com uma versão nova pendente:
  - O parceiro vê o aviso "A nova versão inclui crédito para condomínio. Assine para indicar condomínios. Seus clientes de CGI continuam liberados."
  - No formulário de indicação, o produto pendente aparece desabilitado, com um link para assinar.
- **Quem assinou v3, v4 ou v5 e ganha Condomínio já está coberto**: libera na hora, sem assinar nada.
- A comissão de condomínio automática usa o percentual **do contrato em vigor na data da indicação** (`comissaoContratadaBps`, cláusula 2.7). Sem contrato que cubra o produto, a comissão não é criada e o sistema registra um aviso.

### 4.5 Fluxo no CRM
- **Botão "Emitir contrato"** na ficha e em massa. Abre um diálogo único com:
  1. Caixas **CGI** e **Condomínio** (pelo menos uma), já marcadas com o que está coberto.
  2. O percentual de cada produto: travado no padrão para quem não é admin.
  3. **Os dados que faltam aparecem ali mesmo**, prontos para preencher: CPF/CNPJ, e-mail e, se for PJ, representante e CPF.
  4. Uma prévia do contrato montado e um PDF da minuta.
  5. **Enviar.** Se o parceiro ainda não tem login, vai **um e-mail só com convite e contrato**. Se já tem, vai o e-mail "Novo contrato para assinar". O estágio passa a "Contrato enviado".
- Rota nova: `POST /api/parceiros/[id]/contratos`, que chama `emitirContrato(...)` em `servico.ts`.
- **Cancelar minuta** com a opção "desfazer inclusão de produto", que devolve o cadastro ao que está coberto.
- **Retirar um produto:** só no cadastro, sem contrato novo (cláusula de suspensão).
- **Contra-assinatura:** continua só admin, com o alerta que já existe.
- A aba Contrato da ficha mostra versões, produtos cobertos, linha do tempo dos eventos, PDF e "substitui / substituído por".

---

## 5. Lista, ficha e painel

### 5.1 Lista `/parceiros`
- Quem tem o módulo abre em **Minha carteira**. Admin e gerente abrem em **Todos**.
- **Alternador com contadores:** Todos · Triagem · Prospects · Ativos · Esfriando · Inativos · Encerrados/Perdidos.
- **Período** (padrão: últimos 90 dias), com os mesmos chips de período dos Relatórios. Vale para todas as colunas de métrica.
- **Filtros:**
  - Leads no período: indicou, não indicou, ou pelo menos N.
  - Responsável, incluindo "sem responsável".
  - Produto: CGI, Condomínio ou os dois.
  - Contrato: sem contrato, enviado, visualizado, falta a Credios assinar, concluído, produto pendente.
  - Portal: sem acesso, convite pendente, convite vencido, nunca entrou, ativo, suspenso.
  - Segmento, UF e busca por nome, empresa, documento ou e-mail.
- **Colunas ordenáveis:**
  - Parceiro, responsável, estágio e saúde, produtos.
  - Contrato (com dias parado) e último acesso ao portal.
  - Leads no período, em andamento e fechados no período.
  - Conversão (fechados ÷ indicados, em janela de 180 dias).
  - Último lead, com **dias sem indicar**.
  - *Admin:* valor liberado e comissão a pagar ou paga.
- **Seleção em massa:**
  - Transferir responsável.
  - Emitir contrato; quem está com dados incompletos sai listado à parte.
  - Convidar ou reenviar convite.
  - Mudar estágio ou marcar como perdido, com motivo.
  - Suspender acesso.
  - **Exportar CSV**, dos selecionados ou do filtro inteiro. As colunas financeiras só saem para admin.
- **Visão kanban** só para prospects (Triagem → Em contato → Reunião → Contrato enviado → Contrato assinado), como alternância com a lista. **[decidido]** Isso revê a decisão antiga de "lista, sem kanban", porque agora há gente conduzindo prospects até o fechamento. Reaproveita `lead-kanban.tsx`.
- **Técnica:**
  - Migrar `parceiros-tabela.tsx` para TanStack, no padrão de `lead-list.tsx`, com paginação no lugar do limite de 300.
  - Uma consulta agregada (CTE de `leads` por `parceiro_id` no período) e o índice `leads(parceiro_id, created_at)`.
  - Filtros na URL, com `src/lib/parceiros/filtros.ts` estendido.
- A **lista de leads** ganha o filtro "Parceiro", em `filtros-lista.ts` e `list-leads.ts`.

### 5.2 Estágios e saúde
- **Estágios** (as chaves atuais ficam; mudam os rótulos):
  - Triagem → Em contato → Reunião → **Contrato enviado** (antes "proposta_enviada") → **Contrato assinado** (antes "convidado_portal") → Ativo.
  - Mais **Encerrado** (novo: parceria rescindida, com motivo; suspende o portal) e Perdido (prospect que não fechou).
- As mudanças de estágio passam a ser automáticas:
  - Emitir o contrato → Contrato enviado.
  - Parceiro assina → Ativo (já é assim).
  - O convite também move o estágio, o que hoje não acontece.
- **Saúde** (só para Ativo, calculada):
  - **Novo:** menos de 30 dias e sem indicação ainda.
  - **Produtivo:** indicou nos últimos 60 dias.
  - **Esfriando:** de 60 a 120 dias sem indicar.
  - **Inativo:** mais de 120 dias, ou 30 dias ativo sem nunca indicar.

### 5.3 Ficha do parceiro (abas)
- **Cabeçalho fixo:** estágio, saúde, responsável e os botões WhatsApp · Registrar contato · Emitir contrato. Logo abaixo, o bloco **"Próximo passo"**, que é o alerta mais urgente.
- **Abas:**
  1. **Resumo:** números da vida inteira e do período, gráfico mensal de indicações, tempo até a 1ª indicação.
  2. **Atividade:** timeline com contatos, contrato, portal e transferências.
  3. **Indicações:** cliente, produto, etapa, consultor e data. O valor aparece só para admin.
  4. **Contrato:** ver a seção 4.5.
  5. **Portal:** convite e validade, último login, falhas e bloqueio, sessões ativas. Ações: reenviar convite, encerrar sessões, suspender ou reativar.
  6. **Comissões:** admin vê tudo. O usuário com módulo vê só a situação, sem o valor.
  7. **Dados:** cadastro e representante PJ.
- **Atalhos:** `c` contato, `w` WhatsApp, `e` emitir contrato, `i` convidar.

### 5.4 Painel `/parceiros/painel` (admin e gerente)
- **Números do topo:**
  - Parceiros ativos e % que indicou no período.
  - Leads vindos de parceiros e a fatia deles no total.
  - Conversão.
  - *Admin:* valor liberado e comissão a pagar ou vencida.
- **Funil de recrutamento:** prospect → contrato enviado → assinado → 1ª indicação, com o tempo médio de cada passagem.
- **Tabela por responsável:** tamanho da carteira, prospects, ativos, % produtivos, leads, conversão e alertas em aberto. É a tela para gerir a equipe.
- **Top 10 do período** e lista dos que **pararam** (indicaram no trimestre anterior e nada neste).

### 5.5 Alertas ("Precisa de você", no topo da lista e no contador do menu)

| Sinal | Regra | Para quem |
|---|---|---|
| Triagem | prospect sem responsável | admin e gerente |
| Sem 1º contato | atribuído há 24h ou mais, sem contato | responsável |
| Prospect parado | 14 dias ou mais sem andar | responsável |
| Contrato parado | enviado ou visualizado há 7 dias ou mais (lembrete automático ao parceiro no 3º dia, Fase C) | responsável |
| Falta a Credios assinar | assinado pelo parceiro há mais de 1 dia útil (já existe) | admin |
| Convite não aceito | vencido, ou 5 dias sem criar senha | responsável |
| Ativo sem 1ª indicação | 30 dias | responsável |
| Esfriando ou em queda | saúde "esfriando", ou queda de 50% ou mais contra o trimestre anterior | responsável |
| Indicação sem atendimento | lead do parceiro sem 1º contato em 24h | responsável e consultor do lead |
| Comissão vencendo ou vencida | a pagar, vencendo em até 3 dias | admin |
| Nota fiscal pendente, PIX ausente | — | admin |
| Parceiro sem responsável ativo | — | admin |

---

## 6. Portal do parceiro (o que muda para ele)
- Card **"Seu contato na Credios"** com nome e WhatsApp do responsável. **[decidido]** O consultor de cada lead continua oculto, como manda o §14.
- Liberação por produto (seção 4.4): avisos de versão pendente sem perder o que já tem.
- Contrato chega por e-mail já pronto, emitido pelo CRM, junto com o convite.

---

## 7. Fases de execução

### Fase 0: virada do portal (independente, pode ser já)
Os passos já estão no CLAUDE.md §14, Fase 5. Precisam do seu acesso à Vercel; eu acompanho e confiro:
1. Adicionar `parceiros.credios.com.br` ao projeto do CRM e remover do projeto antigo.
2. Setar `PORTAL_PARCEIRO_URL`.
3. Remover `PORTAL_WEBHOOK_URL` e `PORTAL_WEBHOOK_SECRET`. Isso acaba com o risco de comissão em dobro.
4. Rodar o script de migração mais uma vez.
5. "Convidar todos."

Os 19 parceiros antigos assinaram v1/v2, que cobrem CGI. Eles entram sem assinar nada de novo.

### Fase A: base da carteira e do contrato (maior impacto)
1. Migration de permissões e carteira: `users.modulo_parceiros`, `parceiros.atribuido_por`, `parceiro_carteira_historico` e o índice de leads. Inclui o preenchimento "módulo para quem já é responsável".
2. Permissões, menu e escopo das telas e APIs de parceiros, com cadastro pelo usuário com módulo e checagem de duplicidade.
3. **Leads indo para o responsável** nos três pontos de entrada, mais a chave de condomínio.
4. Migration do contrato por produto, **modelo v6** e liberação por produto no portal.
5. **Emitir contrato** pelo CRM: diálogo, dados faltantes ali mesmo, e-mail de convite e contrato juntos.
6. **Transferir parceiro** com a política de leads e o histórico.
7. Lista com período, colunas de métrica, filtros novos e CSV.
8. Testes:
   - **Contrato:** três combinações de produto, hash das versões, liberação e percentual por data.
   - **Roteamento:** responsável ativo, inativo e sem módulo.
   - **Permissões e escopo.**
   - **Transferência.**

### Fase B: gestão proativa
1. Ficha em abas e "Próximo passo".
2. Alertas "Precisa de você" e contador no menu.
3. Ações em massa (transferir, emitir, convidar, estágio, suspender).
4. Painel do admin e do gerente, com a tabela por responsável.
5. Estágio "Encerrado", saúde calculada e mudanças automáticas de estágio.
6. Kanban de prospects.
7. Card "Seu contato na Credios" no portal.
8. Filtro "Parceiro" na lista de leads.

### Fase C: refinamentos
1. Lembretes automáticos ao parceiro (contrato parado, nota fiscal pendente).
2. Resumo semanal por e-mail para cada responsável.
3. Distribuição automática da triagem entre usuários com módulo (opcional).
4. Vários acessos ao portal por parceiro (ex.: administradora com equipe). Hoje é um login por parceiro.
5. Bloqueio de senha por tentativas e e-mail de aviso quando PIX ou senha mudam.
6. Negrito no PDF do contrato.

---

## 8. Riscos e cuidados
- **Regras de roteamento em produção** que citam "Portal de Parceiros" ou CONDOMINIO: a carteira passa na frente delas. Conferir em `/configuracoes/roteamento` antes de ligar e desativar o que ficar redundante.
- **Métricas dos consultores:** os leads de parceiro passam a contar no SLA e nas métricas de quem recebe. É o comportamento desejado, mas muda os números do `/meu-desempenho`.
- **Parceiros vindos do portal antigo** (`partner.synced`) nascem sem responsável. Na virada, atribuir em massa pela lista nova.
- **Leads do portal legado** cujo vínculo `parceiroId` é nulo (condomínio não habilitado) não têm responsável para herdar e seguem o roteamento normal.
- **Contrato v6:** o texto deriva da v5 aprovada. As mudanças são de estrutura, com o mesmo conteúdo jurídico. Segue a mesma política da v4 e da v5 (publicada sem advogado, por decisão sua), e o PDF da v6 fica disponível para revisão antes de entrar no ar.
- **Escopo do consultor que já vê parceiros:** a migração liga o módulo para quem hoje é responsável, então ninguém perde acesso no dia da mudança.

---

## 9. Decisões tomadas por você (delegadas)

| # | Decisão | Escolha |
|---|---|---|
| 1 | Modelo do contrato | Contrato único montado por produto, com versão nova completa a cada inclusão |
| 2 | Quem tem o módulo | Admin e gerente sempre; demais por chave individual |
| 3 | Quem emite contrato | Admin, gerente e usuário com módulo (os seus); % fora do padrão só admin |
| 4 | Valores para não-admin | Não. Usuário com módulo vê só a situação da comissão |
| 5 | Lead de condomínio de parceiro | Vai para o responsável (padrão), com chave para mandar ao roteamento |
| 6 | Leads abertos na transferência | Até "Aguardando documentação" vão junto; dali em diante ficam |
| 7 | Conflito de cadastro | Vale quem cadastrou primeiro; o outro pede transferência ao admin |
| 8 | Kanban | Só para prospects, como alternância com a lista |
| 9 | Contato no portal | Mostrar o responsável ao parceiro |
| 10 | Alertas | No módulo Parceiros, fora da Minha Mesa |
