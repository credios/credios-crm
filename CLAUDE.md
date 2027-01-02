# CRM Credios — Briefing Técnico para Construção com Claude Code

> Este documento é o **único contrato** entre o owner (Gabriel Marinho Meirelles) e o agente de codificação (Claude Code). Toda decisão que não estiver aqui deve ser perguntada antes de implementada. Toda decisão que estiver aqui é vinculante e não deve ser "melhorada" sem confirmação.

> **Stack alvo:** Next.js 16 (App Router) + TypeScript + Tailwind + shadcn/ui + Supabase (Postgres + Auth + Storage) + Vercel. Domínio: `crm.credios.com.br`.

---

## 1. Contexto de negócio

A **Credios** é uma consultoria de crédito imobiliário e correspondente bancário com sede em Blumenau/SC, atuando há 7+ anos no segmento de Crédito com Garantia de Imóvel (CGI / home equity) e Financiamento Imobiliário. Originou mais de R$ 150M em crédito para 500+ clientes, com taxa de aprovação de 90%.

Hoje, o CRM da empresa vive em uma database do Notion ("CRM de Leads"). Essa solução não escala — falta autenticação granular, relatórios, automação de roteamento, e sobretudo confiança para parceiros externos submeterem operações. Esse projeto substitui o CRM do Notion por um sistema próprio, multi-usuário, com auth, pipeline visual, e relatórios.

**Foco do MVP:** apenas o produto **Crédito com Garantia de Imóvel (CGI)**. Outros produtos (financiamento imobiliário, consórcio) ficam fora do MVP e entram em versões futuras.

**Expansão multiproduto (decisão do owner, 2026-10-13):** a Credios passa a originar também **Crédito para Condomínios** e vai operar, em paralelo à intermediação, uma carteira própria via fundo. O CRM ganha um segundo perfil de cliente (condomínio) e absorve o sistema de parceiros. Escopo, fases e decisões em aberto: §14.

**Usuários:** 2 hoje (Gabriel + Rodrigo), expectativa de 8-10 nos próximos 12 meses.

---

## 2. Princípios de design e não-negociáveis

1. **Lean, funcional e calmo.** A direção visual é "extrato, não vitrine" (§18 e `docs/DESIGN.md`): uma fonte, página branca, cor só onde informa, componentes de página compartilhados. Performance e correção sobre estética.
2. **Mobile-friendly mas não mobile-first.** Os usuários trabalham primariamente em desktop. Mobile precisa funcionar bem para consultas e atualizações rápidas, mas o fluxo principal é desktop.
3. **Português brasileiro em toda a UI.** Sem strings em inglês visíveis ao usuário, exceto nomes técnicos consagrados (ex.: "WhatsApp", "GCLID").
4. **LGPD desde o início.** Dados sensíveis (CPF, renda) acessíveis apenas a usuários autorizados. Logs de auditoria de quem viu o quê.
5. **Não inventar features.** Se não está neste documento, **perguntar antes de implementar**. Especialmente: integração com bancos, OCR de documentos, IA generativa para sugestões — nada disso entra no MVP.
6. **Idempotência nas integrações.** Webhook do site pode retentar — sistema não pode duplicar leads pelo mesmo evento.
7. **Configurabilidade pelo Admin via UI.** Regras de roteamento, templates de mensagem, opções de status — Admin edita pela interface, sem mexer em código.

---

## 3. Stack técnico vinculante

| Camada | Tecnologia | Versão alvo |
|---|---|---|
| Framework | Next.js (App Router) | 16.x |
| Linguagem | TypeScript | 5.x (strict mode) |
| Estilização | Tailwind CSS | 4.x |
| Componentes UI | shadcn/ui | latest |
| Banco de dados | Postgres via Supabase | latest |
| Autenticação | Supabase Auth (Google OAuth + email/senha) | latest |
| 2FA | Supabase MFA TOTP | latest |
| Storage de arquivos | Supabase Storage (v2 — uploads de documentos) | latest |
| ORM/Query builder | Drizzle ORM | latest |
| Validação | Zod | latest |
| Forms | React Hook Form + Zod | latest |
| Tabelas | TanStack Table v8 | latest |
| Kanban | dnd-kit (drag-and-drop) | latest |
| Notificações in-app | Sonner (toast) + Supabase Realtime para updates ao vivo | latest |
| Notificações email | Resend (já em uso pela Credios) | latest |
| Deploy | Vercel | — |
| Repositório | GitHub privado, separado do site da Credios | — |

**Justificativa de escolhas:**
- **Supabase** sobre Firebase/outros: Postgres real, RLS (Row Level Security) é fundamental para o modelo de permissão, free tier generoso, fácil deploy.
- **Drizzle** sobre Prisma: melhor TypeScript, mais leve, mais transparente. Claude Code lida bem com ambos, mas Drizzle tem migrations mais previsíveis.
- **shadcn/ui**: padrão da indústria, copy-paste components que ficam no repositório (sem dependência externa de versão), totalmente customizável.

---

## 4. Modelo de dados (schema)

### 4.1 Tabelas principais

```sql
-- Usuários (extensão da auth.users do Supabase)
users (
  id UUID PRIMARY KEY REFERENCES auth.users(id),
  nome TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  perfil TEXT NOT NULL CHECK (perfil IN ('admin', 'gerente', 'consultor', 'marketing')),
  ativo BOOLEAN NOT NULL DEFAULT true,
  whatsapp TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)

-- Lead = pessoa física com solicitação de crédito
leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- Dados pessoais
  nome TEXT NOT NULL,
  cpf TEXT, -- formato: 000.000.000-00 ou null se ainda não informado
  estado_civil TEXT, -- 'Solteiro(a)', 'Casado(a)', 'Divorciado(a)', 'Viúvo(a)', 'União Estável'
  ocupacao TEXT, -- 'CLT', 'Autônomo', 'Empresário', 'Servidor Público', 'Aposentado', 'Outro'
  renda_mensal_centavos BIGINT, -- valores em centavos para evitar problemas de float
  whatsapp TEXT, -- formato E.164: +5561999098289
  email TEXT,
  cidade TEXT,
  estado TEXT, -- UF de 2 letras

  -- Dados da operação
  produto TEXT NOT NULL DEFAULT 'CGI', -- no MVP só CGI; futuro: 'CGI', 'Financiamento', 'Condomínio'
  objetivo_credito TEXT, -- 'Quitar Dívidas', 'Capital de Giro', 'Investimento', 'Reforma', 'Outro'
  tipo_imovel TEXT, -- 'Casa', 'Apartamento', 'Comercial', 'Terreno', 'Rural'
  situacao_imovel TEXT, -- 'Quitado', 'Financiado', 'Em Inventário', 'Outro'
  tipo_pessoa TEXT, -- 'Pessoa Física', 'Pessoa Jurídica'
  valor_imovel_centavos BIGINT,
  valor_credito_centavos BIGINT,

  -- Pipeline
  status TEXT NOT NULL DEFAULT 'novo' CHECK (status IN (
    'novo', 'conversa_inicial', 'aguardando_resposta', 'aguardando_documentacao',
    'documentacao_enviada', 'em_negociacao', 'fechado', 'perdido', 'sem_resposta', 'desqualificado'
  )),
  motivo_desqualificacao TEXT, -- preenchido quando status = 'desqualificado' ou 'perdido'

  -- Atribuição
  consultor_id UUID REFERENCES users(id),
  atribuido_em TIMESTAMPTZ,
  atribuido_por UUID REFERENCES users(id), -- pode ser sistema (regra) ou admin

  -- Tracking de origem
  origem TEXT, -- 'Google', 'Instagram', 'Facebook', 'YouTube', 'Orgânico', 'Indicação', 'LinkedIn', 'ChatGPT', 'Condomínio', 'Manual'
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  utm_term TEXT,
  utm_content TEXT,
  gclid TEXT,
  rede TEXT, -- 'Google Search', 'Search Partners', 'Display', 'YouTube'
  dispositivo TEXT, -- 'Mobile', 'Desktop', 'Tablet'
  palavra_chave TEXT,
  grupo_anuncios TEXT,
  criativo TEXT,
  tipo_correspondencia TEXT, -- 'Exata', 'Frase', 'Ampla'
  referrer TEXT,
  pagina_entrada TEXT, -- URL com path completo

  -- Dados de fechamento (preenchidos quando status = 'fechado')
  banco_aprovador TEXT,
  valor_liberado_centavos BIGINT,
  comissao_centavos BIGINT,
  data_fechamento DATE,

  -- Auditoria
  raw_payload JSONB, -- payload bruto recebido do webhook, para debug
  ultimo_contato TIMESTAMPTZ,
  esfriando BOOLEAN GENERATED ALWAYS AS (
    ultimo_contato IS NOT NULL AND ultimo_contato < NOW() - INTERVAL '3 days'
  ) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID REFERENCES users(id) -- null se vier de webhook automático
)

CREATE INDEX idx_leads_status ON leads(status);
CREATE INDEX idx_leads_consultor ON leads(consultor_id);
CREATE INDEX idx_leads_origem ON leads(origem);
CREATE INDEX idx_leads_criado ON leads(created_at DESC);
CREATE INDEX idx_leads_cpf ON leads(cpf) WHERE cpf IS NOT NULL;

-- Timeline de interações
interacoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  autor_id UUID REFERENCES users(id), -- null se for evento de sistema
  tipo TEXT NOT NULL CHECK (tipo IN (
    'ligacao', 'whatsapp_enviado', 'whatsapp_recebido', 'email', 'reuniao',
    'anotacao', 'mudanca_status', 'mudanca_atribuicao', 'documento_recebido', 'evento_sistema'
  )),
  conteudo TEXT, -- texto livre
  metadata JSONB, -- ex: {"de_status": "novo", "para_status": "conversa_inicial"}
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
)

CREATE INDEX idx_interacoes_lead ON interacoes(lead_id, criado_em DESC);

-- Regras de roteamento configuráveis pelo Admin
regras_roteamento (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  ativa BOOLEAN NOT NULL DEFAULT true,
  prioridade INTEGER NOT NULL DEFAULT 0, -- regras com maior prioridade aplicam primeiro
  -- Condições (todas precisam bater para a regra acionar)
  condicoes JSONB NOT NULL,
  -- Ex.: {"valor_credito_min": 50000000, "estado_in": ["SC", "PR"], "origem_in": ["YouTube"]}
  -- Ação
  acao TEXT NOT NULL CHECK (acao IN ('atribuir_usuario', 'round_robin_grupo', 'pool_nao_atribuido')),
  parametros JSONB, -- {"usuario_id": "..."} ou {"grupo_usuarios": [...]}
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)

-- Estado do round-robin (para distribuição justa)
round_robin_estado (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  regra_id UUID REFERENCES regras_roteamento(id),
  ultimo_usuario_id UUID REFERENCES users(id),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
)

-- Playbook de mensagens (templates editáveis pelo Admin)
mensagens_template (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL, -- ex: "Mensagem de boas-vindas"
  ordem INTEGER NOT NULL DEFAULT 0,
  status_aplicavel TEXT[], -- ex: ['novo'] - quando aparece como sugerida
  conteudo TEXT NOT NULL, -- com variáveis: {{nome}}, {{valor_credito}}, {{primeiro_nome}}
  ativa BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)

-- Possíveis duplicidades de CPF (pendentes de revisão manual)
duplicidades_pendentes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  novo_lead_id UUID NOT NULL REFERENCES leads(id),
  lead_existente_id UUID NOT NULL REFERENCES leads(id),
  cpf TEXT NOT NULL,
  resolvido_em TIMESTAMPTZ,
  resolvido_por UUID REFERENCES users(id),
  resolucao TEXT, -- 'merge', 'manter_separado', 'descartar'
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
)

-- SLA tracking
sla_alertas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id UUID NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL CHECK (tipo IN ('primeiro_contato_atrasado', 'lead_esfriando')),
  disparado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolvido_em TIMESTAMPTZ
)

-- Audit log (LGPD)
audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id UUID REFERENCES users(id),
  acao TEXT NOT NULL, -- 'lead_visualizado', 'lead_editado', 'lead_atribuido', 'usuario_criado', etc.
  recurso_tipo TEXT, -- 'lead', 'usuario', 'regra', etc.
  recurso_id UUID,
  metadata JSONB,
  ip TEXT,
  user_agent TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
)

CREATE INDEX idx_audit_usuario ON audit_log(usuario_id, criado_em DESC);
CREATE INDEX idx_audit_recurso ON audit_log(recurso_tipo, recurso_id, criado_em DESC);
```

### 4.2 Row Level Security (RLS)

Todas as tabelas com dados sensíveis devem ter RLS habilitada. Políticas mínimas:

```sql
-- leads: Admin e Gerente veem tudo. Consultor vê só os atribuídos a ele.
-- Marketing vê todos os leads mas com colunas mascaradas (CPF, renda).
-- Implementar via views separadas + grant.

-- interacoes: mesmas regras de leads (consultor só vê interações dos leads dele).

-- audit_log: só admin vê.
```

### 4.3 Migrations e seeds

- Usar Drizzle Kit para migrations versionadas em `/db/migrations`.
- Seed inicial deve incluir:
  - 1 usuário Admin: Gabriel Marinho Meirelles (`gabriel@credios.com.br`)
  - 1 usuário Consultor: Rodrigo (`rodrigo@credios.com.br`)
  - 5 mensagens de template padrão conforme §6.7

---

## 5. Modelo de permissões

| Perfil | Ver leads | Editar leads | Atribuir leads | Ver dados financeiros (renda, valor) | Ver CPF | Configurar regras | Gerenciar usuários | Ver audit log |
|---|---|---|---|---|---|---|---|---|
| **admin** | Todos | Todos | Sim | Sim | Sim | Sim | Sim | Sim |
| **gerente** | Todos | Todos | Sim | Sim | Sim | Não | Não | Não |
| **consultor** | Só atribuídos | Só atribuídos (campos limitados) | Não | Sim (dos seus) | Sim (dos seus) | Não | Não | Não |
| **marketing** | Todos | Não | Não | Sim | Sim | Não | Não | Não |

**Mascaramento para perfil Marketing:** revogado em 2026-08-11 por decisão do
owner. Marketing precisa de score QUOD, renda declarada e cadastro PF do bureau
pra medir qualidade de lead por campanha — sem isso não dá pra saber se a
campanha traz gente que passa na política de crédito. CPF, WhatsApp, e-mail e
renda saem em claro, como para os demais perfis. Marketing **vê** o score mas
não dispara consulta (é paga; só admin executa). Continuam fora do alcance dele
as telas operacionais: timeline de interações, conversa do WhatsApp, documentos,
negociação bancária e geração de proposta.

**Visibilidade de receita (vale pra todos os perfis):**
- `comissao_centavos`: **admin only** — spread por banco é receita confidencial.
- `banco_aprovador` e `valor_liberado_centavos`: admin e marketing (marketing
  atribui ticket fechado à campanha de origem). Gerente e consultor não veem.
- `raw_payload` (JSON bruto do webhook, campo de debug): admin only.

Implementação em `src/lib/auth/mascaramento.ts`.

---

## 6. Funcionalidades do MVP

### 6.1 Autenticação

- Login com **Google SSO** (preferencial, dado o Google Workspace da Credios) + **email/senha** como fallback.
- **2FA via TOTP obrigatório** para perfil Admin. Opcional para os demais perfis.
- Sessão persistente com refresh tokens. Logout manual.
- Recuperação de senha por email (Resend).
- Tela de primeiro login: usuário define nome de exibição e configura 2FA se Admin.

### 6.2 Ingestão de leads

**Endpoint público de webhook:**
```
POST /api/webhooks/lead
Headers: x-webhook-secret: <SECRET>
Body: JSON conforme spec abaixo
```

O endpoint recebe o payload do formulário Wizard do site da Credios (que hoje envia para Notion API). O CRM substitui esse destino: o site passa a enviar para `https://crm.credios.com.br/api/webhooks/lead`.

**Payload esperado** (compatível com o que já existe hoje, conforme observado em leads do Notion):

```typescript
{
  // Dados pessoais
  nome: string,
  cpf?: string,
  estado_civil?: 'Solteiro(a)' | 'Casado(a)' | 'Divorciado(a)' | 'Viúvo(a)' | 'União Estável',
  ocupacao?: string,
  renda_mensal?: number, // em reais
  whatsapp: string, // formato E.164 ou outro — sistema normaliza
  email?: string,
  cidade?: string,
  estado?: string, // UF

  // Operação
  produto?: 'CGI', // default
  objetivo_credito?: string,
  tipo_imovel?: string,
  situacao_imovel?: string,
  tipo_pessoa?: 'Pessoa Física' | 'Pessoa Jurídica',
  valor_imovel?: number,
  valor_credito?: number,

  // Tracking
  origem?: string,
  utm_source?: string,
  utm_medium?: string,
  utm_campaign?: string,
  utm_term?: string,
  utm_content?: string,
  gclid?: string,
  rede?: string,
  dispositivo?: string,
  palavra_chave?: string,
  grupo_anuncios?: string,
  criativo?: string,
  tipo_correspondencia?: string,
  referrer?: string,
  pagina_entrada?: string,
}
```

**Fluxo de processamento:**
1. Validar com Zod. Se inválido, retornar 400 com detalhes.
2. Validar header de secret. Se ausente/errado, retornar 401.
3. Verificar idempotência: hash do payload + timestamp da janela de 60s. Se já processado, retornar 200 com `{duplicate: true}`.
4. **Verificar duplicidade por CPF**: se CPF informado e existe lead anterior com mesmo CPF, **criar o lead novo normalmente** mas registrar entrada em `duplicidades_pendentes` para revisão. Não bloquear, apenas alertar Admin via badge na tela.
5. Salvar payload bruto em `leads.raw_payload`.
6. Aplicar regras de roteamento (ver §6.4).
7. Disparar notificação para o consultor atribuído (e Admin) via toast in-app + email se fora do horário comercial.
8. Retornar 201 com `{lead_id}`.

**Importante:** o endpoint deve ser idempotente e tolerante a retries.

### 6.3 Ingestão manual

Botão "Novo Lead" na interface, disponível para Admin, Gerente e Consultor. Form com mesmos campos do payload, validação Zod no client e server. Origem default = 'Manual'. Atribuição padrão = usuário criador (mas pode escolher outro).

### 6.4 Regras de roteamento

**Comportamento default no MVP:** todos os leads ficam em "pool não-atribuído" até o Admin atribuir manualmente. Isso replica o comportamento atual do Notion (aba "NOVOS").

**Configurável pelo Admin via UI:** lista de regras priorizadas. Cada regra tem condições (todas verdadeiras = aplica) e ação. Tela de configuração em `/configuracoes/roteamento`.

**Tipos de condição suportados no MVP:**
- `valor_credito_min` / `valor_credito_max`
- `valor_imovel_min` / `valor_imovel_max`
- `estado_in` (lista de UFs)
- `origem_in` (lista de origens)
- `tipo_imovel_in`
- `horario_comercial` (boolean: regra só vale em horário comercial)

