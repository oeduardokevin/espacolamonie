# Espaço Lamoniê — CRM and Website for an Event Venue

Complete CRM and public website to run an event venue: scheduling, visits, quotes, digitally signed contracts, finance, marketing, referrals and artificial intelligence applied to the business.

## Features

- **Public website and bookings**: day use, site visits and event reservations
- **Prospecting CRM** with a WhatsApp lead pipeline
- **Unified schedule** for visits and events
- **Quotes and digital contracts** with signature and public tracking
- **Complete finance module** with reports
- **Marketing and coupons**, with a metrics dashboard
- **Referral program**, with a dedicated dashboard for referrers
- **Public portfolio** with an event photo gallery
- **AI assistant** integrated with finance and customer service
- **PWA**, installable as an app

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React + TypeScript + Vite |
| UI | Tailwind CSS + shadcn/ui |
| Backend / Database | Supabase (Postgres, Auth, RLS, Edge Functions) |
| Deploy | Vercel |

## Project structure

```
src/
  pages/                 all screens (public and admin)
  components/financial/  finance module
  components/ui/         component base (shadcn/ui)
  data/, lib/, hooks/    business rules, utilities and hooks
  integrations/supabase/ Supabase client and generated types
supabase/                versioned schema and security policies (RLS)
```

## Running locally

Requirements: Node.js 18+ and a [Supabase](https://supabase.com) project.

```bash
npm install
cp .env.example .env.local   # fill in your Supabase project credentials
npm run dev
```

## Security

Access control is enforced with Row Level Security directly in the Postgres database, not only in the frontend.

## License

Distributed under the MIT License. See [LICENSE](./LICENSE).

---

Built by **Eduardo Kevin** (oeduardokvn) · [Portfolio](https://oeduardokvn.vercel.app) · [GitHub](https://github.com/oeduardokevin) · [LinkedIn](https://www.linkedin.com/in/eduardo-kevin/)
