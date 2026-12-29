# Conector do Claude (só leitura)

O consultor pergunta ao Claude sobre os leads dele e o Claude consulta o CRM na hora. O conector **não grava nada** e só enxerga os leads do consultor que autorizou.

## O que ele vê

| Ferramenta | O que traz |
|---|---|
| Minha mesa | Fila agora/hoje/decidir, com motivo e mensagem sugerida, e as reuniões de hoje |
| Buscar leads | Lista por nome, telefone, e-mail, etapa e produto |
| Ficha do lead | Contato, renda declarada, operação, imóvel, qualificação da Heloísa, reuniões, anotações |
| Histórico do lead | Atividade e conversa de WhatsApp, juntando o número da Credios e o do próprio consultor |
| Conversas do WhatsApp | Conversas do número do consultor com os leads dele: última mensagem e quem está sem resposta |
| Minhas reuniões | Próximas reuniões |

**Fica de fora:** CPF (também o do cônjuge e o do síndico), score, cadastro do bureau, pré-análise, banco aprovador, valor liberado e comissão. CPF e número de score escritos no meio de uma conversa ou anotação são trocados por "[CPF omitido]" e "[omitido]". Nome de banco escrito por uma pessoa numa anotação ou conversa continua aparecendo.

**WhatsApp do consultor:** só o número corporativo dele, ligado ao CRM em `WHATSAPP_NUMEROS_MONITORADOS`, e só as conversas com telefone de lead dele. Limites: começa na data em que o número foi ligado (o do Rodrigo, 04/12/2026); o que ele envia pelo WhatsApp para Windows não chega ao CRM (pelo celular e pelo WhatsApp Web, chega); foto e PDF aparecem como etiqueta, sem o conteúdo; áudio aparece transcrito. Consultor sem número ligado vê só a conversa da Heloísa.

**Quem usa:** só consultor ativo e sem verificação em duas etapas. O login do conector não carrega a segunda etapa; aceitar o admin seria um jeito de entrar só com a senha.

## Como ligar

Nesta ordem:

1. **Banco.** Aplicar `db/migrations/0065_fecha_acesso_direto.sql` no SQL Editor do Supabase. A conferência no fim deve dar `tabelas_abertas = 0`, `consultor_le_comissao = false`, `tempo_real_ok = true`. Sem isso, não ligar o conector: o login dele também serviria para ler e alterar as tabelas direto.
2. **Publicar o código** (sem `MCP_OAUTH_CLIENT_ID` o conector fica desligado e responde 404).
3. **Supabase → Authentication → OAuth Server:** ligar o OAuth 2.1 e pôr em *Authorization Path* `/oauth/consent`. Em *URL Configuration*, o *Site URL* precisa ser `https://crm.credios.com.br`. Se houver opção de registro dinâmico de clientes, deixar desligada.
4. **Supabase → Authentication → OAuth Apps → Add a new client:** nome `Claude`, *Redirect URI* `https://claude.ai/api/mcp/auth_callback`, tipo *Confidential*, *Token Endpoint Auth Method* `client_secret_post` (o padrão, `client_secret_basic`, não funciona com o Claude). O segredo aparece uma vez só.
5. **Vercel:** criar `MCP_OAUTH_CLIENT_ID` com o Client ID (não é o segredo) e publicar de novo.
6. **Claude:** adicionar um conector personalizado com o endereço `https://crm.credios.com.br/api/mcp`, login OAuth, "seu próprio cliente OAuth", Client ID e segredo. No plano Team quem adiciona é o dono da organização (Configurações da organização → Conectores); depois cada consultor clica em conectar e entra com o login dele do CRM.

Se a pessoa autoriza e o Claude responde "não conseguiu concluir a conexão", ver o motivo no Supabase em Logs → Auth, buscando por `oauth/token`. Em 28/12/2026 foi o método de autenticação: o Claude usa `client_secret_post` e o cadastro estava em `client_secret_basic`. Trocar o método não muda o segredo.

## Como desligar

- **Para todos:** apagar `MCP_OAUTH_CLIENT_ID` na Vercel e publicar de novo, ou apagar o cliente no Supabase.
- **Para uma pessoa:** desativar o usuário no CRM. Vale na chamada seguinte.

## Onde está o código

`src/lib/mcp/regras.ts` (quem entra e o que sai), `acesso.ts` (confere o login), `consultas.ts` (o que é lido), `servidor.ts` (ferramentas), `src/app/api/mcp`, `src/app/.well-known/oauth-protected-resource` e a tela `src/app/(auth)/oauth/consent`. Testes: `tests/mcp-*.test.ts`.