**Tipos de ação suportados:**
- `atribuir_usuario`: atribui ao usuário X.
- `round_robin_grupo`: distribui em round-robin entre lista de usuários.
- `pool_nao_atribuido`: deixa sem atribuição (caso default).

**Exemplo de regra que o Admin pode criar via UI:**
```
Nome: "Leads alta renda para Gabriel"
Prioridade: 100
Condições: valor_credito_min = 500000
Ação: atribuir_usuario(Gabriel)
```

```
Nome: "Round robin para outros leads"
Prioridade: 10
Condições: (nenhuma)
Ação: round_robin_grupo([Rodrigo, ConsultorB, ConsultorC])
```

Se nenhuma regra ativa bater, lead vai para pool não-atribuído.

### 6.5 Pipeline e visualizações

**Status:** `novo`, `aguardando_resposta`, `reuniao_agendada`, `conversa_inicial`, `aguardando_documentacao`, `documentacao_enviada` (desativado), `aguardando_cadastro`, `em_negociacao`, `fechado`, `perdido`, `sem_resposta`, `desqualificado`.

**Transições de status:** livres no MVP. Exceção: `fechado` é terminal — só Admin pode reabrir (transição inversa). Toda mudança de status registra evento em `interacoes` automaticamente.

**Quando muda para `fechado`:** abrir modal pedindo banco aprovador, valor liberado, comissão, data de fechamento. Esses campos são obrigatórios para concluir a transição.

**Quando muda para `desqualificado` ou `perdido`:** abrir modal pedindo motivo (dropdown):
- imóvel não atende critérios
- renda insuficiente
- localização fora da política
- LTV muito alto
- restrições no nome
- cliente desistiu
- taxa não competitiva
- já fechou com concorrente
- documentação irregular
- outro (campo livre)

#### 6.5.1 Visualização Kanban

- Uma coluna por etapa **em andamento**, com contador de leads e somatório de valor buscado. Fechado, Perdido e Desqualificado aparecem como alvos de soltar enquanto se arrasta (se o filtro Status inclui um encerrado, ele vira coluna normal). Coluna sem lead encolhe.
- Cards mostram: nome, valor buscado formatado, UF e origem, data do último contato, avatar do consultor atribuído, etiqueta de Perfil A e **um só** sinal de atraso.
- Drag-and-drop entre colunas dispara transição de status (com modal quando aplicável).
- Filtros aplicáveis: consultor, origem, faixa de valor, data de criação, dispositivo, estado (UF).

#### 6.5.2 Visualização Lista (tabela)

- Tabela com o primitivo `Table` (linha de 36 px, uma linha por célula, linha inteira clicável). Colunas configuráveis pelo usuário **não existem** (decisão de 30/11/2026: com 3 a 10 usuários não pagam o custo).
- Colunas default: nome, status, valor buscado, telefone (link WhatsApp), origem, consultor, último contato, criado em.
- Ordenação por qualquer coluna.
- Busca textual (nome, email, CPF, telefone).
- Filtros avançados (combinar múltiplos critérios).
- Seleção múltipla com ações em lote (reatribuir, mudar status, exportar CSV).
- Paginação server-side: 50 leads por página.

#### 6.5.3 Visualização Detalhe do Lead

URL: `/leads/[id]`

Layout em duas colunas no desktop:
- **Esquerda (60%):** dados estruturados editáveis em seções: Informações Pessoais, Contato, Imóvel e Crédito, Origem (somente leitura).
- **Direita (40%):** Timeline de interações (cronológica reversa), com input para nova interação no topo.

Header da página: nome do lead, badge de status, valor buscado, botões de ação (mudar status, reatribuir, link WhatsApp `wa.me/{numero}`, copiar email, marcar último contato).

Seção "Mensagens sugeridas": cards com templates do playbook aplicáveis ao status atual. Clicar copia para clipboard com variáveis substituídas (nome, valor, etc.).

### 6.6 Timeline de interações

Tipos de interação registrados:
- **Manual pelo usuário:** ligação, whatsapp_enviado, whatsapp_recebido, email, reuniao, anotacao
- **Automático pelo sistema:** mudanca_status, mudanca_atribuicao, evento_sistema (criação do lead, envio de notificação, alerta de SLA)

Cada interação manual: dropdown de tipo + textarea para conteúdo + botão "Registrar". Adicionar interação atualiza `leads.ultimo_contato`.

Botão "Marcar último contato" no header do lead: cria interação tipo `anotacao` com texto "Último contato registrado" e atualiza timestamp.

### 6.7 Playbook de mensagens

> **Textos e cadências atuais: §22.** Os cinco modelos abaixo são o seed original, de histórico.

Tela `/configuracoes/mensagens` (Admin only):
- Lista de templates editáveis (nome, ordem, status aplicáveis, conteúdo, ativa).
- Preview de variáveis: `{{nome}}`, `{{primeiro_nome}}`, `{{valor_credito}}`, `{{valor_imovel}}`, `{{cidade}}`, `{{estado}}`.
- Botão "Adicionar template", "Editar", "Desativar".

Templates iniciais (seed):
1. **Boas-vindas (status: novo):**
   *"Olá, {{primeiro_nome}}! Aqui é da Credios. Recebemos sua solicitação de crédito de R$ {{valor_credito}} com garantia de imóvel. Em instantes vamos te chamar para entender melhor o caso. ✅"*
2. **Follow-up sem resposta (status: novo, conversa_inicial):**
   *"Oi, {{primeiro_nome}}! Tudo bem? Vi que você estava interessado em crédito com garantia de imóvel. Conseguiu olhar minha mensagem anterior? Posso te ajudar a entender melhor as condições. 🙂"*
3. **Solicitando documentação (status: aguardando_documentacao):**
   *"Olá, {{primeiro_nome}}! Para avançarmos com a análise da sua operação, preciso dos seguintes documentos: matrícula atualizada do imóvel, IPTU, RG/CNH, comprovante de renda dos últimos 3 meses e certidão de estado civil. Pode me enviar por aqui? 📎"*
4. **Após desqualificação:**
   *"Oi, {{primeiro_nome}}, agradeço o contato! Infelizmente, no momento não conseguimos atender o seu caso. Caso a situação mude no futuro, fique à vontade para nos procurar. Abraço!"*
5. **Após fechamento:**
   *"{{primeiro_nome}}, parabéns! Sua operação foi liberada com sucesso. Foi um prazer atender você. Qualquer coisa que precise daqui pra frente, é só chamar. 🤝"*

Admin pode editar todos esses ou criar novos.

### 6.8 SLA e alertas

**Regra de SLA primeiro contato:**
- Horário comercial confirmado: **08:00–18:00 horário de Brasília (BRT/BRST), de segunda a sexta-feira**, exceto feriados nacionais.
- Lead atribuído + status = `novo` + sem interação manual há mais de **30 minutos em horário comercial** → dispara `sla_alertas` tipo `primeiro_contato_atrasado`.
- Alerta visual: badge vermelho no card/linha do lead.
- Notificação: Admin recebe toast in-app + email (Resend).
- Resolução: ao registrar qualquer interação, alerta é resolvido automaticamente.

**Regra de "esfriando":**
- Lead em status ativo (não terminal) sem interação há mais de **3 dias** → flag `esfriando = true` (calculada).
- Aparece com ícone visual nas listagens.

### 6.9 Relatórios e dashboards

Tela `/relatorios` (Admin, Gerente, Marketing — com mascaramento para Marketing):

**Cards de topo (KPIs do mês corrente):**
- Total de leads novos
- Leads em pipeline ativo (R$ em valor buscado)
- Leads fechados no mês (R$ liberado e R$ comissão)
- Taxa de conversão Novo → Fechado (rolling 90 dias)

**Gráficos:**
- Volume de leads por dia/semana/mês, segmentado por origem (linha + área empilhada).
- Funil de conversão: quantidade em cada status (gráfico de funil ou barras).
- Tempo médio em cada status (barras horizontais).
- Performance por consultor: leads atribuídos, taxa de fechamento, tempo médio de SLA. (não disponível para perfil Marketing)
- Pipeline ativo por status: R$ em valor buscado por status.
- Receita realizada (comissão) por mês — últimos 12 meses. (não disponível para perfil Marketing)

**Auditoria Google Ads (replicar views existentes do Notion):**
- Seção dedicada com filtros pré-aplicados: leads de origem Google nos últimos 90 dias, segmentados por status.
- Colunas: nome, status, valor buscado, campanha, palavra-chave, GCLID, mídia, criado em, último contato.
- Botão "Exportar CSV" para alimentar análise externa em Looker Studio.

**Filtros globais nos relatórios:** período (últimos 7d, 30d, 90d, mês atual, trimestre, ano, custom), origem, consultor.

### 6.10 Gestão de usuários

Tela `/configuracoes/usuarios` (Admin only):
- Lista de usuários com nome, email, perfil, ativo.
- Botão "Convidar usuário": informa email + perfil. Sistema envia email de convite via Supabase Auth + Resend.
- Editar usuário: mudar perfil, desativar (não excluir — manter histórico).
- Reset de 2FA do usuário (Admin pode forçar reset se usuário perdeu acesso).

### 6.11 Audit log

Tela `/audit` (Admin only):
- Visualização do log de ações com filtros: usuário, ação, recurso, período.
- Eventos registrados: login, logout, lead_visualizado, lead_editado, lead_atribuido, lead_status_mudou, lead_criado, lead_excluido (não há exclusão real, mas se ação semelhante), usuario_criado, usuario_editado, regra_criada, regra_editada.
- Retenção: 12 meses no banco; após isso, exportação automática para storage (não no MVP — só registrar a intenção).

---

## 7. Fora do escopo do MVP (v2 ou depois)

**Explicitamente excluídos:**
- Upload e gestão de documentos do lead com OCR.
- Integração WhatsApp Business API (Kommo).
- Conversões offline para Google Ads (server-side tracking).
- ~~Sistema de parceiros externos (portal de submissão).~~ Entrou em escopo — ver §14.
- Motor de pré-qualificação proprietário (Peak Score-like).
- Integrações com bancos parceiros.
- Outros produtos além do CGI e do condomínio (ex.: financiamento imobiliário). Condomínio entrou em escopo — ver §14.
- App mobile nativo.
- Notificações push/SMS.
- Importação de dados do Notion atual.

**Importante:** o schema de banco deve ser projetado para acomodar essas features futuras sem refactoring grande. Especificamente:
- Coluna `produto` em leads já permite múltiplos produtos.
- Tabelas de `interacoes` e `audit_log` já comportam novos tipos.
- Estrutura de regras_roteamento já é flexível para evoluir.

---

## 8. Estrutura de pastas

```
crm-credios/
├── .claude/
│   └── CLAUDE.md                    # este documento
├── .env.local.example
├── .gitignore
├── README.md
├── package.json
├── tsconfig.json
├── next.config.ts
├── tailwind.config.ts
├── drizzle.config.ts
├── components.json                  # shadcn/ui config
├── public/
├── db/
│   ├── schema.ts                    # Drizzle schema (todas as tabelas)
│   ├── migrations/                  # migrations versionadas
│   └── seed.ts
├── src/
│   ├── app/
│   │   ├── (auth)/
│   │   │   ├── login/page.tsx
│   │   │   ├── recuperar-senha/page.tsx
│   │   │   └── primeiro-acesso/page.tsx
│   │   ├── (app)/
│   │   │   ├── layout.tsx           # layout autenticado com sidebar
│   │   │   ├── leads/
│   │   │   │   ├── page.tsx         # lista (default)
│   │   │   │   ├── kanban/page.tsx  # kanban
│   │   │   │   ├── novo/page.tsx    # form de criar lead manual
│   │   │   │   └── [id]/page.tsx    # detalhe
│   │   │   ├── relatorios/
│   │   │   │   ├── page.tsx         # dashboard principal
│   │   │   │   └── google-ads/page.tsx
│   │   │   ├── configuracoes/
│   │   │   │   ├── page.tsx
│   │   │   │   ├── usuarios/page.tsx
│   │   │   │   ├── roteamento/page.tsx
│   │   │   │   └── mensagens/page.tsx
│   │   │   ├── audit/page.tsx
│   │   │   └── perfil/page.tsx
│   │   ├── api/
│   │   │   ├── webhooks/
│   │   │   │   └── lead/route.ts    # POST público
│   │   │   ├── leads/
│   │   │   │   ├── route.ts         # GET (list) + POST (create)
│   │   │   │   └── [id]/
│   │   │   │       ├── route.ts     # GET + PATCH + DELETE
│   │   │   │       ├── status/route.ts
│   │   │   │       ├── atribuicao/route.ts
│   │   │   │       └── interacoes/route.ts
│   │   │   ├── relatorios/
│   │   │   │   └── ...
│   │   │   ├── configuracoes/
│   │   │   │   └── ...
│   │   │   └── cron/
│   │   │       └── sla-check/route.ts  # Vercel Cron a cada 5 min
│   │   ├── layout.tsx               # root
│   │   └── page.tsx                 # landing/redirect
│   ├── components/
│   │   ├── ui/                      # shadcn copy-paste
│   │   ├── leads/
│   │   │   ├── lead-card.tsx
│   │   │   ├── lead-table.tsx
│   │   │   ├── lead-kanban.tsx
│   │   │   ├── lead-detail.tsx
│   │   │   ├── lead-form.tsx
│   │   │   ├── lead-timeline.tsx
│   │   │   ├── status-badge.tsx
│   │   │   └── filters.tsx
│   │   ├── relatorios/
│   │   ├── shared/
│   │   │   ├── sidebar.tsx
│   │   │   ├── header.tsx
│   │   │   └── ...
│   │   └── ...
│   ├── lib/
│   │   ├── supabase/
│   │   │   ├── client.ts            # client-side
│   │   │   ├── server.ts            # server-side com cookies
│   │   │   └── middleware.ts        # auth middleware
│   │   ├── auth/
│   │   │   ├── permissions.ts       # checkPermission(user, action, resource)
│   │   │   └── mascaramento.ts      # função para mascarar dados Marketing
│   │   ├── routing/
│   │   │   ├── engine.ts            # avalia regras_roteamento e atribui lead
│   │   │   └── round-robin.ts
│   │   ├── notifications/
│   │   │   ├── email.ts             # Resend
│   │   │   └── toast.ts
│   │   ├── validators/
│   │   │   ├── lead.ts              # zod schemas
│   │   │   └── webhook.ts
│   │   ├── formatters/
│   │   │   ├── currency.ts          # R$ formatting
│   │   │   ├── phone.ts             # E.164 ↔ display
│   │   │   ├── cpf.ts               # mask + validar
│   │   │   └── data.ts              # datas em pt-BR
│   │   ├── audit.ts                 # logAction(user, action, resource, ...)
│   │   └── constants.ts             # status, origens, etc.
│   ├── types/
│   │   └── ...
│   └── middleware.ts                # Next.js middleware (auth)
└── tests/
    ├── webhook.test.ts
    ├── routing-engine.test.ts
    ├── permissions.test.ts
    └── ...
```

---

## 9. Variáveis de ambiente

```bash
# Supabase
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

# Webhook
WEBHOOK_SECRET=

# Email (Resend)
RESEND_API_KEY=
EMAIL_FROM=crm@credios.com.br
EMAIL_REPLY_TO=gabriel@credios.com.br

# Google OAuth (configurado dentro do Supabase Auth, mas pode precisar de client_id/secret no projeto)
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# Outros
NEXT_PUBLIC_APP_URL=https://crm.credios.com.br
NODE_ENV=production
```

---

## 10. Considerações de segurança

- **HTTPS obrigatório.** Todos os endpoints atrás de TLS (Vercel garante).
- **CORS:** o webhook aceita apenas requisições com header `x-webhook-secret` correto. Demais endpoints da API só aceitam o domínio próprio + localhost dev.
- **Rate limiting:** webhook limitado a 60 req/min por IP. Demais endpoints: 600 req/min por usuário.
- **Sanitização de input:** Zod em toda entrada. Saneamento de HTML em campos de texto livre (anotações, mensagens) com DOMPurify se exibido renderizado.
- **CPF e renda:** considerados PII sensível. Acessos logados em audit_log. Mascarados para perfil Marketing.
- **Sessions:** cookies HttpOnly + Secure + SameSite=Lax. Refresh token rotativo.
- **2FA TOTP** obrigatório para Admin via Supabase MFA.
- **Backup:** Supabase faz backup diário no plano Pro. Considerar export semanal manual nos primeiros meses (script `pnpm db:backup`).

---

## 11. Plano de testes

**Testes unitários** (Vitest):
- Validators Zod (lead, webhook payload).
- Engine de roteamento (regras + round-robin).
- Funções de mascaramento de dados.
- Formatters (CPF, telefone, moeda).
- Verificação de permissões.

**Testes de integração** (Vitest + Supabase local):
- Fluxo de webhook: payload válido → lead criado → atribuição correta → interação de criação registrada.
- Fluxo de mudança de status com modal de fechamento.
- Fluxo de detecção de duplicidade por CPF.
- RLS: usuário consultor não consegue ver leads de outros.

**Testes E2E** (Playwright — opcional para MVP, recomendado para v2):
- Login → criar lead → mover no kanban → registrar interação → fechar.

---

## 12. Critérios de aceitação do MVP

O MVP é considerado pronto quando todos abaixo são verdadeiros:

1. ✅ Webhook em produção recebe payload do site da Credios e cria leads corretamente.
2. ✅ 2 usuários (Gabriel + Rodrigo) conseguem fazer login com Google SSO.
3. ✅ Gabriel tem 2FA ativado e funcionando.
4. ✅ Lead criado é atribuído conforme regras configuradas (ou cai no pool default).
5. ✅ Visualização Kanban funciona com drag-and-drop entre colunas, disparando modal quando aplicável (fechamento, desqualificação).
6. ✅ Visualização Lista com filtros e busca textual funciona.
7. ✅ Detalhe do lead permite editar dados, registrar interações, mudar status, reatribuir, copiar mensagens do playbook.
8. ✅ Alerta de SLA de 30 min em horário comercial dispara corretamente.
9. ✅ Dashboard de relatórios mostra os KPIs e gráficos especificados.
10. ✅ Auditoria Google Ads replica fielmente o que existe no Notion atual.
11. ✅ Audit log registra ações sensíveis.
12. ✅ Gabriel consegue criar uma regra de roteamento via UI sem mexer em código.
13. ✅ Gabriel consegue editar templates de mensagem via UI.
14. ✅ RLS testada e funcional (consultor não vê leads de outros).
15. ✅ Visibilidade por perfil testada (comissão admin-only; banco/valor liberado só admin e marketing) — ver §5.
16. ✅ Deploy em `crm.credios.com.br` com HTTPS funcionando.

---

## 13. Próximos passos após MVP (roadmap v2)

