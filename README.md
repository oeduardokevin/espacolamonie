# Espaço Lamoniê — CRM e Site para Espaço de Eventos

CRM completo e site público para gestão de um espaço de eventos: agenda, visitas, orçamentos, contratos com assinatura digital, financeiro, marketing, indicações e inteligência artificial aplicada ao negócio.

## Funcionalidades

- **Site público e reservas** — day use, visitas técnicas e reservas de evento
- **CRM de prospecção** com funil de leads via WhatsApp
- **Agenda** unificada de visitas e eventos
- **Orçamentos e contratos digitais** com assinatura e acompanhamento público
- **Financeiro** completo com relatórios
- **Marketing e cupons**, com painel de métricas
- **Programa de indicações**, com painel próprio para indicadores (referrers)
- **Portfólio** público com galeria de fotos dos eventos
- **Assistente de IA** integrado ao financeiro e ao atendimento
- **PWA**, instalável como aplicativo

## Stack técnica

| Camada | Tecnologia |
|---|---|
| Frontend | React + TypeScript + Vite |
| UI | Tailwind CSS + shadcn/ui |
| Backend / Banco de dados | Supabase (Postgres, Auth, RLS, Edge Functions) |
| Deploy | Vercel |

## Estrutura do projeto

```
src/
  pages/              todas as telas (públicas e administrativas)
  components/financial/ módulo financeiro
  components/ui/        base de componentes (shadcn/ui)
  data/, lib/, hooks/    regras de negócio, utilitários e hooks
  integrations/supabase/ cliente e tipos gerados do Supabase
supabase/             schema e políticas de segurança (RLS) versionados
```

## Rodando localmente

Pré-requisitos: Node.js 18+ e um projeto [Supabase](https://supabase.com).

```bash
npm install
cp .env.example .env.local   # preencha com as credenciais do seu projeto Supabase
npm run dev
```

## Segurança

Controle de acesso aplicado via Row Level Security diretamente no banco de dados Postgres, não apenas no frontend.

## Licença

Distribuído sob a licença MIT. Veja [LICENSE](./LICENSE).

---

Desenvolvido por **Eduardo Kevin** — [GitHub](https://github.com/oeduardokevin)
