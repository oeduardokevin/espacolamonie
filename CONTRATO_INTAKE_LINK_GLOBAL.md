# Link Global de Contrato — Guia de deploy e testes

Fluxo público de link fixo (o mesmo para todos os clientes) que preenche dados,
envia documentos e **confecciona o contrato automaticamente**, vinculando
cliente/visita/lead no CRM e anexando os documentos na aba de Documentos do
contrato (mesmo padrão do comprovante de pagamento).

## Link global (fixo)
- `https://SEU-DOMINIO/contrato/novo`  (principal)
- Aliases: `/preencher-contrato`, `/public/contract-intake`
- Já aparece como card "Link global de preenchimento de contrato" na aba **Contratos**
  e na nova tela **Contratos recebidos** (menu lateral).

## Arquivos criados
- `supabase/migrations/20260703120000_contract_intake.sql` — tabelas + RLS
- `supabase/functions/contract-intake/index.ts` — processamento (verify_jwt=false)
- `src/pages/ContractIntake.tsx` — formulário público (4 etapas + loading + sucesso)
- `src/pages/ContractIntakes.tsx` — tela admin `/admin/contract-intakes`
- `src/lib/phone.ts` — máscaras/normalização de telefone

## Arquivos alterados
- `supabase/config.toml` — registra `contract-intake`
- `src/App.tsx` — rotas públicas + rota admin
- `src/components/Layout.tsx` — item de menu "Contratos recebidos"
- `src/pages/Contracts.tsx` — card com o novo link global

## Banco de dados (novas tabelas)
- `contract_intake_submissions` — 1 linha por envio (protocolo, dados pessoais/evento,
  status do fluxo, vínculos client_id/visit_id/lead_id/contract_id, lead_origin,
  validação de documentos, token de edição, erro). RLS: admin só vê os próprios.
- `contract_intake_logs` — histórico (cliente criado/atualizado, visita/lead vinculados,
  contrato criado, documentos vinculados) com dados antigos/novos.
- **Documentos reutilizam a tabela `documents` + bucket `documents`** (privado), com
  `contract_id`, então aparecem automaticamente na aba Documentos do contrato.

## Variáveis / secrets (Supabase Functions)
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` — injetadas automaticamente.
- `OPENAI_API_KEY` — **já existe** (usada pelo parse-receipt). Usada para OCR/classificação
  de documentos. Se ausente, o fluxo continua com validação manual (fallback).

## Deploy
```bash
# 1) Migração
supabase db push            # aplica 20260703120000_contract_intake.sql

# 2) Edge function
supabase functions deploy contract-intake
```
(No painel: SQL Editor cola a migração; Edge Functions > Deploy new function.)

## Como testar
1. **Portfólio/rotas:** abrir `/contrato/novo` (deve abrir o formulário, não o CRM).
2. **Telefone novo:** preencher com um telefone que NÃO existe em Clientes → ao enviar,
   deve criar cliente novo, gerar contrato e mostrar tela de sucesso + protocolo.
3. **Telefone existente:** usar o telefone de um cliente já cadastrado (com variações
   como +55, espaços, parênteses) → deve ATUALIZAR o cliente existente (ver log em
   "Contratos recebidos" → envio → Histórico de vínculos).
4. **Visita:** cadastrar uma visita com o mesmo telefone antes de enviar → o contrato
   deve vincular a visita e puxar a origem do lead da visita.
5. **Lead:** com um lead do mesmo telefone → deve vincular e usar a origem.
6. **Documentos:** anexar "Documento com foto" e "Comprovante de endereço" → abrir o
   contrato gerado (aba Documentos) e confirmar que aparecem lá.
7. **Loading:** confirmar as 4 etapas exatas: Recebendo informações / Validando
   documentos / Preparando contrato / Enviando para assinatura.
8. **Erro sem perda de dados:** enviar sem data do evento → deve salvar tudo, marcar
   "pendente de correção" e mostrar a mensagem de pendência (dados/documentos preservados
   e visíveis em "Contratos recebidos").
9. **Assinatura:** o contrato criado entra no fluxo existente (`awaiting_signature`,
   registro em `contract_signatures` com slug para `/assinar/:slug`).

## Observações / decisões
- **Sinal:** quando o cliente não informa valor, o sinal padrão é 30% (ajustável no
  contrato). Podemos parametrizar por `company_settings` se preferir.
- **Docs pendentes (contrato não criado):** ficam salvos em `documents/intake/<protocolo>/`.
  A visualização por URL assinada exige o padrão de pasta por usuário; hoje o admin vê os
  metadados. Posso adicionar uma policy para download desses pendentes se desejar.
- **Anti-spam:** honeypot no formulário. Dá para somar rate-limit por IP se necessário.
- **Token de edição posterior pelo cliente:** colunas `edit_token`/`edit_token_expires_at`
  já criadas; a tela de reabertura pelo cliente pode ser habilitada numa próxima fase.