Documentado aqui apenas para garantir que o schema seja projetado com expansão em mente. **Não implementar no MVP.**

1. **Upload de documentos** (Supabase Storage), com tipos: matrícula, IPTU, RG, comprovante renda, IR, certidão.
2. **Sistema de parceiros externos** (corretores, consultores de investimento, imobiliárias) com login próprio, submissão de leads via formulário, dashboard de comissões.
3. **Integração WhatsApp Business API** via Kommo ou direta.
4. **Server-side tracking** para Google Ads (offline conversions API).
5. **Motor de pré-qualificação proprietário** com regras determinísticas baseadas na política de crédito interna.
6. **Outros produtos:** financiamento imobiliário, crédito condomínio.
7. **Importação histórica** dos dados do Notion atual (se necessário).

---

## 14. Multiproduto e parceiros (em andamento desde 2026-10-13)

**Produtos:** `leads.produto` ∈ `CGI` | `CONDOMINIO` | `FINANCIAMENTO` (CHECK na migration 0048; fonte única em `src/lib/produtos.ts`). `FINANCIAMENTO` é aceito só porque o portal de parceiros já o envia — não tem fluxo próprio.

**Regra central:** as automações do funil de pessoa física — Heloísa (proativo e respostas), score/cadastro PF, agenda pública, portal de documentos, proposta em faixa e conversões de mídia (Google Ads/CAPI) — rodam **somente para CGI** (`ehCgi`). Toda automação nova precisa decidir explicitamente para quais produtos vale.

**Arquitetura acordada:**
1. Condomínio fica na tabela `leads` + tabela-irmã 1:1 `lead_condominio` (não é entidade separada).
2. Mesmo conjunto de status para os dois produtos; Kanban/Lista/Relatórios filtram por produto. Assembleia entra como campos, não como status.
3. Parceiro é identidade separada dos funcionários (nunca uma linha em `users`); portal servido pelo mesmo app em `parceiros.credios.com.br`.
4. O repositório `credios-parceiros` é portado para cá e desligado ao final.

**Fases:**
- **Fase 1 — produto como dimensão** (em produção desde 2026-10-13): CHECK de produto, bloqueio das automações de CGI, condição `produto_in` no roteamento, filtro de produto em Lista/Kanban/Relatórios.
- **Fase 2 — perfil condomínio** (em produção desde 2026-10-13): `lead_condominio` 1:1 (CNPJ, endereço, síndico, administradora, unidades, arrecadação, inadimplência em pontos-base, fundo de reserva, prazo, assembleia), `leads.parceiro_id` (FK), formulário em `/leads/novo?produto=CONDOMINIO`, cartões próprios no detalhe, duplicidade por CNPJ, bloco `condominio` no webhook, templates de mensagem por produto (`mensagens_template.produto`, variável `{{sindico}}`). Em `leads`: `nome` = nome do condomínio, `whatsapp`/`email` = contato do síndico, `objetivo_credito` = finalidade (`src/lib/condominio/constants.ts`).
- **Fase 3 — gestão de parceiros** (em produção desde 2026-10-13): cadastro de parceiro só por admin; `parceiros.produtos_habilitados` (lead só aceita parceiro habilitado no produto), `pix_chave`, `comissao_padrao_bps` opcional; `parceiro_comissoes` — uma comissão por operação, caso a caso (valor direto ou base × percentual), status prevista → a_pagar → paga | cancelada, leitura e escrita só admin; ficha do parceiro com Gestão comercial, Indicações e Comissões. Consultor segue vendo e atendendo os parceiros dele, sem PIX nem comissões.
- **Fase 4 — portal do parceiro dentro do CRM**, em sub-fases:
  - **4a/4b — login e área do parceiro** (em produção desde 2026-10-13): rotas em `/portal-parceiro/*` e `/api/portal-parceiro/*`, lógica em `src/lib/portal-parceiro/`. Identidade própria (`parceiro_usuarios`, `parceiro_sessoes`) — **parceiro nunca é linha em `users` nem em `auth.users`**; senha em scrypt; sessão por cookie opaco `cp_sessao` com hash no banco (revogável); convite e redefinição por token de uso único; bloqueio de 15 min após 5 falhas. Admin libera/suspende o acesso na ficha do parceiro (`parceiros.portal_acesso`). O parceiro indica cliente (CGI com pré-qualificação; condomínio com CNPJ/síndico/finalidade) só nos produtos habilitados, acompanha por etapas públicas (`status.ts` — nunca expor status interno, consultor, banco ou anotações) e vê as próprias comissões. Toda leitura filtra por `parceiro_id` da sessão.
  - **4c — contrato de parceria** (em produção desde 2026-10-13; no máximo um contrato pendente por parceiro — índice único da 0054): `src/lib/portal-parceiro/contrato/`. Modelo **v3** (`modelo.ts`) cobre CGI e condomínio — CGI: percentual do parceiro (padrão 3%) sobre o líquido, pago em até 10 dias úteis da liberação; condomínio: **3% fixo** sobre o líquido liberado, pago em até **10 dias corridos da assinatura do contrato de crédito** (decisão do owner). Nunca editar o texto de uma versão já assinada: mudou cláusula → nova constante + novo `VERSAO_MODELO`. Fluxo: parceiro logado lê → código de 6 dígitos por e-mail → assina (acesso liberado, parceiro vira `ativo`) → admin contra-assina na ficha → PDF final com manifesto de auditoria. A área do parceiro exige contrato assinado; quem está habilitado em condomínio com contrato anterior à v3 precisa assinar a v3. Verificação pública em `/portal-parceiro/verificar/[codigo]`. Termos de uso e aviso de privacidade do portal em `/portal-parceiro/termos` e `/privacidade` — **textos redigidos pelo Claude, sem revisão de advogado**.
  - **4d — migração dos dados do portal antigo** (EXECUTADA em 2026-10-13): `scripts/migrar-portal-parceiros.mts` copiou 17 contratos assinados (v1/v2) com 216 eventos de auditoria; conferência independente depois: os 17 batem com o portal antigo em SHA-256 dos dois PDFs, tamanho, datas e nº de eventos. O script é idempotente (pula `legado_id` já migrado) — rodar de novo na virada pega contrato assinado no portal antigo depois desta data. Senhas não migram; dados bancários de 2 parceiros não migram (o CRM guarda só a chave PIX).
- **Simulação de condomínio no portal** (2026-10-20, migration 0058): parceiro habilitado em CONDOMINIO gera em `/portal-parceiro/simulacoes` um PDF com o nome dele, condomínio, CNPJ, valor e, opcional, unidades/finalidade. Taxa **por prazo**, validade e faixa de valor são do admin em `/configuracoes/simulacao-condominio`, e desde 28/12/2026 são as mesmas do link do síndico (§24, §25), com a mesma conta e a escolha da primeira parcela em 30, 60 ou 90 dias. **Sem IOF** desde 28/12/2026 (§24): o CET é a própria taxa; IOF que tenha ficado na configuração salva é ignorado. Cada simulação fica em `parceiro_simulacoes` com as taxas congeladas (`parametros`); "Indicar" pré-preenche a indicação. Gera evento no Histórico da ficha do parceiro.
- **Simulação do fundo** (2026-10-28, sem migration): botão "Simulação do fundo" no cabeçalho do lead (CGI e condomínio; todos os perfis menos marketing). Quem gera informa valor, taxa pré-fixada ou IPCA + juros, 1 a 10 prazos (máx. **90 meses**, teto do fundo) com a taxa de cada um e IOF. O diálogo abre com **6, 12, 18, 24, 36, 48 e 60 meses a 2,3% a.m.** (editáveis, `PRAZOS_PADRAO_SIMULACAO_FUNDO`/`TAXA_PADRAO_SIMULACAO_FUNDO_AM`). IOF é uma caixinha "Adicionar IOF" (0,38% + 0,0082% a.d. para PF e PJ: Decreto 6.306, art. 7º, § 15, redação do 12.499/2025); desmarcada = sem IOF, para nota comercial (algumas PJ). **Condomínio nunca tem IOF** (§24): a caixinha nem aparece e o servidor ignora o que vier no pedido. Tabela Price com IOF financiado, CET por TIR, validade fixa de 30 dias; no IPCA + a conta usa a taxa real sem projetar inflação (parcelas em valores de hoje, como na proposta em faixa) e o PDF avisa da correção. PDF de **CGI** com a marca **Musashi Capital** (kit de marca v1.0: assinatura horizontal Índigo, Shippori Mincho + Inter em `assets/fundo/`, TTF convertido do woff2 do kit). PDF de **condomínio** sai com a marca **Credios** (logo, azul da proposta em faixa, Inter, código `CR-`) e **nunca cita Musashi, FIDC ou fundo** — o condomínio não sabe quem financia (decisão do owner, 2026-10-29). Lógica em `src/lib/simulador/fundo.ts` e `fundo-pdf.ts`; CNPJ do fundo entra no rodapé quando existir (`MARCA_FUNDO.cnpj`). Cada PDF vira `evento_sistema` (`kind: simulacao_fundo_gerada`, parâmetros completos) na timeline + audit log. O contato impresso é o **número de trabalho** de quem gerou (`quemFala`), nunca o `users.whatsapp`; sem número de trabalho, só o e-mail.
- **Fase 5 — virada** (CONCLUÍDA em 2026-12-04: `parceiros.credios.com.br` movido para o projeto do CRM na Vercel, `PORTAL_PARCEIRO_URL` definido, `PORTAL_WEBHOOK_URL`/`PORTAL_WEBHOOK_SECRET` removidos, migração conferida sem pendências, 11 convites reenviados; projeto `credios-parceiros` e banco antigo ficam até 2027-01-04 e depois são arquivados; o código morto de `notifyPartnerPortal` pode sair depois disso). Histórico dos passos:
  - `src/proxy.ts` + `src/lib/portal-parceiro/host.ts`: no host `parceiros.credios.com.br` só o portal existe — o CRM interno não é alcançável por ele — e os endereços do portal antigo (inclusive `/verificar/[codigo]` impresso nos contratos) redirecionam pro novo.
  - Convite em lote (`/parceiros`, admin): convida quem tem contrato assinado e ainda não tem login.
  - A integração com o portal antigo (`notifyPartnerPortal`, card de handoff) é desligada removendo `PORTAL_WEBHOOK_URL` na Vercel; o código morto sai depois dos 30 dias.
  - **Pendente do owner:** (1) adicionar `parceiros.credios.com.br` ao projeto do CRM na Vercel e remover do projeto antigo; (2) setar `PORTAL_PARCEIRO_URL=https://parceiros.credios.com.br/portal-parceiro`; (3) remover `PORTAL_WEBHOOK_URL` e `PORTAL_WEBHOOK_SECRET`; (4) rodar o script de migração mais uma vez; (5) "Convidar todos"; (6) manter projeto e banco do portal antigo por 30 dias, depois arquivar.
  - **Portado na consolidação:** nota fiscal (parceiro), comprovante de pagamento, exportação CSV de comissões. **Não portado de propósito:** editor de modelo de contrato pelo admin — o texto é versionado em código (`modelo.ts`) pra que nenhuma versão já assinada mude.

**Decisões do owner (2026-10-13):**
- **Crédito para condomínio é crédito próprio, não intermediação** (2026-10-20): quem concede é o FIDC da Credios. Textos de condomínio (mensagens, PDF da simulação, portal) nunca falam em levar o caso a financiadores, buscar a melhor proposta ou negociar com bancos — isso é do CGI.
- Gestão da carteira do fundo **nunca** entra no CRM — o fundo é outra entidade, com ERP próprio. Não criar módulo de carteira, parcelas ou cobrança aqui.
- Comissão de parceiro: ~~percentuais ficam para depois~~ a tabela foi definida em 28/12/2026 (§25). Quem tem contrato assinado continua com o percentual dele.
- `/parceiros`: cadastrar e gerenciar é admin; o consultor **continua vendo os parceiros que ele atende** (comportamento atual).
- Condomínio terá formulário público no site em breve — o webhook já aceita `produto: "CONDOMINIO"` + bloco `condominio`.

**Consolidação (2026-10-13/14) — decisões do owner e regras novas:**
- Comissão de CGI é sempre **caso a caso** (nada nasce sozinho; a página `/parceiros/comissoes` lista "fechadas sem comissão"). O percentual vem sugerido pelo contrato (`sugestaoDeComissao`, §25). Condomínio: nasce no fechamento pelo percentual do contrato em vigor na data da indicação (v3 a v6: 3%; v7: 3,5%), status `a_pagar`, vencimento = `data_fechamento` + 10 dias corridos. **No lead de condomínio, `data_fechamento` é a data de assinatura do contrato de crédito.** Reabrir o lead cancela a comissão não paga.
- Contrato **v4** (`modelo.ts`): condomínio pago de uma vez sobre o total contratado, mesmo com liberação em parcelas; PJ assina por representante com CPF e declaração de poderes (`parceiros.representante_*`). Publicado sem revisão de advogado, por decisão do owner.
- Validade da assinatura: toda etapa recebe o `contratoId` exibido; código e assinatura conferem que o cadastro não mudou (`dados_hash`) — mudou, o pendente é cancelado e refeito; confirmação por código vale 15 min; `SIGNED` grava hash do PDF, usuário e e-mail do código; retrato do signatário em `parceiro_contratos.signatario`; a contra-assinatura usa esse retrato e manda a via final em anexo com o hash às duas partes. "Contrato aberto" é registrado pelo navegador (`/contrato/visualizado`), nunca no render (o Next pré-carrega páginas).
- Parceiro edita a própria chave PIX (com senha; evento na ficha) e envia nota fiscal. E-mail ao parceiro só nas etapas `em_credito`, `liberada`, `nao_aprovada` (`avisos.ts`, um por indicação+etapa).
- Depois do convite, e-mail/CPF-CNPJ/representante do parceiro só o admin altera; o e-mail de login acompanha.
- CNPJ alfanumérico (Receita, jul/2026) aceito: use `limparDocumento()` / `isValidCnpj()` de `src/lib/formatters/cpf-cnpj.ts`, nunca `replace(/\D/g, "")` em CNPJ.
- Cadências são por **(status, produto)** (`cadencia_config.produto`, 0055). Produto sem cadência não herda a do CGI; o editor copia as etapas do CGI desligadas e sem template.
- Templates de condomínio iniciais inseridos pela 0055 (5, editáveis em Configurações → Mensagens).

**Pendências conhecidas:**
- Filtro de produto (2026-10-14): Minha Mesa (`?produto=`), Painel executivo (todas as seções, inclusive projeção, pipeline em R$, percentis, top origens e sparklines) e "Pipeline esfriando" em Relatórios. Sem produto = soma de todos. Saúde por consultor (`/admin/consultores`, `/meu-desempenho`) continua somando.
- Integração com o portal antigo (`notifyPartnerPortal` → webhook, card de handoff) só sai depois da virada do domínio.

---

**Carteira inicial:** em 2026-12-04 todos os 60 parceiros foram para o Rodrigo (módulo ligado para ele). **Um login por parceiro** (decisão do owner: não haverá equipe/vários acessos).

**Gestão de parceiros no CRM (decisões do owner, 2026-12-04; plano em `docs/plano-gestao-parceiros-crm.md`, migration 0062):**
- **Módulo de parceiros por usuário** (`users.modulo_parceiros`; admin e gerente têm sempre). Regras puras em `src/lib/parceiros/acesso.ts` — use-as em toda rota/página nova. Quem tem o módulo cadastra parceiros (vira o responsável), vê e gere **só a própria carteira**, emite contrato com o percentual padrão e convida ao portal. Admin e gerente veem todos, fazem a triagem e transferem. **Valores (valor liberado, valor de comissão), PIX, % fora do padrão, contra-assinatura, cancelar contrato, suspender portal e encerrar parceria: só admin.** O responsável vê a *situação* das comissões, sem valor. Consultor sem módulo não vê o menu Parceiros. Marketing nunca.
- **Carteira:** `parceiros.consultor_id` é o responsável; histórico em `parceiro_carteira_historico` (um período aberto por parceiro). **Lead de parceiro vai para o responsável antes do roteamento** (`rotearComCarteira`, `src/lib/parceiros/atribuicao.ts`) no portal, no webhook e na criação manual — chave em `parceiros_config.condominio_para_responsavel` para condomínio. Sem responsável válido, valem as regras de sempre. Transferir (`transferirParceiros`, `src/lib/parceiros/carteira.ts`) leva junto os leads até `aguardando_documentacao` que estavam com o responsável anterior ou sem dono; daí em diante ficam com quem atende. Desativar/tirar o módulo de quem tem carteira exige escolher para quem ela vai. Candidato do site repetido (mesmo WhatsApp/e-mail) não duplica; distribuição automática da triagem é opcional (`distribuir_triagem`, menor número de prospects em aberto).
- **Contrato montado por produto** (v6, `montarModeloV6`; **a versão em vigor é a v7**, `montarModeloV7`, §25; `modelo.ts`): CGI, condomínio ou os dois; seções 3 a 7 idênticas à v5; impressões digitais das versões em `tests/contrato-por-produto.test.ts`. `parceiro_contratos.produtos`/`comissoes_bps` gravam o que foi contratado (v1/v2 = CGI; v3–v5 = os dois). **Liberado = habilitado ∩ coberto** (`parceiros.produtos_contratados`, derivado — só `recalcularProdutosContratados` escreve, na assinatura e no cancelamento). O portal só bloqueia quando nada está liberado; produto novo sem contrato mostra aviso e fica desabilitado na indicação. Emissão pelo CRM: `emitirContrato` (`src/lib/parceiros/emissao.ts`) — convite + contrato num e-mail só para quem não tem login. Comissão automática de condomínio usa o % do contrato em vigor na data da indicação (`comissaoContratada`). Percentual combinado por parceiro: `parceiros.comissao_padrao_bps` (CGI) e `comissao_condominio_bps`; **null = tabela da Credios** (§25), nunca 3%.
- **Estágios:** `convidado_portal` aparece como "Contrato enviado" (emitir move para lá); estágio novo `encerrado` (parceria rescindida, com motivo; suspende o portal). Saúde do ativo é calculada (`src/lib/parceiros/saude.ts`): novo, produtivo (≤60 d), esfriando (≤120 d), inativo. Alertas "Precisa de você" (`src/lib/parceiros/alertas.ts`) ficam no módulo Parceiros e no contador do menu — **nunca na Minha Mesa**.
- **Automático (cron `/api/cron/parceiros-lembretes`, 9h10 de Brasília, depois da rodada das 9h de `heloisa-parceiros`):** lembrete ao parceiro de contrato sem assinatura no 3º e no 7º dia (no máximo 2; evento `REMINDER_SENT`; sem senha = convite novo; espera 24 h depois da última conversa ou lembrete pelo WhatsApp, e não sai para quem pediu para parar), lembrete de nota fiscal para PJ com comissão a pagar há 5+ dias (semanal, até 3) e, às segundas, resumo da carteira para cada responsável.
- **Segurança do portal:** troca de senha e de PIX conferem a senha com a mesma trava do login (5 erros = 15 min e sessão encerrada) e avisam o parceiro por e-mail; representante PJ não muda pelo portal depois de assinado; `/portal-parceiro/*` não pode ser embutido em outro site (`frame-ancestors 'none'`); login devolve à página pedida (`?voltar=`, só caminhos do portal). PDF do contrato imprime `<strong>` em negrito.
- **Telas:** `/parceiros` (lista com período, métricas, filtros, seleção em massa, CSV, quadro dos prospects), `/parceiros/painel` (admin/gerente), `/parceiros/configuracoes` (admin). Lista de leads aceita `?parceiroId=<uuid>|qualquer`. O portal mostra o contato de relacionamento (§25), com o número de trabalho de `quemFala`, nunca o `users.whatsapp`.

