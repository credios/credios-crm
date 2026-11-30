# Números de uso — 30/11/2026

> **Anexo 4 do [plano de design e experiência do CRM](../plano-design-ux-crm.md).** Levantamento no banco de produção, feito só com `SELECT` numa transação de leitura. Colunas `d30` e `d90` são contagens dos últimos 30 e 90 dias. Os 3 acessos a relatórios com data de 30/11 (perfil admin) foram as capturas de tela desta análise: desconte-os.

```text


## Usuários por perfil
perfil | ativo | n
admin | true | 1
consultor | true | 1
marketing | true | 1

## audit_log por ação (30d / 90d / total / última / usuários distintos em 90d)
acao | d30 | d90 | total | ultima | usuarios_90d
lead_status_mudou | 114 | 188 | 1542 | 2026-11-30 | 2
lead_enriquecido_webhook | 45 | 147 | 778 | 2026-11-27 | 0
lead_criado_webhook | 40 | 133 | 851 | 2026-11-27 | 0
interacao_criada | 60 | 108 | 1214 | 2026-11-27 | 2
lead_atribuido | 13 | 31 | 415 | 2026-11-27 | 1
reuniao_desfecho | 5 | 26 | 61 | 2026-11-29 | 2
relatorio_acessado | 3 | 20 | 730 | 2026-11-30 | 2
sla_alertas_disparados | 9 | 20 | 112 | 2026-11-23 | 0
lead_desqualificado_prequal_site | 6 | 20 | 64 | 2026-11-24 | 0
lead_editado | 4 | 6 | 156 | 2026-11-29 | 2
lead_excluido | 5 | 5 | 158 | 2026-11-13 | 1
proposta_gerada | 0 | 4 | 58 | 2026-10-22 | 2
simulacao_fundo_gerada | 1 | 4 | 4 | 2026-11-23 | 1
lead_anotacao_criada | 1 | 2 | 69 | 2026-11-12 | 1
documento_baixado | 2 | 2 | 44 | 2026-11-27 | 1
lead_valores_revisados | 0 | 2 | 19 | 2026-10-15 | 1
score_consultado | 1 | 1 | 17 | 2026-11-29 | 1
lead_criado_manual | 1 | 1 | 9 | 2026-11-03 | 1
lead_criado_portal_parceiro | 0 | 1 | 1 | 2026-10-13 | 0
parceiro_portal_convite_em_lote | 0 | 1 | 1 | 2026-10-13 | 1
simulacao_gerada | 0 | 0 | 199 | 2026-07-07 | 0
lead_banco_atualizado | 0 | 0 | 66 | 2026-08-31 | 0
portal_link_gerado | 0 | 0 | 19 | 2026-08-31 | 0
tarefas_diarias_geradas | 0 | 0 | 16 | 2026-05-25 | 0
tarefas_atrasadas_notificadas | 0 | 0 | 15 | 2026-05-22 | 0
template_editado | 0 | 0 | 14 | 2026-06-22 | 0
duplicidade_resolvida | 0 | 0 | 11 | 2026-07-09 | 0
login | 0 | 0 | 10 | 2026-08-31 | 0
valores_confirmados | 0 | 0 | 6 | 2026-07-31 | 0
template_criado | 0 | 0 | 4 | 2026-06-03 | 0
usuario_editado | 0 | 0 | 3 | 2026-05-02 | 0
template_excluido | 0 | 0 | 2 | 2026-05-06 | 0
templates_reordenados | 0 | 0 | 2 | 2026-05-02 | 0
usuario_convidado | 0 | 0 | 2 | 2026-06-15 | 0
tarefa_concluida | 0 | 0 | 2 | 2026-05-02 | 0
status_reordenado | 0 | 0 | 2 | 2026-05-21 | 0
logout | 0 | 0 | 2 | 2026-06-18 | 0
usuario_excluido | 0 | 0 | 1 | 2026-05-02 | 0
score_solicitado | 0 | 0 | 1 | 2026-07-23 | 0
lead_anotacao_editada | 0 | 0 | 1 | 2026-05-12 | 0
score_solicitacao_aprovada | 0 | 0 | 1 | 2026-07-23 | 0
regra_editada | 0 | 0 | 1 | 2026-05-11 | 0
status_criado | 0 | 0 | 1 | 2026-05-21 | 0
status_desativado | 0 | 0 | 1 | 2026-05-02 | 0
regra_criada | 0 | 0 | 1 | 2026-05-02 | 0
portal_link_enviado_email | 0 | 0 | 1 | 2026-08-31 | 0
task_config_upsert | 0 | 0 | 1 | 2026-05-02 | 0

## relatorio_acessado por tipo e perfil (30d / 90d / última)
tipo | perfil | d30 | d90 | total | ultima
executivo | admin | 1 | 1 | 86 | 2026-11-30
gerencial | admin | 1 | 12 | 474 | 2026-11-30
gerencial | marketing | 0 | 0 | 33 | 2026-08-24
meu_desempenho | admin | 1 | 2 | 94 | 2026-11-30
meu_desempenho | consultor | 0 | 5 | 42 | 2026-10-05
meu_desempenho | marketing | 0 | 0 | 1 | 2026-06-15

## Atividade no audit_log por perfil (30d / 90d / última)
perfil | d30 | d90 | ultima
admin | 45 | 119 | 2026-11-30
consultor | 165 | 282 | 2026-11-27
marketing | 0 | 0 | 2026-08-31

## Interações humanas por tipo (30d / 90d / total / última)
tipo | d30 | d90 | total | ultima
mudanca_status | 116 | 208 | 1537 | 2026-11-30
contato | 49 | 88 | 896 | 2026-11-27
mudanca_atribuicao | 13 | 31 | 409 | 2026-11-27
reuniao | 5 | 26 | 61 | 2026-11-29
evento_sistema | 6 | 17 | 591 | 2026-11-29
whatsapp_enviado | 10 | 12 | 425 | 2026-11-19
whatsapp_recebido | 1 | 8 | 88 | 2026-11-12
ligacao | 0 | 0 | 35 | 2026-08-12
email | 0 | 0 | 8 | 2026-07-17
anotacao | 0 | 0 | 4 | 2026-07-24

## Eventos de sistema por kind (30d / 90d / total / última) — top 60
kind | d30 | d90 | total | ultima
(sem kind) | 144 | 428 | 2349 | 2026-11-30
proposta_faixa_gerada | 3 | 7 | 61 | 2026-11-29
documento_lido | 7 | 7 | 7 | 2026-11-26
simulacao_fundo_gerada | 1 | 4 | 4 | 2026-11-23
score_consultado | 1 | 1 | 199 | 2026-11-29
alerta_documentos_completos | 1 | 1 | 1 | 2026-11-26
pre_analise | 1 | 1 | 1 | 2026-11-26
aviso_consultor_whatsapp | 1 | 1 | 1 | 2026-11-29
simulacao_gerada | 0 | 0 | 198 | 2026-07-07
cadastro_pf_consultado | 0 | 0 | 186 | 2026-08-29
score_gate | 0 | 0 | 88 | 2026-08-30
conversao_gate | 0 | 0 | 21 | 2026-08-30
valores_confirmados | 0 | 0 | 6 | 2026-07-31
score_solicitado | 0 | 0 | 1 | 2026-07-23
portal_complementos | 0 | 0 | 1 | 2026-07-15

## Leads por status e produto (agora)
status | produto | n | sem_dono
desqualificado | CGI | 410 | 180
perdido | CGI | 273 | 0
conversa_inicial | CGI | 40 | 0
aguardando_resposta | CGI | 35 | 2
novo | CGI | 27 | 25
aguardando_documentacao | CGI | 11 | 0
fechado | CGI | 10 | 0
em_negociacao | CGI | 5 | 0
reuniao_agendada | CGI | 3 | 0
conversa_inicial | CONDOMINIO | 2 | 0
novo | CONDOMINIO | 1 | 1

## Pool sem consultor em status novo: idade
n | mais_30d | mais_90d | mais_antigo
26 | 25 | 6 | 2026-08-29

## Leads criados por mês (últimos 6) e por via
mes | total | manuais
2026-05 | 4 | 0
2026-06 | 121 | 2
2026-07 | 152 | 3
2026-08 | 184 | 0
2026-09 | 46 | 0
2026-10 | 47 | 0
2026-11 | 38 | 1

## Tabelas de feature (total / 30d / 90d / última)
tabela | total | d30 | d90 | ultima
saved_lead_views | 1 | 0 | 0 | 2026-06-03
score_solicitacoes | 1 | 0 | 0 | 2026-07-23
duplicidades_pendentes | 12 | 0 | 1 | 2026-10-31
lead_bancos | 113 | 3 | 5 | 2026-11-17
lead_anotacoes | 80 | 1 | 2 | 2026-11-12
lead_documentos | 283 | 7 | 55 | 2026-11-26
lead_portal_tokens | 561 | 34 | 127 | 2026-11-27
reunioes | 104 | 9 | 43 | 2026-11-27
sla_alertas | 145 | 8 | 19 | 2026-11-23
consultas_score | 199 | 1 | 1 | 2026-11-29
google_ads_conversions | 7 | 0 | 1 | 2026-10-15
capi_eventos | 0 | 0 | 0 | —
parceiros | 58 | 8 | 29 | 2026-11-25
parceiro_interacoes | 98 | 8 | 52 | 2026-11-25
parceiro_comissoes | 0 | 0 | 0 | —
parceiro_simulacoes | 0 | 0 | 0 | —
parceiro_usuarios | 17 | 0 | 17 | 2026-10-13
parceiro_sessoes | 6 | 0 | 6 | 2026-10-13
lead_condominio | 3 | 2 | 3 | 2026-11-24
tracking_unknowns | 28 | 0 | 1 | 2026-10-04
regras_roteamento | 4 | 3 | 3 | 2026-11-29
mensagens_template | 38 | 0 | 8 | 2026-10-20
cadencia_config | 4 | 0 | 1 | 2026-10-20
status_lead_config | 11 | 0 | 0 | 2026-06-30

## Duplicidades pendentes (abertas)
abertas | resolvidas
1 | 11

## Regras de roteamento
nome | ativa | acao | prioridade
Férias do Gabriel → Rodrigo (até 23/12) | true | atribuir_usuario | 1000
Perfil A1 → Gabriel | true | atribuir_usuario | 100
Perfil A2 → Rodrigo | true | atribuir_usuario | 90
AR -> Gabriel | true | atribuir_usuario | 10

## Negociação bancária por mês (últimos 6)
mes | n
2026-06 | 23
2026-07 | 34
2026-08 | 10
2026-10 | 2
2026-11 | 3

## Reuniões por mês e status (últimos 4 meses)
mes | status | n
2026-08 | agendada | 2
2026-08 | cancelada | 4
2026-08 | no_show | 9
2026-08 | realizada | 8
2026-09 | agendada | 5
2026-09 | no_show | 11
2026-09 | realizada | 1
2026-10 | agendada | 3
2026-10 | cancelada | 3
2026-10 | no_show | 8
2026-10 | realizada | 3
2026-11 | agendada | 1
2026-11 | cancelada | 3
2026-11 | no_show | 1
2026-11 | realizada | 4

```

