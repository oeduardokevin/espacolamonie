# Portfólio público + PWA — Guia de deploy e testes

## Rotas (comportamento)
- `dominio.com/` → **portfólio público** para visitantes no navegador.
- `dominio.com/portfolio` → portfólio (sempre público).
- `dominio.com/app` e `dominio.com/crm` → entram no **CRM** (logado → dashboard; senão → login).
- **PWA instalado (atalho iPhone)** → abre direto o **CRM**, nunca o portfólio:
  - `start_url` do manifest agora é `/app`.
  - Reforço em runtime: ao abrir a raiz `/` em modo standalone, redireciona para o CRM
    (cobre PWAs já instalados com o `start_url` antigo em cache).
- Refresh em rotas privadas continua funcionando (SPA rewrite Vercel + `_redirects`).
- Service worker é **network-first** — não faz cache do portfólio por cima do app.

## Arquivos criados
- `supabase/migrations/20260703140000_portfolio.sql` — tabelas + RLS + bucket público `portfolio`
- `supabase/functions/portfolio-classify/index.ts` — sugestão de categoria por IA (verify_jwt=true)
- `src/pages/Portfolio.tsx` — portfólio público (hero, CTAs, categorias, vídeos, diferenciais, estrutura, valores, FAQ, depoimentos, Instagram, localização, rodapé, WhatsApp flutuante)
- `src/pages/PortfolioAdmin.tsx` — admin `/admin/portfolio` (mídias, configurações, Instagram, depoimentos & FAQ)
- `src/lib/portfolio.ts` — categorias, tipos e helper de URL/pré-sugestão

## Arquivos alterados
- `public/manifest.json` — `start_url`/`id` = `/app`
- `src/App.tsx` — `PublicRoot` (raiz), rotas `/portfolio`, `/app`, `/crm` e admin `/admin/portfolio`
- `src/components/Layout.tsx` — item de menu "Portfólio"

## Banco (novas tabelas) — já aplicado no Supabase
`portfolio_settings`, `portfolio_media`, `portfolio_testimonials`, `portfolio_faqs`,
`portfolio_instagram_posts` + bucket **público** `portfolio`.
RLS: leitura pública do conteúdo **visível**; escrita apenas do dono (tenant).
Categorias: Casamentos reais, Aniversários, Day use, Área externa gramada, Área interna/coberta,
Área gourmet, Piscina, Jardim e passarela, Suíte da noiva, Decorações e detalhes,
Bastidores e limpeza, Eventos em família.

## Status de deploy
- **Supabase (DB + Edge Functions): já implantado** por mim no projeto `espacolamonie`
  (migração `portfolio` aplicada; função `portfolio-classify` ACTIVE).
- **Frontend (Vercel): pendente do seu push.** O sandbox não tem Vercel CLI/token nem
  acesso ao git para publicar. Para publicar as telas (portfólio, PWA, link de contrato):
  ```bash
  # na raiz do projeto (onde existe a pasta .vercel)
  vercel deploy --prod
  ```
  ou, se a integração Git da Vercel estiver ativa, faça commit e push para o repositório.

## Como testar
1. **Visitante:** abrir `dominio.com/` no navegador → deve ver o portfólio (não o login).
2. **CRM:** abrir `dominio.com/app` → login/CRM normal. Refresh em `/admin/...` funciona.
3. **PWA iPhone:** remover o atalho antigo, reinstalar pelo Safari (Compartilhar → Adicionar à
   Tela de Início) e abrir o atalho → deve abrir o **CRM** (logado → dashboard; senão → login),
   **nunca** o portfólio.
4. **Admin de mídias:** `/admin/portfolio` → enviar fotos/vídeos, definir categoria (sugestão
   automática por palavra-chave; botão ✨ chama a IA para sugerir), marcar destaque/visível,
   reordenar, excluir. Conferir no `/portfolio` público.
5. **Configurações:** editar hero, WhatsApp, Instagram, endereço, valores, diferenciais e estrutura.
6. **Instagram:** cadastrar links de posts/reels (fallback manual; sem scraping).

## Observações
- Enquanto não houver mídias cadastradas, o portfólio usa como **fallback** as fotos estáticas
  já existentes em `/public/images/galeria`, então a página já nasce apresentável.
- Instagram: integração automática exige API oficial (Graph). Deixei o cadastro manual de
  posts/reels como fallback seguro e o botão "Seguir".