## 15. Enxugamento (decisões do owner, 2026-10-28)

Plano e números em `docs/plano-enxugar-crm.md`.

- **Relatórios atualizam às 9h e às 18h** (Brasília) e quando alguém clica em "Atualizar dados" em `/relatorios`. A janela vigente (`src/lib/reports/atualizacao.ts`) entra na chave de todo cache de relatório; o cron `aquecer-relatorios` roda nessas duas horas e o botão invalida a tag `reports:dashboards`. Vale também para o Painel executivo e para as seções cacheadas de Meu desempenho. Não voltar a aquecer de 10 em 10 minutos.
- **LGPD:** o CRM é de uso interno exclusivo. O log de visualização de lead (`lead_visualizado`, §6.11) **não** será implementado.
- **Saíram:** Portal VIP (`/vip/[token]` e a rota `complementos`), CAPI de LinkedIn e TikTok (só Meta), `/api/admin/restore-leads-from-payload`, o simulador simplificado antigo e o código morto apontado pelo knip.
- **Duplicidade por CPF** roda em todo caminho que grava CPF (criação por webhook e manual, enriquecimento do simulador, edição): `src/lib/leads/duplicidade-cpf.ts`. Caminho novo que grave CPF tem que chamar `registrarDuplicidadeCpf`.
- **Fontes no repositório** (`src/app/fonts/`, `next/font/local`, 2026-10-30): com `next/font/google` o build da Vercel falhava às vezes ao baixar a fonte. Não voltar a usar `next/font/google`.
- **Ficam como estão:** Painel executivo, visões salvas, solicitação de score, Direct Data, `test-emails`/`desqualificar-lead`, tipos de interação, Atividades/Consultores e o cron `google-ads-retry`.

---

## 16. Heloísa — revisão de 26/11/2026 (decisões do owner)

Auditoria de 236 conversas (jul–nov/2026) e correções. Código em `src/lib/whatsapp/` (`responder.ts`, `heloisa.ts`, `guardas.ts`, `midia.ts`, `janela.ts`) e `src/lib/sdr/`.

- **Modelo:** `claude-opus-5-6` desde 27/12/2026 (owner), com o `claude-sonnet-5-6` de reserva: se o Opus falhar, recusar ou vier cortado, `comReserva` repete o mesmo pedido no Sonnet. Vale também para a leitura de documentos e a mensagem de reunião. `src/lib/ia/modelos.ts`; `HELOISA_MODEL` na Vercel volta para outro sem deploy de código. O Opus 5.6 exige retenção de dados de 30 dias na Anthropic. Esforço `low` e **saída estruturada** (`output_config.format`, `RESPOSTA_SCHEMA`). Não aceita desligar o pensamento. `stop_reason: schema_enforcement_failed` = descartar o texto e repetir uma vez.
- **Política de imóvel:** terreno só **dentro de condomínio**; imóvel **rural** não. Nesses casos a Heloísa recusa e o lead vira `desqualificado` ("Imóvel não atende critérios"). A confirmação de terreno em condomínio fica em `leads.tipo_imovel_detalhes` (`marcaClasseImovel` — a classe dita na conversa fica gravada ali). **Lote com dívida na loteadora** também não, nem dentro de condomínio (owner, 24/12/2026): a Heloísa pergunta em todo terreno, mesmo com cadastro "Quitado" (o simulador não tem essa opção); "sim" = mesma recusa; "não sei" = consultor confere; terreno financiado por banco segue a régua do saldo (`marcaDividaLoteadora`). O motor também passou a checar renda (régua do funil, igual à agenda pública) e o saldo devedor informado na conversa.
- **Lembrete de reunião:** um só, **1 hora antes** — regra atual no §21.
- **Agrupamento:** o webhook registra cada mensagem na hora, mostra "digitando…", espera 8s e responde o lote numa mensagem só. Cada lote é marcado `tratado` no metadata da mensagem.
- **Pós-qualificação:** enquanto o consultor não fez contato, a Heloísa **responde** (dúvidas gerais, documentos, link do portal); o que é do caso vai pro consultor por alerta.
- **Heloísa × consultor** (owner, 29/11/2026 — vale pra todos os perfis; **no ar para todos desde 25/12/2026**): ela atende enquanto o consultor não for ativo. **Ter dono não conta** (roteamento automático ou troca à mão). Conta como contato: mensagem/e-mail/reunião/contato registrado, "Cliente respondeu", ligação **atendida** ou ligação com mensagem junto, mudança manual de status, "Assumi o atendimento", "Revisei — dei retorno" e lead criado à mão. Ligação não atendida, anotação, bastidor, score e proposta gerada não contam. Depois do contato ela avisa **uma vez, na próxima mensagem do cliente**, que o atendimento é todo do consultor, **com o nome e o WhatsApp de trabalho dele** (para o cliente não insistir naquele número), e não conduz mais nada (sem IA, agenda ou simulação); o que ele escrever vai por e-mail ao consultor (urgente na hora da reunião) e documentos continuam sendo organizados. "Ok, obrigado" não gasta o aviso. Quem já ouviu o aviso e pede para mudar a reunião recebe uma vez o contato do consultor. Regra em `src/lib/leads/contato-consultor.ts`, espelhada em SQL em `condicaoHumanoNoLead`. O consultor que fala pelo próprio WhatsApp precisa **registrar** — abrir o botão de WhatsApp da ficha não registra nada.
- **Pedido de atendente:** a Heloísa para o questionário e diz quem fala, quando e por qual número (promessa de contato, §21); atribui um consultor se não houver (régua do SDR) e alerta por e-mail.
- **Consultor ausente na reunião:** quando o cliente avisa que ninguém entrou, vira evento na timeline (`alerta_consultor_ausente` + `reuniao_cliente_aguardou`) e e-mail urgente — não é no-show do cliente.
- **Só o código confirma reunião e manda link:** a IA nunca escreve "confirmado/agendado" nem URL; a trava `afirmaAgendamento` troca qualquer confirmação sem evento criado por um pedido de confirmação.
- **"Agora não"** é pausa, não descadastro: se o cliente escrever depois, a conversa continua.
- **Fotos e PDFs** recebidos no WhatsApp vão pros documentos do lead (categoria "Recebidos pelo WhatsApp") e a Heloísa lê o conteúdo.
- **Simulação indicativa em PDF** (`src/lib/whatsapp/simulacao.ts`, `src/lib/simulador/faixa-pdf.ts`): a Heloísa envia **uma vez** a todo cliente que responde (depois de ele ver a confirmação dos valores), antes da mensagem dela. Mesmo motor e faixas da proposta do consultor, modalidade pós-fixada, apresentada como **indicativa** (noção de prazos e parcelas; valores reais dependem da análise). Não sai com LTV acima de 60% (mesma trava do botão), com valores suspeitos ainda não corrigidos (corrigidos pelo cliente ou conferidos pela equipe, ela sai; owner, 26/12/2026), sem valor de imóvel ou para lead desqualificado. Não vai pros documentos do lead (o ZIP dos bancos inclui todos); fica na timeline (`simulacao_enviada` + evento `proposta_faixa_gerada` com `origem: heloisa`).
- **Crédito mínimo na conversa** (owner, 29/12/2026; `src/lib/whatsapp/credito-minimo.ts`, vale para todo cliente da Heloísa): se o cliente baixa para menos de R$ 100 mil, ela conta o mínimo e pergunta se esse valor interessa. Enquanto ele não responde, o cadastro fica com o valor anterior, nenhuma simulação sai e o caso não anda (evento `credito_abaixo_minimo`). Aceitou → valor novo no cadastro e simulação atualizada (`credito_minimo_respondido`). Não quis → despedida e lead `desqualificado` ("Crédito abaixo do mínimo", motivo novo na lista), sem consultor; com reunião, contato combinado ou documento já recebido, quem encerra é o consultor, que recebe o alerta. Ninguém é encerrado sem antes ouvir o mínimo. Imóvel que não comporta R$ 100 mil em 60% segue o fluxo de antes, sem PDF.
- **Prazos da simulação: sempre todos, até 240 meses** (owner, 29/12/2026, no mesmo dia em que testamos cortar pela idade): o PDF, a legenda e as parcelas da conversa trazem os prazos de Configurações → Simulação para qualquer cliente, seja qual for a idade. Se um prazo não servir, quem diz é o banco, na análise, e a Credios repassa: cortar antes criava atrito logo no começo (o cliente via "só 5 anos"). A Heloísa e o assistente nunca puxam o assunto idade; se o cliente perguntar, contam que cada instituição tem um limite, em geral por volta dos 80 anos, e que o prazo certo vem na proposta. A idade segue na pré-análise, só para o consultor. Não voltar a filtrar prazo por idade em nada que vai ao cliente.
- **Ordem do atendimento** (owner, 26/11/2026): (1) recebe e confirma os valores; (2) simulação indicativa em PDF — sai logo após a confirmação, com a legenda perguntando se faz sentido; (3) a Heloísa ouve o que o cliente achou (evento `avaliacao_simulacao`; outro valor → nova versão do PDF, até 3); (4) qualificação; (5) pergunta se ele quer adiantar a documentação essencial (tag `oferta_documentos`), no lugar do link solto do portal. A reunião (SDR) continua entre a qualificação e os documentos.
- **Documentação para começar** (`src/lib/documentos/lista.ts` é a fonte única; revisão de 25/12/2026 em §21): RG/CNH, IR com recibo, extratos de 3 meses, matrícula com todas as páginas e capa do IPTU; casado/união: RG/CNH **e telefone e e-mail** do cônjuge, e IR/extratos se compõe renda. A IA lê cada arquivo (`src/lib/documentos/leitura.ts` — tipo, de quem é, legível, páginas), reclassifica nos documentos do lead e a Heloísa sabe o que falta. Completa → evento + e-mail ao consultor + pré-análise. A leitura só ORGANIZA: não analisa crédito nem comenta ônus/dívidas com o cliente. "Não declaro IR" dispensa o item (evento `irpf_nao_declara`).
- **Fotos de documento** são o caso comum: a IA lê cada foto (rotação corrigida, reduzida, JPEG) e entende página solta de documento maior; a matrícula vale pela data da página da certidão. No CRM, o PDF por tipo (e o ZIP dos bancos) junta as fotos na ordem em que chegaram. O ZIP **não** inclui `whatsapp`/`whatsapp_outro` (arquivos fora da lista, ex.: proposta de outro banco). HEIC mandado como *arquivo* não abre (o sharp da Vercel não decodifica HEVC) — a Heloísa pede de novo como foto. O portal mostra tudo que chega pelo WhatsApp nas mesmas chaves (inclui IR e extratos de quem compõe renda).
- **Pré-análise de crédito** (`src/lib/pre-analise/`, só CRM — nunca vai pro cliente nem pro marketing): quando a documentação essencial fica completa, a geração sai na hora pelo WhatsApp (o cron `pre-analise` a cada 30 min é a rede de segurança; o botão no card refaz) e manda os documentos pro Opus 5.5, que só EXTRAI os dados (matrícula/ônus, IPTU, IR, extratos, nascimento); o semáforo sai da política em código (`politica.ts`), decisões do owner: **idade máxima de 80 anos ao fim do contrato**; **comprometimento de 30% é teto mas com flexibilidade** (empresário, alto padrão, valor alto) → acima disso é alerta, nunca impeditivo; **penhora e indisponibilidade ativas são impeditivas**; LTV > 60% também. Fica como evento `pre_analise` na timeline (sem tabela nova) e no card "Pré-análise de crédito" do lead (botão refazer). Consultor recebe e-mail quando é automática.
- **Quem marca reunião pelo site** (owner, 29/11/2026): fica na fase `agenda` (`qualif_whatsapp_status`). A Heloísa não abre a conversa; se o cliente escrever antes da reunião, ela faz o roteiro (valores, simulação, qualificação, documentos) sem oferecer horários. Na hora da reunião ou depois dela vale o pós-qualificação. Rural/terreno fora de condomínio: recusa, desqualifica e cancela a reunião. Reprovação do motor não cancela nada — vira evento pro consultor.
- **Simulação fora do roteiro:** a Heloísa nunca diz que mandou o PDF — o envio tem legenda própria; fora do roteiro ele sai mesmo sendo a primeira mensagem dela.
- **Pré-análise, revisão de 29/11/2026** (owner): conta só renda **recorrente** (depósito isolado não é renda; para empresário/autônomo mostra também a média do período e a renda pelo ano); **débito na Receita/PGFN é impeditivo**; **compra recente do imóvel não é** (só observação); divergência importante é alerta, detalhe cadastral é observação. Sai assim que a documentação completa (o cron de 30 min é a rede de segurança).
- **Matrícula:** vale antiga ou de simples conferência, desde que com todas as páginas e legível (owner, 25/12/2026). Nunca pedir "atualizada" nem falar em 30 dias ao cliente; a data aparece só para o consultor.
- **União estável:** documento cita companheiro(a) e o cadastro não indica união → a Heloísa pergunta; a resposta atualiza o estado civil (e a documentação pedida).
- **Pendente:** suporte a usernames do WhatsApp (BSUID) — mensagem sem telefone no payload ainda é só registrada no log.

---

## 17. Campanha Meta Ads CGI — sinal e atendimento (29/11/2026)

Plano: documento "Plano Meta Ads — CGI Renda AAA". Regras que o código passou a ter:

- **Perfil do lead** (categorias do owner, 29/12/2026; só CGI, coluna gerada `leads.perfil_lead`, espelho em `src/lib/leads/perfil.ts` — mudou um, mude o outro):
  - **AA:** imóvel ≥ R$ 1,5 mi com crédito ≥ R$ 700 mil. **A:** imóvel ≥ R$ 900 mil com crédito ≥ R$ 300 mil. Nos dois, só imóvel residencial: casa, apartamento ou terreno confirmado em condomínio (`imovelResidencial`; o que o cliente confirma na conversa vale mais que o cadastro).
  - **O número é o score:** 1 = 700 ou mais; 2 = de 600 a 699. Sem número ("AA", "A") = score ainda não consultado; o número aparece sozinho quando a consulta chega (`leads.score_credito`, gravado por `consultarScoreLead`).
  - **B:** tem os valores de A ou AA, mas o score é menor que 600 ou o imóvel não é residencial. Terreno sem confirmação de condomínio fica em B até confirmar.
  - **padrao:** o resto, sem etiqueta. Imóvel alto com crédito abaixo de R$ 300 mil também.
  - "Perfil A" no código e neste documento = A ou AA, com ou sem número (`ehPerfilA`). B não é.