## Conferências complementares (30/11/2026)

```text

## Mensagens de WhatsApp na timeline: quem gravou e com que marcador
tipo | sem_autor | canal | n
whatsapp_enviado | false | (sem canal) | 425
whatsapp_enviado | true | kommo_bot | 1
whatsapp_enviado | true | whatsapp_ia | 2043
whatsapp_recebido | false | (sem canal) | 88
whatsapp_recebido | true | kommo_bot | 1
whatsapp_recebido | true | whatsapp_ia | 1843

## Formato do telefone gravado
formato | n
E.164 +55 | 814
nulo | 2
E.164 outro DDI | 1

## Formato do CPF gravado
formato | n
só dígitos | 614
nulo | 154
com pontuação | 49

## Status configurados (nome e tamanho)
label | letras | ordem | ativo | e_terminal
Novo | 4 | 10 | true | false
Aguardando resposta | 19 | 20 | true | false
Conversa inicial | 16 | 30 | true | false
Reunião agendada | 16 | 35 | true | false
Aguardando documentação | 23 | 40 | true | false
Documentação enviada | 20 | 50 | false | false
Aguardando Cadastro | 19 | 60 | true | false
Em negociação | 13 | 70 | true | false
Fechado | 7 | 80 | true | true
Perdido | 7 | 90 | true | true
Desqualificado | 14 | 100 | true | true

## Leads com parceiro que indicou
com_parceiro | total
20 | 817
```