- **Roteamento por perfil** (`perfil_in`, editável em Configurações): compara a categoria sem o número, porque na entrada o score não existe. AA, A e B entram com dono (`temDonoNaEntrada`): crédito ≥ R$ 500 mil → Gabriel; abaixo → Rodrigo. Prazo do 1º toque **humano** do Perfil A: 15 minutos de horário comercial depois do aviso por WhatsApp, com alerta ao consultor; B segue os 30 minutos de sempre, sem aviso por WhatsApp.
- **Perfil A:** abertura na hora; a regra de quando a Heloísa sai é a mesma de todos os perfis (§16). Apresenta-se como **assistente virtual** da equipe.
- **Validado** (`validado_em`): só Perfil A, score ≥ 650 e valores confirmados (Heloísa ou reunião realizada). Carimbo interno de medição, não vai para a Meta: sem botão nem selo na tela (owner, 29/11/2026). Também não há botão de enviar simulação no lead.
- **Etiqueta de perfil:** aparece em todo lead AA, A e B, inclusive encerrado; na Lista é a coluna "Perfil". Dourado cheio no AA, claro no A, neutro no B.
- **O que decide o `Lead`** (owner, 29/12/2026): só o imóvel — residencial, a partir de R$ 900 mil. **Score, renda, valor do crédito e o perfil do CRM não podem decidir evento**: a Meta proíbe eventos baseados em informação financeira, mesmo sem mandar o número (facebook.com/business/help/361948878201809). `LeadPlus` e `QualifiedLead` saíram por isso. O gate de score (`conversaoLiberada`) vale só para o Google Ads. `SimDone` = terminou o cadastro, inclusive quem o site recusou; tira essas pessoas dos anúncios. Quem o site recusa por renda não gera `Lead`.
- **Conversions API** (`src/lib/capi/`): a regra de conversão mora em `regras.ts` e o site obedece (`midia` na resposta do webhook). Valor por **faixa do imóvel**, nunca valor real, renda, score ou comissão. Um evento por lead (`capi_eventos`). Nomes neutros (a Meta bloqueia indicador financeiro no nome). Indicação de parceiro não envia evento.
- **Imóvel a conferir** (owner, 26/12/2026): imóvel declarado a partir de R$ 20 milhões e ainda não confirmado (`imovelAConferir`, mesmo corte dos dados atípicos dos relatórios) não gera `Lead`, e os outros eventos saem sem valor. Terreno também espera, até confirmar que é em condomínio (`leadSegurado`). Quando o cliente confirma ou corrige pelo WhatsApp, ou a equipe confere, corrige ou edita no CRM, `liberarLeadSegurado` (`src/lib/capi/liberar.ts`) decide de novo com o valor atual e manda o que faltou, com a hora do cadastro (até 6,5 dias; a Meta recusa mais antigo). Caminho novo que corrija o valor ou o tipo do imóvel chama essa função. Alerta "valores suspeitos": campo já corrigido sai do alerta e do "÷1000" (`suspeitosPendentes`); quem corrige o último campo marcado, pela Heloísa ou na ficha, resolve o alerta (`revisaoPorCorrecao`, ação `corrigido`).
- **Regra temporária** (férias): condição `valida_ate`. Uma regra ativa com SÓ essa condição e ação "atribuir usuário" também manda na agenda pública e na Heloísa (`src/lib/routing/cobertura.ts`).
- **Aviso ao consultor por WhatsApp** (owner, 29/11/2026): lead de Perfil A com dono gera o modelo aprovado `aviso_lead_consultor` (utilidade, pt_BR, 5 variáveis + botão para o lead) para `users.whatsapp`, uma vez por lead e consultor — `src/lib/notifications/aviso-lead-consultor.ts`, só pelo cron `sla-check` (o webhook não avisa mais na hora). **Uma mensagem por cliente novo** (owner, 28/12/2026): o aviso espera 5 minutos desde a tela final do site (10 quando ela oferece a Heloísa); marcou a reunião nesse tempo, o consultor recebe só o aviso da reunião, que já traz o resumo do cliente; não marcou, recebe este, entre 5 e 10 minutos depois do cadastro. Reunião marcada mais tarde gera o aviso dela. O prazo de 15 minutos do Perfil A conta **do aviso** (owner, 28/12/2026): `sqlPrazoDesde` em `src/lib/sla/prazo.ts`, a mesma regra no alerta, na Minha mesa e na ficha. Se o aviso não sair, o relógio começa sozinho 15 minutos depois da atribuição (ou da tela final do site). Resposta vinda de número da equipe não recebe o convite da Heloísa. Mudou o texto do modelo → mudar as variáveis aqui.
- Agenda da tela de sucesso: Perfil A sempre vê, sem a régua de renda (o corte de score 650 continua); os demais seguem a régua comum, que não aceita imóvel comercial. Crédito ≥ R$ 500 mil → Gabriel; abaixo → Rodrigo.
- **Antecedência mínima de reunião:** 2 horas **úteis** (seg–sex, 8h–18h, fora feriados) para o cliente marcar ou remarcar, na Heloísa e na agenda do site — `primeiroInicioComAntecedencia` em `src/lib/horario-comercial.ts`. Caminho novo de agendamento usa a mesma função.
- **30 minutos livres entre reuniões** (owner, 28/12/2026): o cliente só vê e só marca horário com 30 minutos livres antes e depois de qualquer compromisso da agenda Google do consultor (do fim de um ao início do outro), na agenda do site e na Heloísa — `livreComFolga` em `src/lib/calendar/disponibilidade.ts`. Quem remarca não é barrado pela própria reunião. A equipe, mudando horário à mão, não tem essa trava. Caminho novo em que o cliente marca usa a mesma função.
- **Dias sem expediente** (owner, 24/12/2026): `DIAS_SEM_EXPEDIENTE` em `src/lib/horario-comercial.ts` — hoje 24/12 e 31/12/2026 (25/12 e 1º/1 já são feriado nacional). Nesses dias não se marca reunião em lugar nenhum e eles não contam como horário comercial (SLA, antecedência). A agenda do site também passou a pular feriado nacional (antes só pulava fim de semana). Novo recesso = nova data na lista.
- **Pedido de remarcação pela Credios** (24/12/2026): `POST /api/cron/pedir-remarcacao` (Bearer `CRON_SECRET`, sob demanda, fora do `vercel.json`) com `reuniaoId` e `opcoes` (os dias oferecidos). A Heloísa manda o modelo aprovado `pedido_remarcacao_reuniao`, a reunião é cancelada e o lead volta para a fase `agendando`: o cliente responde e ela marca de novo com o mesmo consultor. Mudou o texto do modelo → mudar `src/lib/sdr/pedir-remarcacao-texto.ts`.
- **Solicitação de avaliação no Google** (02/01/2027, teste com 5 clientes): `POST /api/cron/solicitar-avaliacao` (Bearer `CRON_SECRET`, sob demanda, fora do `vercel.json`) com `leadId`; sem `enviar: true` só confere e devolve o texto. Modelo `avaliacao_google_ano_novo` (Marketing; fora de janeiro há o `avaliacao_google_atendimento`, sem a saudação), uma vez por telefone. Se o cliente responder, a Heloísa fica quieta e a mensagem vai para o consultor. Mudou o texto do modelo → mudar `src/lib/avaliacao/texto.ts`. O Google proíbe solicitar avaliação só a cliente satisfeito, oferecer algo em troca ou sugerir o que escrever: fora do teste, o critério tem que ser todo cliente com operação concluída.
- **Aviso de reunião ao consultor:** toda reunião marcada ou remarcada pelo cliente vira WhatsApp pro consultor dela (modelo `aviso_reuniao_consultor`, `src/lib/notifications/aviso-reuniao-consultor.ts`), com horário, telefone, crédito, imóvel e link. Sai na hora; o cron de SLA reenvia o que falhou.

---

## 18. Design do CRM — redesign de 30/11/2026

Plano, referências e especificação tela a tela: `docs/plano-design-ux-crm.md` e `docs/plano-design-ux/`. Guia para quem escreve tela nova: `docs/DESIGN.md`. Substitui o `docs/REDESIGN_PLAN.md` (maio/2026), que foi implementado em tokens e não entregou composição de tela.

- **Escopo:** os tokens novos valem só dentro de `<div data-app="crm">` (layout de `src/app/(app)`), por `:root:has([data-app="crm"])` em `globals.css`. Portais, agenda pública e login não mudam até terem fase própria.
- **Regras:** Inter como única família no CRM; texto base de 13 px (14 no celular e na densidade "Espaçosa"); página branca, marfim só na moldura; sem vidro, sem gradiente, sem serifa; **status do funil sem cor própria** (ícone de progresso + nome, derivado de `ordem` e `e_terminal`; nome sempre pela configuração do admin, nunca por `STATUS_LEAD_LABEL` em tela nova); dourado só para Perfil A, "operação concluída" e a etiqueta "CRM"; um botão azul cheio por tela. `npm run lint` roda `scripts/check-design.mjs --strict` (conta cor fora dos tokens, `text-[Npx]`, `font-serif|display|mono`, `italic`, `backdrop-blur`, gradiente etc.): tela nova entra com zero ocorrências.
- **Menu:** 6 itens para o admin, 5 gerente, 4 consultor, 2 marketing (`src/components/shared/nav-config.ts`, fonte única, com as abas de seção e os destinos da busca rápida). Kanban, Sem dono (antes "Leads novos"), Em negociação e Duplicidades são seções de **Leads**; Executivo, Atividades e Google Ads são abas de **Relatórios**; Auditoria fica em **Configurações** (sem página-índice; navegação interna). **Nenhum endereço mudou.** `/admin/consultores` redireciona para `/meu-desempenho` (que ganhou "Pipeline ativo por etapa").
- **Ficha do lead:** cabeçalho fixo + bloco "Próximo passo" + painel de dados à esquerda (campos vazios recolhidos pelo nome) + abas Atividade · Conversa · Crédito · Documentos. Mensagem pronta abre o WhatsApp **e registra o contato** (como a Minha mesa; contato registrado tira a Heloísa, §16). "Assumi o atendimento" vale para todo lead CGI em que a Heloísa conduz.
- **Minha mesa:** fila em grupos Agora · Hoje · Decidir com contagem real; primeiro contato atrasado há mais de 2 dias úteis e reunião sem desfecho há mais de 7 dias vão para Decidir. **"Esfriando"/"sem contato" = 5 dias** em todo texto e consulta de tela (a coluna gerada `leads.esfriando` no banco ainda usa 3 dias). "Encerrar" de um toque tem "Desfazer" por 5 s.
- **Ordem do funil** (owner, 26/12/2026): Novo · Aguardando resposta · **Reunião agendada · Conversa inicial** · Aguardando documentação · Aguardando Cadastro · Em negociação. Diz até onde o contato chegou (não respondeu, marcou, conversou, manda documentos): quase todo mundo marca a reunião direto pelo site, antes de falar com o consultor. A ordem vive em `status_lead_config` (Configurações → Status).
- **O começo do atendimento não é uma fila.** O funil dos relatórios (`src/lib/reports/funil.ts`) conta quem **passou de verdade** por cada etapa e mostra a parte do total. Nunca supor que quem chegou a uma etapa passou pelas anteriores.
- **Regras de negócio que o redesign tocou:** (1) **condomínio não exige banco** ao entrar em documentação enviada ou em negociação e não mostra "Bancos e propostas" (é crédito próprio, §14); (2) **Novo lead: "Quem atende" abre em "Eu"** (§6.3); "Distribuir pelas regras" envia vazio e aciona o roteamento; (3) **tipos de contato** no compositor da ficha: WhatsApp · Ligação · Reunião · Outro (os tipos antigos continuam no histórico); (4) **visões salvas** saíram da barra da lista (tabela `saved_lead_views` e rotas ficam por 30 dias antes de qualquer migration); (5) a busca da lista procura em **todos** os status quando há texto, e compara telefone e CPF sem pontuação; (6) marketing busca só por nome (não vira oráculo de CPF/e-mail).
- **Atalhos:** `?` lista, `/` busca da tela, `n` novo lead; na ficha `c` registrar contato, `s` status, `w` WhatsApp, `1`–`5` abas (`src/lib/atalhos.ts`).

---

## 19. Caixa de entrada do WhatsApp (decisões do owner, 04/12/2026)

Tela `/admin/whatsapp` (aba "WhatsApp" em Leads, **só admin**): as conversas do número da Heloísa e dos números de consultores que o admin acompanha, ao vivo, como no WhatsApp Web. Código em `src/lib/whatsapp/inbox/` e `src/components/whatsapp-inbox/`; migrations **0063** e **0064** (arquivar/excluir), já aplicadas em produção em 04/12/2026.

- **Conversa = número da Credios + telefone**, pela chave dos **últimos 8 dígitos** (a mesma régua do `acharLead`; espelho SQL `public.wa_chave`). No número da Heloísa (`numero = 'principal'`), mensagens de lead seguem em `interacoes` e as de **número sem cadastro** ficam em `whatsapp_avulsas` (antes não eram gravadas em lugar nenhum). Estado (lida, resolvida, última resposta automática) em `whatsapp_conversas`, por número.
- **Resposta automática a número sem cadastro**: no máximo **uma a cada 24h** por número, e nunca se alguém da equipe respondeu esse número nos últimos 7 dias (antes saía a cada mensagem). Número sem cadastro não recebe mais "lido"/"digitando…".
- **Responder pela tela** (número da Heloísa): só dentro da **janela de 24h** do Meta, para o número exato que escreveu (`metadata.telefone` da mensagem recebida). Em conversa de lead conta como **contato do consultor** (§16): a Heloísa sai **antes** do envio; a mensagem é gravada como `enviando` (id do navegador único em `interacoes.metadata.client_id`) e só então vai ao Meta — recusou, o registro sai. Fica como `whatsapp_enviado` com autor e `canal: whatsapp_ia` (aba Conversa da ficha, com o nome de quem respondeu) e marca `assumiu` (a Heloísa cede a vez também em lead Perfil A) e `aviso_consultor_assumiu`.
- **Foto e PDF pela tela** (28/12/2026): JPG, PNG, WebP ou PDF de até 25 MB, com legenda opcional (até 1.024 caracteres), nos mesmos números em que dá para responder e com as mesmas regras do texto (janela de 24h, `client_id` único, "enviando" antes do Meta, Heloísa e assistente saem antes). O navegador sobe o arquivo direto para o armazenamento (`.../conversas/[chave]/anexo`, porque a Vercel recusa corpo acima de ~4,5 MB) e o `.../mensagens` confere pelo conteúdo, reduz foto acima de 5 MB (`src/lib/whatsapp/inbox/preparar-anexo.ts`) e manda. Só vai arquivo subido para aquela conversa daquele número (`ehAnexoDaConversa`). HEIC não: o WhatsApp recusa. Na ficha do lead aparece como "📎 [arquivo enviado: nome]". O arquivo enviado não entra nos documentos do lead.
- **Esperando resposta**: última mensagem do cliente (últimos 7 dias) mais nova que a última resposta de verdade e que "Marcar como resolvida". Não contam como resposta: envio que falhou, abertura (`proativo`), `lembrete`, aviso de consultor (`aviso_consultor_assumiu`/`outro_produto_aviso`), "já avisei o consultor" (`fallback`) e a resposta automática a número sem cadastro. Contam também ligação atendida, e-mail, reunião, contato e "Revisei — dei retorno" registrados no lead. O número aparece em âmbar no item "Leads" do menu (soma de todos os números) e por número na tela.
- **Responder pelo próprio número** (owner, 28/12/2026): o admin responde pela tela também pelo número de trabalho **dele** — o que tem o e-mail dele no 3º campo de `WHATSAPP_NUMEROS_MONITORADOS` (hoje, só o Gabriel). Nunca pelo de outra pessoa: `numeroParaEnviar` recusa, e número desconhecido não vira envio pela Heloísa. Mesma janela de 24h, contada na conversa daquele número. A mensagem sai com o nome dele, sem a Heloísa, fica em `whatsapp_avulsas` com autor e soma no registro do dia da ficha (o Meta não manda cópia do que sai pela API, então `responderPeloProprioNumero` chama `registrarEnvioNaFicha`). Quem fala é a pessoa; a única exceção é o assistente, só na conversa em que o dono do número o liga (abaixo).
- **Assistente do número do consultor** (owner, 28/12/2026: "só para as conversas que eu escolher"): IA que responde o cliente **em nome do dono do número**, com uma orientação dele por conversa. Código em `src/lib/whatsapp/assistente/`; tela em `assistente.tsx` (botão "Assistente" no cabeçalho, faixa com a situação, ícone na lista). Regras:
  - **Liga e desliga por conversa**, só o dono do número e só em lead de CGI em andamento; nada liga sozinho. O estado é o último evento `kind: assistente_numero` na ficha (sem tabela nova). `ASSISTENTE_NUMERO=off` na Vercel desliga todos.
  - Só **responde**, nunca abre conversa; vale a janela de 24h, a qualquer hora do dia. Espera 20 s para juntar as mensagens; o cron de SLA refaz o que falhou.
  - **Para sozinho e avisa o dono por e-mail** quando o cliente pergunta se fala com um robô (nunca nega, nunca se diz pessoa), pede ligação, quer condição especial (desconto, exceção, cobrir uma taxa; só contar que tem proposta de outro banco não para), reclama, desiste ou pede para parar. Se o **dono escrever** (celular ou tela), ele sai sem aviso. Pergunta fora da base e documentação completa **não param** mais (29/12/2026, §26): ele responde o que sabe, diz que vai confirmar o resto, segue conversando, e o dono recebe um e-mail.
  - Escreve com as **mesmas regras e fatos da Heloísa** (a do piloto, §23): os prompts usam `src/lib/whatsapp/base-credios.ts`. Mudou uma regra de escrita ou um fato, mude lá.
  - **Conversa antes de documento** (owner, 28/12/2026: "direto demais no envio do link"): primeiro conhece o caso, conta como a Credios ajuda (um ponto por mensagem) e tira o risco; as parcelas e só então os documentos. Trava em código (`cedo`, em `ia.ts`): link ou lista antes de ele ouvir dos parceiros, de quem paga a Credios e da falta de compromisso faz a IA reescrever (não vale para quem já tem o link ou já mandou documento). Se **ele** pede para seguir (`querMandarDocumentos`) ou aceita a oferta do link (`aceitouOLink`), o link vai na hora, com esses pontos na mesma mensagem.
  - **Momento do atendimento** (owner, 28/12/2026: "não é uma questão pontual, é não entender como o cliente deve ser atendido"): `src/lib/whatsapp/momento.ts` calcula, pelo que está no CRM, se a conversa está em `conhecendo`, `documentos` (já chegou algum) ou `analise` (tem banco na ficha, documentação completa ou status documentação enviada/em negociação). O bloco "Em que pé está" vai no contexto e define o trabalho da IA: conhecer e conquistar **só** em `conhecendo`; depois disso, responder e pedir o que falta, sem pergunta sobre a pessoa. Vale também para a Heloísa depois da qualificação. Antes, a etapa não chegava à IA e quem já estava em dois bancos era tratado como cliente novo. `excessoNaResposta` pede uma reescrita quando a resposta traz detalhe do trabalho, pergunta fora de hora ou aviso óbvio (não barra o envio).
  - **Só o necessário** (owner, 28/12/2026, depois de seis perguntas seguidas sobre o trabalho de um cliente; vale também para a Heloísa, §23; `REGRAS_DE_CONVERSA` em `base-credios.ts`): pergunta só o que falta e não dá para tirar do cadastro, da conversa ou dos documentos, uma vez, sem aprofundar a resposta. Nunca nota fiscal, clientes fixos, tempo de trabalho, faturamento, rotina ou rede social: o perfil para o banco sai do que os documentos mostram (o que não se sabe vai como suposição ou "não informado"). Nenhum aviso óbvio ("ainda está em análise", "não conte com o dinheiro"), a não ser que ele pergunte ou diga que já foi aprovado; IPCA e custos de outros continuam sendo ditos, uma vez. **Garantia, não** (owner, 28/12/2026: "é óbvio que a casa fica em garantia, é robótico, fica com cara de IA"): ninguém lembra que o imóvel fica em garantia ou pode ser retomado, nem aconselha que a parcela caiba no mês, nem abre assunto novo com "um ponto importante". Só se o cliente perguntar, e aí com franqueza. `excessoNaResposta` manda reescrever, e a explicação fixa do piloto (`msgExplicacao`) também não traz mais o bloco. Com documentos entregues, só se fala do que falta.
  - **Achar caro não é desistir** (owner, 28/12/2026: o assistente parou com um cliente que reclamou dos juros e do IPCA): objeção de preço é respondida uma vez, com o que muda a conta (prazo mais curto, quitar antes, a taxa só sai na proposta) e a soma das parcelas, que agora vem na tabela do contexto. `soAchouCaro` (`momento.ts`) faz a IA reler a parada por `desistiu` ou `reclamacao`; ela só vale se ele recusar de novo, fechar com outro ou disser que não quer mais. Vale também para a Heloísa do piloto.
  - O texto passa por `problemaNoTexto` antes de sair (número que não está no contexto, promessa de ligar ou conferir depois, endereço fora da lista, telefone, e-mail, crédito "aprovado"): reprovou, tenta de novo até duas vezes; reprovou outra vez, para e avisa. **Links confiáveis podem sair** (owner, 28/12/2026; `src/lib/whatsapp/links.ts`): qualquer `gov.br`, `iti.br` (assinatura gov.br), `ridigital.org.br` (matrícula), páginas públicas da Credios, e o que nós já escrevemos na conversa ou na orientação; link que o cliente mandou, encurtador e página inventada, não. Link do portal, lista de documentos e simulação de outro valor quem monta é o sistema.
  - **Áudios com a voz dele** (§26): a IA escolhe entre os que o código libera; o "como funciona" sai em toda conversa que se desenvolve.
  - Renda e score **não entram** no contexto da IA. Arquivos recebidos na conversa vão para os documentos do lead e são lidos (inclusive os que chegaram antes de ligar).
- **Números acompanhados (só leitura para quem não é o dono)**: `WHATSAPP_NUMEROS_MONITORADOS="<phone_number_id>:<Nome>"` na Vercel (hoje, Rodrigo e Gabriel). O consultor responde pelo celular (coexistência); o CRM grava o que chega (`messages`) e o que ele manda (`smb_message_echoes`, `ecoada`), inclusive edição e "apagada". Nada automático é enviado por esses números (fora o assistente, na conversa em que o dono liga), sem Heloísa, sem "lido". O webhook separa por `metadata.phone_number_id`: o da Heloísa segue o fluxo dela; acompanhado só grava; **qualquer outro número é ignorado** (log `evento de outro número da conta ignorado`).
- **Registro na ficha do lead** (owner, 07/12/2026): o que o consultor manda pelo celular no número acompanhado vira **um** registro de WhatsApp por lead e por dia na Atividade da ficha ("3 mensagens enviadas pelo número corporativo, das 08:09 às 15:30."), com o consultor como autor, na hora da última mensagem do dia (`metadata.canal = whatsapp_acompanhado`; a chave do dia em `metadata.client_id` usa o índice único da 0063). Conta como contato do consultor, igual a registrar o WhatsApp à mão: último contato, SLA, cadência e a vez da Heloísa (`src/lib/whatsapp/inbox/ficha.ts`). Mensagem recebida, reentrega do Meta, edição e apagada não somam; telefone sem lead fica só na caixa. Com vários leads no número, vale o em andamento do próprio consultor. O dono do número é o e-mail do 3º campo de `WHATSAPP_NUMEROS_MONITORADOS` (`id:Nome:email`) ou, sem ele, o único usuário ativo com aquele primeiro nome; sem dono, nada vai para a ficha. Mensagem pronta reconhecida aparece pelo nome no registro e conclui a tarefa dela (§22).
- **Contas no Meta** (portfólio Credios `1847624018978722`, 04/12/2026): número da Heloísa (+55 47 2017-1026) na conta `34696797589966233`; Rodrigo (+55 47 93385-2630, phone_number_id `1011191852087636`, app WhatsApp Business + API) na conta `915819667925444`. O Kommo é parceiro com acesso total nas duas. App do CRM no Meta: **Credios - Qualificação** (`1577385454042107`), usuário de sistema `credios-qualificao`. **Ligado em 04/12/2026, depois do deploy:** o webhook do app assina `smb_message_echoes` (além de `messages`); Gabriel e `credios-qualificao` têm acesso total à conta do Rodrigo; o app foi assinado nela (`POST /915819667925444/subscribed_apps`, que hoje lista o CRM e o Kommo); `WHATSAPP_NUMEROS_MONITORADOS=1011191852087636:Rodrigo` na Vercel. Ligar outro número antes de o código separar os números = a Heloísa responde os clientes dele. Antes de desligar o Kommo, confirmar que as mensagens do Rodrigo (inclusive as enviadas pelo celular) chegam na aba Rodrigo.
- **Ligar um número novo** (owner, 28/12/2026): só pelo **Kommo** (WhatsApp Business → Configurações → Conectar nova conta → Conectar meu WhatsApp → Aplicativo WhatsApp Business), com o dono lendo o QR code no celular; é o que mantém celular e API juntos (coexistência). A conexão direta, por aplicativo próprio da Credios, foi testada no mesmo dia e o Meta recusou ("não pode integrar clientes no momento"): exige declarar a empresa Provedor de Tecnologia, o que é irreversível — não tentar de novo sem decisão do owner. Depois do Kommo: dar a `credios-qualificao` e ao Gabriel acesso total à conta no Meta, assinar o app do CRM nela (`POST /<conta>/subscribed_apps`), incluir o número em `WHATSAPP_NUMEROS_MONITORADOS` e refazer o deploy. O plano do Kommo está pago até **24/04/2027**, sem renovação automática; não se sabe se as conexões continuam depois disso — decidir antes. O que for respondido **pelo Kommo** não aparece no CRM (só celular e WhatsApp Web).
- **Número do Gabriel** (ligado em 28/12/2026, pelo Kommo): +55 47 93389-4166, conta `1610924586724979`, phone_number_id `1080703491791923`, aba Gabriel da caixa. `WHATSAPP_NUMEROS_MONITORADOS=1011191852087636:Rodrigo,1080703491791923:Gabriel:gabriel.meirelles@credios.com.br`. O número que recebe os avisos internos dele (`users.whatsapp`) é outro.
- **Arquivar e excluir** (owner, 04/12/2026; menu ⋯ da conversa, nos dois números): **arquivar** tira a conversa da lista (filtro "Arquivadas") e de "Esperando resposta" até o cliente escrever de novo, como no WhatsApp; tem "Desfazer". **Excluir** grava um corte (`whatsapp_conversas.excluida_em`): na caixa só aparece o que chegar depois. As mensagens de número sem cadastro e as dos números acompanhados (`whatsapp_avulsas`) anteriores ao corte são **apagadas de vez**, com os arquivos; as de lead continuam na ficha do lead (aba Conversa) — só somem da caixa. Excluir fica no audit log (`whatsapp_conversa_excluida`).
- **Tempo real**: canal privado `crm:whatsapp` (só admin); o evento diz número e conversa, a tela busca o resto. Sem conexão, confere a cada 15 s; aba escondida não busca nada.

---

## 20. Conector do Claude e acesso direto ao banco (decisões do owner, 25/12/2026)

Passo a passo para ligar e desligar: `docs/conector-claude.md`.

- **Acesso direto fechado** (migration **0065**): `anon` e `authenticated` não têm privilégio em tabela nenhuma de `public`, nem nas que forem criadas depois. O RLS filtra linha, não coluna: o consultor conseguia ler e alterar a comissão dos leads dele pela API do Supabase. Tudo passa pelo servidor. **Não dar `GRANT` a esses papéis**; tela que precise de dado usa rota do CRM.
- **Comissão, banco aprovador e valor liberado não vão mais para o histórico:** o fechamento grava só a troca de etapa em `interacoes`; os valores ficam em `leads` e no audit log. Eventos antigos são limpos na leitura por `maskMetadataInteracao` — toda rota que devolva `interacoes.metadata` passa por ela, e toda rota que devolva a linha do lead passa por `maskLeadForPerfil`.
- **Conector do Claude** (`/api/mcp`, pedido do Rodrigo): **só leitura, não grava nada** (nem auditoria). Seis ferramentas: minha mesa, buscar leads, ficha, histórico, conversas do WhatsApp e minhas reuniões, sempre só dos leads do consultor que autorizou.
- **WhatsApp do consultor no conector** (owner, 29/12/2026): a conversa do lead junta o número da Credios e o número acompanhado **do próprio consultor** (`numerosDoUsuario`), nunca o de outra pessoa, e só com telefone de lead dele; conversa com quem não é lead dele não aparece. CPF e score são trocados como no resto; foto e PDF viram etiqueta.
- **Fora do conector:** CPF, score, bureau, pré-análise, banco aprovador, valor liberado e comissão. As colunas são escolhidas uma a uma em `src/lib/mcp/consultas.ts`; evento de sistema novo só aparece se entrar em `EVENTOS_PERMITIDOS`.
- **Quem usa:** consultor ativo sem 2FA. Admin, gerente e marketing ficam de fora — o login do conector não carrega a verificação em duas etapas, obrigatória para o admin.
- **Nunca pelo Claude:** fechar, desqualificar ou excluir lead, consultar score e mandar mensagem ao cliente. Registrar contato ou anotação só com nova decisão do owner.
- O login do conector é o do Supabase (OAuth) com `client_id` no token: vale só em `/api/mcp`, nunca como sessão do CRM nem no tempo real. `MCP_OAUTH_CLIENT_ID` vazio = conector desligado.

---

## 21. Atendimento — revisão de 25/12/2026 (decisões do owner)

Plano e listas em `docs/plano-atendimento/` (só no computador do owner, fora do git). Tom com o cliente: **cordial, nunca superdireto**; mensagem curta, sem elogio automático, uma pergunta por vez.

- **Promessa de contato** (`src/lib/promessas/`, `src/lib/whatsapp/contato-prometido.ts`, tabela `promessas_contato`, migration **0066**): toda vez que a Heloísa passa o caso, o cliente ouve **quem** fala, **até quando** e **por qual número**. Quem escreve isso é o sistema; a IA é proibida de prometer contato. Expediente até 17h = 2 horas de atendimento (sem contar 12h–13h), hora cheia, no máximo 18h; depois disso, fim de semana ou feriado = próximo dia útil às 10h; cliente pediu horário possível = vale o dele. Uma promessa aberta por lead. Cumpre: contato registrado, WhatsApp, e-mail, reunião ou ligação atendida; ligação não atendida adia uma vez. Aparece no topo da Minha mesa e na ficha; lembrete 30 min antes e aviso quando vence (cron `sla-check`). Quem o cliente ouviu que vai falar com ele recebe os avisos (inclusive a cobertura de férias) e vira o dono do lead que não tinha; trocar o dono (`reatribuirLead`) leva a promessa junto. Reunião com no-show não cumpre.
- **Números oficiais:** Heloísa (47) 2017-1026, Rodrigo (47) 93385-2630, Gabriel (47) 93389-4166 (`src/lib/leads/numero-consultor.ts`; no site, `src/config/canais.ts`). `users.whatsapp` é o número que RECEBE aviso interno, **nunca** o que vai ao cliente ou ao parceiro. Consultor novo entra nos dois arquivos antes de falar com cliente.
- **"É a Credios mesmo?"** (`credios.com.br/e-a-credios`): quem desconfia é mandado para lá; é a única URL que a IA pode escrever. Número sem cadastro que veio conferir recebe texto próprio (`querConferirContato`), e a equipe responde pela caixa de entrada.
- **"Pare"** (`ehPedidoDeParada`, tabela `contatos_bloqueados`): confirma uma vez e nada automático sai mais para o telefone (WhatsApp e e-mail). O pedido fica na tabela **e** na conversa (`parada_confirmada`), então vale mesmo sem a 0066. A equipe pode falar, e desfaz na ficha (Mais ações → "Voltar a permitir mensagens automáticas") quando o cliente quer voltar a receber. Envio automático novo tem de consultar `contatoBloqueado`. "Agora não" continua sendo só pausa.
- **Recusa** (`src/lib/leads/recusa.ts`): sem dizer o motivo (LGPD), salvo localização, tipo de imóvel e **saldo devedor a partir de metade do valor do imóvel**. Saldo alto ou LTV não recusam sozinhos na conversa: vão para o consultor.
- **Documentos pelo link** (`/portal/[token]`): a Heloísa oferece o link, e a mensagem dele traz a lista inteira do caso (§23, para todos desde 29/12/2026). Na página **tudo é opcional** e salva aos poucos. Além da lista para começar: certidão conforme o estado civil (solteiro: nascimento; casado: casamento; divorciado: casamento com o divórcio averbado; viúvo: casamento com o óbito anotado, ou a de óbito) e comprovante de residência, que podem ficar para depois; empresário: faturamento de 12 meses assinado pelo contador, com balanço, balancete e DRE opcionais; até 10 fotos do imóvel, opcionais. O arquivo vai do navegador direto ao Storage por URL assinada. A leitura avisa na própria página quando o arquivo tem senha, não abre ou parece ser outro documento (não conta como recebido, mas o cliente pode deixar assim). Sem a matrícula lida, a pré-análise nunca sai verde.
- **Taxa e simulação:** "a partir de 1,09% a.m. + IPCA" em todo lugar (faixa 1,09–1,59; editável em Configurações → Proposta). Parcela e CET somam **seguros estimados para baixo** (MIP 0,02% do saldo e DFI 0,01% do imóvel ao mês, editáveis). Simulação da Heloísa = 1 página, valores indicativos; a proposta do consultor usa a mesma conta e traz o número corporativo dele.
- **Desenho da simulação e da proposta de CGI** (owner, 25/12/2026; `faixa-pdf.ts`, `faixa-pdf-paginas.ts`, `faixa-pdf-base.ts`): feitas para a tela do celular (página de 480 pt, nenhum texto abaixo de 10,5 pt). A página lê como frase, "Você recebe / E paga por mês", e todo valor sai em duas colunas fixas, **"na menor taxa" e "na maior taxa"** (nunca "de X a Y"); as condições aparecem uma vez só, no rodapé. A 1ª página é a mesma nas duas peças; a 2ª, só do consultor, abre a conta (IOF, seguros, última parcela, renda sugerida), traz a SAC e os próximos passos. CPF, LTV e SAC não vão no PDF da Heloísa. Mudou número ou texto do PDF dela → conferir `resumoSimulacao` (`indicativa.ts`), que é o que ela lê.
- **Botão "Gerar proposta"**: o PDF sai pronto do servidor (`GET /api/leads/[id]/proposta?numero=HE-…`), sem janela de impressão; a tela `/leads/[id]/proposta` só mostra, compartilha e baixa. O número **congela** taxas, prazos, destaque, validade, seguros e data da geração (`proposta-do-lead.ts`): abrir de novo dá o mesmo documento, mesmo que o admin mude as taxas depois.
- **Chaves na Vercel:** `HELOISA_CEDE_VEZ` (vazia ou `on` = Heloísa calada para todos depois do contato do consultor, padrão desde 25/12/2026; `off` = desliga; lista de telefones = só eles). Desligada, com o consultor já atendendo, a Heloísa responde só dúvida geral, no máximo uma vez a cada 3 h, e avisa o consultor.
- **Modelos do Meta** (nomes em `src/lib/whatsapp/`): abertura `abertura_heloisa_2026_12` (já apresenta a Heloísa: a resposta seguinte não se apresenta de novo) e `aviso_cliente_esperando`, os dois aprovados em 25/12/2026. Mudou o texto do modelo → mudar `aberturaProativa()` junto.
- **Lembrete de reunião** (`src/lib/sdr/lembrete-texto.ts`): **um só**, 1 hora antes, por e-mail e WhatsApp (modelo `lembrete_reuniao_1h`, com o link do WhatsApp do consultor para adiantar a conversa). Não sai para quem acabou de marcar para daqui a pouco. Não voltar a mandar mais de um.
- **A Heloísa não retoma cliente parado sozinha** (owner): retomar é trabalho do consultor. Disparo em massa fica para uma decisão futura.
- **Quem já conversou com a Heloísa** (`src/lib/leads/conversou.ts`): respondeu **e** contou pelo menos 2 fatos do caso, ou confirmou os valores e contou 1. Contam fatos, não quantidade de mensagens ("ok" não é conversa). Se há um pedido aberto do cliente, ela só vale quando ele espera o primeiro contato (`cabeRetomarConversa`), nunca para quem está na sala ou fez uma pergunta. Para ele, e só no primeiro contato, a mensagem pronta do consultor é a que leva `{{resumo_conversa}}` e `{{proximo_passo}}`; o resumo nunca cita renda, dívida, pendência do imóvel ou situação do nome.
- **Registro obrigatório da reunião** (`src/lib/reunioes/`, `src/components/reunioes/`; reuniões CGI que começam a partir de **28/12/2026**, inclusive as dos sócios): aconteceu, com **resumo de pelo menos 60 letras** (escrito ou ditado), ou não (o cliente não veio, o consultor não entrou, remarcada). Reunião sem registro **não é mais dada como realizada sozinha**.
  - Minutos de **expediente** depois do fim: até 30, nenhuma cobrança (o registro já está na ficha e na Minha mesa); 30, faixa e cartão âmbar; 60, vermelho e janela ao abrir cada tela (adiável 3 vezes); 240, **o CRM pausa** até registrar e os outros admins recebem um e-mail. O consultor **não** recebe WhatsApp nem e-mail de cobrança: ele vê no CRM (owner, 28/12/2026).
  - Desde o fim da reunião o cliente fica parado: as rotas de etapa e de cadência devolvem 409 `reuniao_sem_registro` (admin e gerente passam em reunião alheia; motivo administrativo passa sempre). Rota nova que mude etapa pela mão do consultor usa `reuniaoQueCongela`.
  - A pausa nunca cobre a ficha daquele cliente, nunca aparece com outra reunião começando em 30 minutos ou em andamento, e tem saída de 10 minutos (fica no audit log). Falha de rede não trava. `TRAVA_REUNIAO=off` na Vercel desliga pausa e congelamento; o resto continua.
  - Depois do registro, a IA separa os combinados do resumo e **o código** monta a mensagem (com o link dos documentos); número, promessa ou assunto interno que não esteja no resumo é descartado. O consultor confere e envia pelo WhatsApp dele; nada sai sozinho. "Me lembrar" cria uma promessa `combinado_reuniao`.
  - `reunioes.status` tem o valor `consultor_ausente`: não é falta do cliente e pede retorno no mesmo dia.
  - **Quem esteve na reunião é quem registra:** transferir o cliente não leva junto a reunião que já começou (as futuras vão). Se o cliente já marcou outro horário sozinho, vale o dele: a etapa fica em "Reunião agendada" e a mensagem confirma a data nova.
  - **Quem ficou sem a reunião** (faltou, cancelou, a Credios desmarcou ou o consultor não entrou) vai para **Aguardando resposta**, e a primeira tarefa é ligar; se não atender, o texto é "Não nos encontramos". Quem já estava em Conversa inicial continua lá (`etapaSemReuniao`; owner, 26/12/2026).
  - Reunião, resumo e etapa são gravados numa transação só. O encerramento automático de cadência pula cliente com reunião sem registro.
  - Modelo `lembrete_reuniao_1h` aprovado na Meta em 25/12/2026 (`reuniao_sem_registro_consultor` também, mas não é mais usado).
- **Reunião que muda na conversa** (owner, 28/12/2026; `src/lib/reunioes/horario.ts` e `mudar-horario.ts`): o consultor fala com o cliente antes da hora e a reunião acontece ali mesmo ou passa para outro horário. "Já aconteceu" e "Mudar horário" ficam na ficha (Próximo passo) e no menu ⋯ das reuniões da Minha mesa, para quem pode editar o lead.
  - **Mudar horário** (`POST /api/reunioes/[id]/horario`): até o fim da reunião, para antes ou depois, inclusive no mesmo dia. "Avisar o cliente" vem **desligado**: nesse modo nada chega a ele por caminho nenhum (Google com `sendUpdates=none`, `lembrete_enviado` já marcado, sem mensagem da Heloísa). O evento do consultor muda no mesmo link. Google falhou → nada muda no CRM. Depois do fim, o caminho é o registro ("Remarcamos para outro horário", com a mesma escolha, ali **ligada** por padrão).
  - **Já aconteceu:** `realizada` é o único resultado aceito antes do início; `inicio`/`fim` passam a ser os reais (a hora marcada fica em `metadata.marcada_para`) e o resumo obrigatório segue igual.
  - As duas contam como contato do consultor (a Heloísa sai) e ficam na linha do tempo com o autor. `metadata.marcada_por` = `consultor` ou `equipe`: quem mudou a própria reunião não recebe aviso dela.
  - Código novo que mova evento na agenda passa `avisar` por escrito; o lembrete reconfere situação e horário logo antes de sair.

---

## 22. Mensagens prontas e cadências — revisão de 25/12/2026 (decisões do owner)

Substitui os textos da §6.7 e as cadências antigas. Textos em `src/lib/mensagens/catalogo-textos.ts` (ponto de partida) e no banco (`mensagens_template`, **fonte de verdade**, editável em Configurações → Mensagens). Os ids do catálogo são fixos: o CRM sugere por id, então renomear ou reescrever uma mensagem não quebra nada.

- **36 textos** (28 de garantia de imóvel, 8 de condomínio), em 8 situações, no lugar dos 38 antigos, que ficaram desativados. **R1 e R2** ("Quem é a Credios?" e "Quem vê meus documentos?") foram liberados pelo owner em 25/12/2026 e estão ativos (no catálogo do código seguem em `INATIVAS`, o ponto de partida do script). Tom cordial, nunca superdireto.
- **Condomínio não cita quem financia** em texto nem no PDF da simulação: nada de fundo, FIDC, banco ou "melhor proposta".
- **"Sugerida agora"** (`src/lib/mensagens/sugestao.ts`): uma regra só, sem IA, para o botão WhatsApp da ficha, o Próximo passo e a Minha mesa. Sem sugestão segura (cliente escreveu por último, reunião sem registro, contato prometido) o CRM não sugere texto. Texto novo que o CRM deva sugerir entra em `catalogo.ts` **e** na regra.
- **Colchete** `[assim]` é o que o consultor completa: o primeiro toque mostra o que falta, o segundo manda assim mesmo. **`{{variável}}` nunca sai para o cliente.** O editor recusa variável que não existe (`VARIAVEIS`, `src/lib/templates.ts`).
- **Um caminho para registrar envio** (`src/lib/mensagens/envio.ts`): grava o contato, conclui a tarefa se a mensagem é a dela, resolve o SLA e tira a Heloísa. O mesmo texto em 12 horas é um envio só. Toda ação leva a chave da tarefa que estava na tela (`chaveDaTarefa`); se ela já foi feita, 409 `tarefa_mudou`. Copiar não registra; "Já enviei" registra.
- **O que sai do celular do número acompanhado** é comparado com as mensagens prontas (`src/lib/whatsapp/inbox/reconhecer.ts`, por palavras, sem IA). Reconheceu: o registro do dia diz qual e a tarefa fica feita. Na dúvida não reconhece, e vale como contato comum.
- **Cadências** (`src/lib/cadencia/padrao.ts`; no banco, `cadencia_config`): no máximo 3 tarefas por etapa, a última é a decisão. Aguardando resposta 1/3/7 dias, Conversa inicial 2/4/7, Aguardando documentação 1/3/7, condomínio Novo 0/2/5. Etapa de análise e negociação não tem cadência: a Mesa pede **"dar notícia"** com 5 dias sem contato.
- **"Respondeu há X"** na Minha mesa e na ficha: o consultor vê só a hora, nunca o conteúdo da caixa (`clientesSemResposta`). "Ok" e "obrigado" não contam.
- **Decidir:** "Manter" não pede anotação; adiar aceita uma data (até 6 meses); "Encerrar e se despedir" é opcional. A despedida aberta a partir dessa tarefa encerra o lead; aberta pelo menu geral do WhatsApp, só registra o contato.
- **Primeiro contato × "Respondeu":** no prazo (até 2 dias úteis), lead novo aparece como primeiro contato; depois disso, quem escreveu volta como "Respondeu", na Mesa e na ficha (`primeiroContatoEnvelheceu`).
- **Encerramento automático** (`cadencia-gc`): no máximo 25 por dia, só decisão parada há 7 dias e sem contato há 7, e **só a partir de 01/02/2027**. Cliente que escreveu nos últimos 90 dias e ficou sem resposta não é encerrado; se essa consulta falha, a rodada para sem encerrar ninguém. Até lá registra `cadencia_encerraria` na Auditoria, sem encerrar.
- **Recomeço da fila** (`scripts/mensagens-2027.ts`): clientes com tarefa vencida voltaram a partir de **05/01/2027**, 5 por dia útil por consultor, sem trocar o responsável nem a etapa. Valores anteriores na Auditoria (`mensagens_2027_aplicadas`). Encerrar parados em lote exige o ok do owner na lista com nomes: em 25/12/2026 ele liberou 41, encerrados como perdido sem mensagem ao cliente (Auditoria, `lote: parados-2026-12-25`).

---

## 23. Piloto de atendimento por IA (decisões do owner, 27/12/2026)

Beta, **só CGI**, só para quem escolhe a Heloísa na tela final da simulação (`/lp-cgi` versão B) ou escreve "Quero seguir com a Heloísa". Quem escolhe o consultor segue as regras de sempre. Código em `src/lib/piloto/`; ficha pronta em `ficha-inter.ts`. Lead de parceiro e condomínio nunca entram.

**Um roteiro só para a Heloísa** (owner, 29/12/2026: "faço um roteiro só, mantendo reunião e lembretes como estão em cada lado"): quem escolheu a Heloísa e quem não escolheu falam com o mesmo prompt (`PROMPT_HELOISA`, em `prompt-heloisa.ts`), as mesmas contas, as mesmas conferências e a mesma legenda da simulação. O que continua diferente é o **caminho**, e mora em `blocoCaminho` (`heloisa.ts`), no contexto de cada cliente: **fora do atendimento por IA**, o sistema oferece os horários de reunião quando as perguntas acabam, e a matrícula e as pendências precisam ser perguntadas, porque decidem essa oferta; **no atendimento por IA**, a conversa vai para os documentos, com lembretes, conferência e aviso de andamento, sem oferta de reunião. O áudio do Gabriel também só sai ali. Promessa que só um dos lados cumpre nunca entra no prompt. **A comparação A/B, a partir de 29/12/2026, mede só o caminho**, não mais o jeito de conversar: não juntar com os números de antes.

- **Chaves:** `PILOTO_IA` na Vercel do CRM (`on` | `off`/vazia | lista de telefones para teste) e `LP_IA_TESTE` na do site (vazia/`off` = todos na versão A; 0 a 100 = % na B). Desligar `PILOTO_IA` devolve quem está no meio do caminho às regras de sempre: o cron `piloto-ia` roda mesmo desligado, grava a saída de cada um e avisa o consultor. A página do cliente continua mostrando o andamento a quem já tinha escolhido.
- **Três exceções às regras do CRM, só no piloto:** (1) no fim da qualificação não oferece reunião: conta o que vem agora (§26) e oferece o link dos documentos; se o cliente pedir uma pessoa, oferece os horários do consultor e sai do piloto; (2) o consultor é avisado da escolha, sem a cobrança do primeiro contato (nem a de 15 minutos do Perfil A); (3) até **3 lembretes** de documentos (1º, 3º e 7º dia, seg–sex das 9h às 17h) e, no dia seguinte ao último, passa ao consultor.
- **O cliente é induzido a chamar** pelo WhatsApp; se não chamar em 10 minutos, a Heloísa manda o convite (`ESPERA_CLIENTE_CHAMAR_MIN`).
- **Só reúne os documentos.** Quem confere e envia aos bancos é uma **pessoa**. Nenhuma integração com o agente de documentos nem com o portal do Inter (owner: pode vir depois; o ponto de encaixe é `avisarSeDocumentosCompletos`). A "Ficha para o Inter", na aba Crédito, só organiza os dados para o consultor digitar.
- **Um áudio com a voz do Gabriel** desde 28/12/2026 (§26); antes o piloto era sem áudio. **SCR não trava** o envio de documentos: a página informa a autorização e o primeiro envio fica registrado (`autorizacao_documentos`, com o texto exibido).
- **O que a Credios diz:** "Atendimento integrado a todos os nossos bancos parceiros" e "Buscamos sempre a melhor proposta para você". Não dizer que a IA está conectada aos sistemas dos bancos nem que a melhor proposta é garantida.
- **Estado na timeline, sem tabela nova:** `piloto_ia` (entrou) e `piloto_ia_saiu` (com `motivo`), lidos pelo **telefone**; vale por 90 dias. Com dois cadastros no mesmo número, a conversa segue na simulação em que ele escolheu a Heloísa por último: `entrarNoPiloto` encerra o outro na mesma transação (`outro_caminho`); cadastro encerrado não conta. **Mudar a etapa à mão** também tira a Heloísa, menos para Documentação enviada e Em negociação (envio ao banco): aí quem conta a novidade ao cliente é ela. **Sai do piloto** quem pede uma pessoa, marca reunião (por qualquer caminho: `agendarReuniao`), pede para parar, ou quando o consultor já conversa com ele ou a chave deixa de valer para ele: o cron grava a saída (`aindaNoPiloto`), e a cobrança de sempre volta. Quem já tem reunião marcada ou pediu para parar não entra.
- **Não saber não tira do piloto:** "não sei" sobre matrícula ou pendência reprova na régua normal, mas aqui segue para os documentos, com o ponto anotado para o consultor (`aConferir` em `sdr/qualificacao.ts`). Qualquer outra reprovação vai para o consultor.
- **A resposta dela não some:** quando o sistema escreve o próximo passo e o cliente perguntou algo ou mandou arquivo na última mensagem, a resposta da Heloísa sai antes (`respostaAntesDoFecho`; vale fora do piloto também). Com reunião marcada, assunto para o consultor fica "anotado para a conversa de {dia e hora}", nunca com um segundo horário.
- **Valem para todo cliente da Heloísa** (não só no piloto): terreno ou lote só recebe a simulação depois de dizer se fica em condomínio e se está quitado com a loteadora (`perguntaAntesDaSimulacao`); quem conta como trabalha tem a ocupação atualizada no cadastro (evento `ocupacao_informada`), e a lista de documentos muda junto; depois de uma recusa, a primeira mensagem dele após a promessa de contato ainda tem resposta.
- **Conversa antes de documento** (owner, 28/12/2026: "o cliente que não confia em nós ou que não vê os benefícios da Credios não vai mandar nenhum documento"): vale para a Heloísa e para o assistente do número do consultor (§19). Os textos moram em `base-credios.ts`: `REGRAS_DE_CONVERSA` (como escrever) e `POR_QUE_A_CREDIOS` (o que contar, um ponto por mensagem: mais de 30 instituições; quem paga é a instituição; sem contrato nem exclusividade; o risco da garantia; os custos que são de outros; o caminho e o prazo), `QUEM_E_A_CREDIOS` (CNPJ, endereço e página de conferência, para quem desconfia) e `DUVIDAS_DELICADAS` (atraso e leilão, consulta ao CPF, idade, CET, outro dono: só o que o site já publica). `pontosJaDitos` lê as nossas mensagens para não repetir nem pular nada; `msgExplicacao` conta só o que faltou. Depois da qualificação, o link sai quando não há dúvida aberta, nunca oferecido em duas mensagens seguidas. **Nunca falar mal de banco por escrito** (nem dos parceiros): cada um tem a sua taxa e o seu jeito de analisar.
- **Ligação só para quem pediu** (ensaio de 28/12/2026: "eu não pedi ligação de ninguém, é assim que começa golpe"): no piloto, dúvida que só o consultor resolve avisa a equipe, e o cliente ouve, uma vez, que pode falar com ele se quiser. Hora e número do consultor só saem quando ele pede uma pessoa. Os horários oferecidos são "por vídeo ou telefone": se ele escolher telefone (`prefereTelefone`), a confirmação diz quem liga e de que número, sem link de vídeo, e os avisos ao consultor dizem que é ele quem liga (`por_telefone` no registro da reunião).
- **O que ela pode afirmar** está em `prompt-heloisa.ts` e `base-credios.ts`: fato novo só com o ok do owner ou se já estiver publicado no site.
- **Pedido de documentos: a lista inteira, e o cliente escolhe o ritmo** (owner, 27/12/2026): a mensagem com o link (e a lista pelo WhatsApp) traz todos os documentos do caso dele, do mais fácil ao mais demorado, e diz que dá para juntar tudo e mandar de uma vez ou ir aos poucos, começando pelo RG ou pela CNH. Vale para todo cliente, não só no atendimento por IA (owner, 29/12/2026): "9 itens" sem dizer quais fazia o cliente perguntar duas vezes. Quem já tem o link recebe a lista primeiro e o link no fim, não o mesmo bloco, e com o **mesmo endereço** enquanto ele valer (`linkJaEnviado`); e o próximo passo (horários, contato) sai em outra mensagem, depois da lista (`respostaEPasso`). Quem já recebeu o link não ouve a oferta dele de novo. A dúvida que vem junto do horário escolhido é respondida antes da confirmação (`respostaAlemDoHorario`), inclusive ao remarcar. Nunca conduzir para "um de cada vez". Escritura no lugar da matrícula é apontada ao cliente.
- **Mandar tudo de uma vez pela página** (`portal/pedido/tudo.tsx`): os arquivos sobem como `outros` (até 40, `MAX_ARQUIVOS_DE_UMA_VEZ`) e a leitura põe cada um no documento certo (cerca de 1 minuto; a página consulta sozinha). O que ela não reconhece, não consegue ler ou tem senha aparece com o motivo na página e na conferência (`semLugar`). Um PDF só com vários documentos diferentes **não** é separado: a página e a Heloísa pedem um arquivo por documento. RG de outra pessoa, de quem é casado e sem o nome do cônjuge no cadastro, entra como o do cônjuge (`destinoDocumento`).
- **Conferência que volta ao cliente** (`conferencia.ts`): quando ele para de enviar (8 minutos, pelo cron `piloto-ia`, ou "Terminei por agora"), recebe **uma** mensagem com o que chegou, o que refazer e o que falta. Só repete se algo mudou (`retrato`). Documento em nome de outra pessoa vira pergunta ao cliente.
- **Andamento:** o link do cliente vale 90 dias e mostra as etapas e os bancos. Marcar "Enviado" ou uma proposta em Bancos e propostas avisa o cliente em 10 minutos, em horário comercial, uma vez por novidade; recusa nunca é avisada pela Heloísa. Pedido já em algum banco não recebe mais lembrete de documentos. Aviso que a Meta recusa é tentado 3 vezes, com 1 hora entre elas; depois disso o consultor recebe um e-mail para avisar ele mesmo. Se o consultor já conversa com ele, a notícia é do consultor.
- **Ninguém fica esquecido:** parou no meio da qualificação por 24 horas, não mandou documentos depois dos 3 lembretes ou está completo há um dia útil sem envio a banco → e-mail ao consultor.
- **Modelos na Meta** (cadastrados em 27/12/2026): `documentos_lembrete_1`, `_2`, `_3` e `andamento_pedido`, com o mesmo texto de `mensagens.ts`. Mudou o texto, cadastre um modelo novo.
- **Quem escolheu e não escreveu** é chamado em 10 minutos mesmo com conversa antiga no número (`proativo.ts`); só conversa da última meia hora segura.
- **Aviso de lead de Perfil A ao consultor** espera 10 minutos quando a tela ofereceu a Heloísa e não sai para quem a escolheu (o consultor recebe o e-mail da escolha).
- **Lembrete não atropela promessa:** com contato prometido em aberto, não há lembrete. Quem já mandou algum documento recebe o texto que lista o que falta (modelo 2) já no primeiro lembrete.
- **Página do cliente (`/portal`)** usa as cores e a fonte do site (`[data-portal="cliente"]` em `globals.css`, Instrument Sans em `src/app/fonts/`), não os tokens do CRM.
- **Marca na Lista e no Kanban** (owner, 27/12/2026): quem escolheu a Heloísa leva a etiqueta "IA" ao lado do nome, para sempre: azul enquanto ela conduz, só o contorno quando o caso já é do consultor (o motivo aparece ao passar o mouse). Em ＋ Filtro → "Atendimento por IA": `?atendimento=ia` (todos que escolheram) ou `ia-agora` (com ela agora). Regra em `etiquetaIa` (`regras.ts`), consulta em `piloto/etiqueta.ts`. Marketing não vê a etiqueta nem o filtro, porque é informação do atendimento.
- **Medida do teste:** documentação inicial completa em até 14 dias e, igual para os dois lados, pedido enviado a banco em até 14 dias, versão A contra B. Contar só cadastros com origem Meta e `experimento = lp_cgi_ia`, com a primeira versão de cada telefone.

---

## 24. Link de simulação do condomínio (decisões do owner, 28/12/2026)

O síndico simula sozinho em `/condominio/[token]` (público): digita o valor, escolhe quando começa a pagar e o prazo, vê a parcela final de cada prazo, baixa o PDF, manda no WhatsApp para o conselho, vê os documentos e copia uma sugestão de texto para a ata. Só condomínio. Migration **0067** (`condominio_links`).

- **Nunca automático.** A equipe gera na ficha (aba Crédito) e define a taxa de cada prazo; o formulário abre com os prazos e juros de `/configuracoes/simulacao-condominio` (de fábrica, 6, 12, 18, 24, 36, 48 e 60 meses, de **2,80% a 2,35% ao mês**, `TAXAS_PADRAO_CONDOMINIO`). Um link por lead: mudar as taxas mantém o endereço e **renova os 60 dias**; desativar mata o endereço (gerar de novo cria outro). Marketing não vê; gerar exige `lead.update`; lead encerrado não gera, e o link que já existia continua aberto até vencer ou alguém desativar.
- **Conta única** em `src/lib/condominio/simulacao.ts` (página, PDF, WhatsApp, ata e prévia do formulário). Carência = dias até a **1ª parcela** (30, 60 ou 90): 30 é a Price comum; 60 e 90 capitalizam 1 e 2 meses de juros; o número de parcelas não muda. A parcela mostrada é a final, com o **total** logo abaixo (é o que o condomínio mais olha). **Valor por unidade desligado por padrão** (owner, 28/12/2026): só entra na página, no PDF e no WhatsApp se o síndico pedir em "Ver o valor por unidade"; o número do cadastro só já vem escrito no campo.
- **Sem IOF:** o contrato é de **antecipação de receita condominial**. O texto é `SEM_IOF`; não escrever que é "igual a um empréstimo" nem "isento". Sem imposto nem tarifa, o CET é a própria taxa.
- **Palavras num lugar só:** `src/lib/condominio/textos.ts` (documentos, avisos, WhatsApp, ata). Valem as regras do §14: nada de fundo, banco, financiador ou "melhor proposta" (teste em `tests/condominio-textos.test.ts`). "Proposta válida até" vem sempre com `SUJEITA` (análise da Credios e assembleia): sozinha, parece crédito aprovado.
- **Documentos.** Para aprovar: CNPJ, convenção, **balancetes dos últimos 3 meses**, extratos dos últimos 3 meses **só se o condomínio tiver conta própria** e relatório detalhado da inadimplência. Sem conta própria (bem comum), os balancetes da administradora bastam: ela não costuma dar extrato (owner, 28/12/2026). Para assinar e liberar: ata registrada de eleição do síndico e ata que aprovou o crédito, com valor e parcelas. A lista vale para a página, os PDFs (inclusive o do parceiro) e a mensagem pronta C3. A ordem é análise da Credios primeiro, assembleia depois. A página não recebe arquivos: o síndico manda pelo WhatsApp de quem atende.
- **Passo a passo em PDF** (uma página, com o nome do condomínio), na mesma aba, com ou sem link.
- **Privacidade:** a página leva só o nome do condomínio, o CNPJ (no texto da ata e no PDF), o número de unidades, a finalidade (só da lista fechada), o valor de partida, as condições e o nome e número de trabalho de quem atende; sem índice de busca. O token fica no banco em claro, porque a equipe copia o mesmo endereço de novo, mas os eventos do link (timeline, audit log e conector) nunca o citam. Abertura não conta como contato.
- **IOF fora do link:** o simulador do parceiro e a "Simulação do fundo" também saem sem IOF no condomínio (28/12/2026). As taxas do link e do simulador do parceiro têm **uma fonte só**, editável em `/configuracoes/simulacao-condominio` (`condicoesCondominio()`; começa em 2,80% a 2,35%): mudar ali vale para os próximos links e simulações, e o link já gerado guarda os dele. A "Simulação do fundo" segue com 2,3%.

---

## 25. Parceiros pela Heloísa e portal revisado (decisões do owner, 28/12/2026)

Plano em `docs/plano-parceiros-heloisa.md`, conversas de exemplo em `docs/conversas-parceiros.md`. Migration **0068**.

- **Comissão do parceiro** (`src/lib/parceiros/comissao-regras.ts`, fonte única do contrato, do portal, da Heloísa e do CRM): garantia de imóvel **1,5% até R$ 1 milhão, inclusive, e 2% acima**, sobre a operação inteira; condomínio **3,5%** em qualquer valor. Percentual vazio no cadastro = tabela (nunca 3%); preenchido = combinado com aquele parceiro. **Quem já assinou fica com o percentual do contrato dele**, e o contrato que vale é o da data da indicação. Não reemitir contrato em massa. Regra ilegível nunca vira um padrão: a tela pede conferência.
- **Percentual nunca aparece em página aberta** (site e cadastro). Aparece na conversa, no contrato e no portal com login.
- **Todos os tipos de parceiro.** CNPJ de prestação de serviço com intermediação é o preferido; **CPF é aceito para começar**, e a conversa, o cadastro e o contrato avisam que volume considerável exigirá CNPJ para a nota fiscal. A atividade do CNPJ é declaração do parceiro (`atividade_intermediacao`) e nunca bloqueia. Não afirmar CNAE nem o número que define "considerável": o aviso ao admin usa `limite_volume_cpf_centavos`, vazio = sem aviso.
- **Contrato v7** (`montarModeloV7`): faixa de comissão com exemplo, cláusula de CPF e CNPJ, e nada de financiador no contrato só de condomínio. As regras vão gravadas em `parceiro_contratos.comissoes_regras`. Contrato emitido sozinho tem `origem` `autocadastro` ou `heloisa`. **A contra-assinatura da Credios continua humana.** Mudou cláusula → v8, nunca editar a v7 depois da primeira assinatura.
- **Cadastro** (`src/lib/parceiros/cadastro.ts`): porta única da página `/portal-parceiro/cadastro`, da Heloísa, do formulário do site e do cadastro manual, com trava na transação (`travarCadastro` antes de procurar), porque a tabela não tem índice único. Caminho novo que crie parceiro passa por ela. O cadastro feito pela própria pessoa só completa o que está vazio, nunca troca dado, e responde **a mesma coisa** exista ou não o cadastro. **Só o e-mail já gravado prova quem é a pessoa**: se bater apenas o telefone ou o documento, se algum dado divergir ou se o cadastro estiver como perdido, nada muda e a equipe confere. Limites por IP (IPv6 por bloco /64), por e-mail e no total ficam no banco (`parceiro_tentativas`, só o hash). O aceite do uso dos dados fica em `metadata.aceite` do evento, com a versão do texto.
- **Contato de relacionamento** (`contato.ts`; escolhido em Parceiros → Configurações): o rosto do relacionamento é o Gabriel, com foto (`public/equipe`), WhatsApp de trabalho e e-mail. **Não muda quem atende os clientes do parceiro**, que segue sendo o responsável da carteira.
- **Portal:** boas-vindas depois da assinatura, dúvidas frequentes dos dois produtos (`duvidas.ts`; toda resposta tem fonte no repositório) e dois simuladores, que pedem só o produto habilitado; indicar cliente exige contrato. Condomínio usa a conta e os juros do link do síndico (§24); garantia de imóvel usa a conta da proposta do CRM (`buildProposta`), com o limite mais restrito entre `prequal.ts` e `LTV_MAX`. Cada simulação fica congelada em `parceiro_simulacoes`.
- **Heloísa para parceiros** (`src/lib/whatsapp/parceiros/`, importar só de `index.ts`): módulo separado; `responder.ts` não sabe dele. O webhook tenta esse caminho antes do de cliente. **Quem quer crédito nunca cai aqui**: sinal de crédito próprio vence qualquer "parceiro" ou "comissão". Entra quem está em `parceiros`, quem já está na conversa e quem fala claramente em parceria (`intencao.ts`, por palavras, sem IA); frase ambígua, ou pedido de crédito em andamento, gera uma pergunta só ("é sobre um crédito para você ou sobre ser parceiro?"). Mudou a regra → acrescente a frase em `tests/heloisa-parceiros-intencao.test.ts` e confira contra as mensagens reais (em 28/12/2026: 2.153 mensagens de 288 clientes, nenhuma confundida).
  - O código conduz (o que perguntar, o cadastro, o link, o contrato). A IA só lê a mensagem e preenche campos: **tudo que o parceiro recebe é texto nosso** (`textos.ts`, `base.ts`), e o que a base não responde vai para a equipe. Fato novo entra em `base.ts` só com o ok do owner.
  - O cadastro só é gravado com um "sim" curto e inteiro ao resumo (`confirmacao.ts`, sem IA), que também autoriza o uso dos dados. Mudou a frase da autorização → mudar `VERSAO_ACEITE_CONVERSA`. Limite por dia: 3 por e-mail, documento e telefone, 30 no canal todo (`limitesDoCadastro`; suba antes de uma campanha). Até lá, os dados ficam em `parceiro_conversas`.
  - Mensagem que o WhatsApp recusou não conta como dita: o cron reenvia uma vez e, se falhar de novo, a equipe recebe e-mail. Pedido de apagar os dados vai para a equipe.
  - **Com a equipe:** responder pela caixa de entrada cala a Heloísa, e "Devolver para a Heloísa" a chama de volta. Ela também volta sozinha depois de 3 dias sem retorno da equipe, ou 7 se alguém já conversava. "Pare" vale como no §21.
  - **Caixa de entrada** (§19): a conversa mostra situação e etapa, e só conta em "Esperando" quando está com a equipe. Excluir a conversa apaga também os dados coletados nela.
  - **Lembretes** (cron `/api/cron/heloisa-parceiros`, de hora em hora, em horário comercial): no máximo 2 por etapa.
  - **É o parceiro quem chama a Heloísa** (owner, 28/12/2026): a tela final do cadastro e os e-mails (convite, boas-vindas, lembrete do contrato e a resposta do formulário do site) levam o link do WhatsApp dela com a mensagem pronta (`src/lib/portal-parceiro/heloisa.ts`; a frase é reconhecida sem a IA). Ela só escreve primeiro a quem se cadastrou pela página e não chamou em **um dia útil inteiro** (10 horas de atendimento, `deuTempoDeChamar`), **uma vez só**, conforme o que falta: criar a senha, assinar ou boas-vindas. Não chama quem está com a equipe, pediu para parar, é cliente em andamento ou recebeu e-mail de lembrete nas últimas 24 horas. O convite só aparece com a chave em "ligada para todos".
  - Quem escreve "já fiz o cadastro" de outro número não recomeça o roteiro (`jaCadastrou`): ouve que o próximo passo está no e-mail.
- **Chaves:** Parceiros → Configurações: Heloísa (desligada, ligada ou lista de telefones para teste) e cadastro pelo portal. Modelos do Meta em `modelos-meta.ts`: os quatro aprovados em 28/12/2026: `parceiro_cadastro_recebido` (quem não chamou e ainda não criou a senha), `parceiro_continuar_cadastro` (categoria marketing, o Meta não aceita como utilidade), `parceiro_contrato_assinar` e `parceiro_boas_vindas`. Sem `aprovadoEm`, o aviso sai por e-mail ou não sai. Se o Meta pausar um, `HELOISA_PARCEIROS_MODELOS` na Vercel passa a listar só os que podem sair (`off` = nenhum). Mudou o texto → cadastrar modelo novo com outro nome.

---

## 26. Conversa por texto, um áudio só e o simulador (decisões do owner, 29/12/2026)

"Ninguém liga se é um agente; o problema é a conversa não parecer feita por gente. Agente que dá aviso desnecessário é chato." Vale para o assistente do número do Gabriel (§19) e para a Heloísa (§23), a mesma para todo cliente desde 29/12/2026.

**Um áudio só**
- `assets/audios/como_funciona.ogg` (49 s, voz do Gabriel clonada por ele no ElevenLabs), igual nos dois números. Os outros 11 saíram em 29/12 ("bem robóticos"): **não criar outro sem ele pedir**. O texto exato e como regravar estão em `src/lib/whatsapp/audios/roteiros.ts`; nada é gerado na hora.
- **Quando** (`regras.ts`, `decidirAudio`): na hora, se ele pergunta como funciona, quem é a Credios ou se é banco; **logo depois do primeiro link dos documentos** (ou na oferta do link), que é quando ele quer saber o que acontece em seguida; fora disso, quando a conversa engatou. Nunca no meio de uma conta, com desconfiança, proposta na mão, susto com o preço, ocupado ou se despedindo, nem depois de o texto já ter contado o mesmo.
- **Limites:** uma vez por cliente (somando os dois números; os retirados contam), das 7h às 22h, nunca para quem prefere texto nem com "sem áudio" na orientação. Só com a voz do dono do número (`vozDoDono`). Se o arquivo não subir ao Meta, tudo sai por escrito.
- **Ordem:** texto, áudio, pergunta. Com o link dos documentos, o link vai antes. No número do Gabriel espera o tempo de gravar (até 45 s). A Heloísa apresenta o áudio como do Gabriel.
- Caixa de entrada: o microfone (só na aba do Gabriel) deixa ouvir e mandar à mão. Chave `AUDIOS_VOZ` na Vercel: vazia = todos; `off`; lista de telefones. Formato: OPUS, mono, até 512 KB.

**Como a conversa é escrita**
- As regras moram em `REGRAS_DE_CONVERSA` (`base-credios.ts`), comuns aos dois; o roteiro da Heloísa está em `prompt-heloisa.ts`, um só para os dois caminhos (§23). Regra nova entra ali, no lugar de outra: prompt que só cresce volta a dar cara de robô.
- **Sem frase colada pelo sistema** quando a IA já respondeu: a passagem para os documentos é escrita por ela (`seguir` em `heloisa.ts`; `msgExplicacao` é só a reserva), e pedido de pessoa, reunião e conferência aproveitam a resposta dela. Aviso que o cliente não pediu (garantia, "é estimativa", "está em análise") não sai: há conferência em código (`momento.ts`) com uma segunda tentativa.
- **Contas prontas no contexto** (`tabelaDeParcelas`): parcela por prazo, quitação e total até ali (12, 18, 24, 36, 60 e 120 meses), Price e SAC, um exemplo com IPCA de 4% e o CET. A IA não calcula de cabeça; número fora da lista é recusado no assistente.
- **Respostas do owner** (29/12/2026; `CONDICOES_DA_OPERACAO` em `base-credios.ts`, o mesmo texto no assistente e na Heloísa):
  - **Renda de outra pessoa:** qualquer pessoa pode compor (sócio, parente); alguns bancos só aceitam cônjuge ou parente de primeiro grau.
  - **Parcela fixa, sem IPCA:** existe e é mais difícil de aprovar; a partir de 1,5% ao mês, em média 1,7% (`TAXA_FIXA_AM`). A conversa usa essas taxas, **não** a faixa pré-fixada de Configurações (1,39% a 1,99% em 29/12), que segue valendo só para a proposta. CET e renda de referência (parcela em até 30%) vão prontos no contexto.
  - **Avaliação do imóvel:** depois da análise aprovada e do ok do cliente; apartamento a distância, os demais com vistoria. O banco paga e inclui no contrato; não saiu ou desistiu antes de assinar, o cliente não paga nada. Custa em média R$ 5 mil (`AVALIACAO_MEDIA`), dito só a quem pergunta o valor. A proposta e a simulação de CGI (CRM, Heloísa e portal do parceiro) somam IOF, seguros e **2% do crédito para avaliação e cartório**, financiados junto, como o simulador interno do site (owner, 29/12/2026). O percentual é do admin em Configurações → Proposta (CGI) (`despesasPct`; 0 tira da conta) e fica gravado em cada proposta (`despesas_pct`): **a que já saiu não muda**, e a conversa usa o que valia na última proposta do cliente (`configDaConversa`). O que ficou fora da conta o PDF diz como "Não está nesta conta", nunca "pago à parte" (`notaDaConta`). Simulação do fundo e condomínio não somam despesas.
  - **Quitar ou adiantar:** sem multa nem tarifa, no CPF e no CNPJ, com desconto total dos juros futuros.
  - **Documento do cônjuge:** sem ele o banco não responde; os outros documentos podem ir adiantando.
  - **Nome negativado** (CPF, sócios ou CNPJ): não impede; os bancos veem o crédito como troca de dívida cara por uma só, mais barata e longa. Só empresa já falida fica muito difícil. Dívida com a Receita e penhora continuam com o consultor (§16, pré-análise), e até ele responder a IA não orienta a pagar, parcelar nem esperar.
  - **Carência:** até 90 dias, padrão 30, juros correndo. Cartório: não mudou, vem por escrito na proposta.
- **Não escrever "pedido"** em texto para cliente, parceiro ou tela (owner, 29/12/2026): "solicitação", "proposta" ou "simulação". Exceções: páginas jurídicas e os modelos aprovados na Meta que ainda têm a palavra (`abertura_heloisa_2026_12`, `documentos_lembrete_2` e `_3`, `andamento_pedido` e o de cadastro incompleto de parceiro); trocar exige cadastrar modelo novo.
- **A legenda da simulação conta a parcela** (`legendaComParcela`) e não repete o que a conversa já explicou. Texto longo e pedido de documentos saem em duas mensagens.
- O assistente do número **não pausa** mais ao completar os documentos nem em dúvida que ele não sabe responder (`em_aberto`): segue conversando e o consultor recebe um e-mail. Consultor escreveu na conversa, o assistente sai, como antes, menos na mensagem que **abre** a conversa (`abrindoConversa`).
- **Primeira mensagem ao ligar** (29/12/2026): o diálogo do assistente manda a mensagem que abre a conversa. Se o CRM não tem mensagem do cliente (ele escreveu antes de o número ser conectado), quem decide a janela é o Meta; recusou, o dono manda pelo celular e o assistente continua ligado. Tudo roda na Vercel: não depende de computador ligado.
- Imóvel do marido ou da esposa (`DONO_CONJUGE`): o RG dessa pessoa é pedido uma vez só.

**Telefone e e-mail do cônjuge** (decisões do owner, 29/12/2026)
- Os bancos sempre pedem no cadastro, então o item (`CHAVE_CONTATO`, `lista.ts`) está em **toda** lista de quem é casado, tem união estável ou soma a renda de outra pessoa: página do cliente (as duas versões), mensagens, Heloísa, assistente e CRM.
- **Sempre com o aviso** de que é só para o cadastro: nem a Credios nem os bancos ligam ou escrevem para o cônjuge. Texto único em `ninguemProcura()`; lugar novo que solicite o contato usa a mesma função. **Nunca** usar esse contato para falar com a pessoa (mensagem, e-mail, aviso ou automação).
- É dado, não arquivo (`dado: true`): preenche-se na página, por escrito na conversa ou por cartão de contato do WhatsApp, e fica em `leads.conjuge_whatsapp`/`conjuge_email` (`registrarContatoConjuge`, com evento `contato_conjuge_informado`). A página mostra o contato mascarado.
- **Não segura a análise:** "documentos completos", pré-análise e contadores (8/8) olham só os documentos. Depois que a solicitação foi aos bancos, ninguém mais solicita o contato ao cliente; ele continua visível no CRM.
- **"Copiar lista"** (ficha do lead, aba Documentos): copia o que falta daquele cliente, pronto para colar no WhatsApp, com o aviso acima (`textoListaParaCopiar`). O link continua no botão ao lado.

**Simulador de clientes** (`scripts/simulador/`): 16 clientes inventados conversam com o código de verdade (banco local em memória, WhatsApp e e-mail interceptados, nada sai para a internet além da IA), e um revisor dá nota de naturalidade e utilidade e aponta frase por frase o que soou robótico. **Rode antes de mudar prompt de conversa**, compare com a rodada anterior e leia as conversas, não só a nota.
- `cd scripts/simulador && npm i` (1ª vez) e `ANTHROPIC_PROFILE=credios-agentes node rodar.mjs <rodada> [ids|consultor|heloisa]` (cerca de 4 min e US$ 6 nos 16); `node rodar.mjs comparar <antes> <depois>`; `node ler.mjs <rodada> <ids>`; `node problemas.mjs <rodada>`. As rodadas ficam só na máquina (`rodadas/`, fora do git). Nunca usar cliente de verdade.

---

## 27. Autorização de consulta de crédito (SCR) no simulador (decisões do owner, 29/12/2026)

- A última tela do simulador do site traz, em letra miúda logo **acima** do botão, a autorização de consulta ao SCR; concluir é aceitar. **O texto nunca cita uma instituição específica**: fala em "instituições de crédito parceiras", com link para `/instituicoes-parceiras`.
- **O aceite fica registrado** na ficha como `evento_sistema` (`kind: autorizacao_credito`, `src/lib/leads/autorizacao-credito.ts`): texto lido, versão, hora do servidor, IP, navegador, CPF e a lista de parceiras publicada naquele dia. Texto, hora e lista são montados pelo servidor do site; o navegador só informa a versão. Bloco fora do formato é ignorado, nunca derruba o lead. Não sai pelo conector do Claude.
- Mudou o texto: versão nova em `src/lib/autorizacao-credito.ts` do site, mantendo as antigas.
- **Só conclui com o texto na tela** (revisão de UX, 29/12/2026): o Enter e a tecla do teclado do celular não enviam se a frase estiver fora da tela; a página rola até ela e o foco vai ao botão. O link guarda as respostas (sem CPF e e-mail), porque no navegador do Instagram e do Facebook ele pode abrir na mesma aba.
- Só cobre quem conclui o simulador. Lead criado à mão, cônjuge que compõe renda e clientes anteriores a esta data **não** têm o aceite.
