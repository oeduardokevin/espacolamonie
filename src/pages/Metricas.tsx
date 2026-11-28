import { useMemo, useState } from "react";
import { isPaidTraffic } from "@/lib/attribution";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3, Users, Eye, Tag, CalendarHeart, CalendarDays, FileSignature,
  MessageCircle, TrendingUp, Loader2, Radio, FormInput, Repeat, DollarSign,
  AlertTriangle, Info,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell,
  LineChart, Line, CartesianGrid,
} from "recharts";
import { getSourceLabel } from "@/lib/utmTracker";

const GREEN = "#1F4D3A";
const GOLD = "#C9A84C";
const RED = "#B42318";
const t = (name: string) => (supabase.from(name as any) as any);

type Range = "today" | "7d" | "30d";
const RANGES: { key: Range; label: string; days: number }[] = [
  { key: "today", label: "Hoje", days: 1 },
  { key: "7d", label: "7 dias", days: 7 },
  { key: "30d", label: "30 dias", days: 30 },
];

function startOf(range: Range): string {
  const d = new Date();
  if (range === "today") { d.setHours(0, 0, 0, 0); return d.toISOString(); }
  const days = range === "7d" ? 7 : 30;
  d.setDate(d.getDate() - (days - 1)); d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

const money = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

interface Ev {
  session_id: string;
  event_type: string;
  created_at: string;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  fbclid: string | null;
  referrer: string | null;
  meta: Record<string, unknown> | null;
}

interface Contrato {
  id: string;
  session_id: string | null;
  total_value: number;
  status: string;
  created_at: string;
  utm_source: string | null;
  utm_campaign: string | null;
}

/** Rótulo legível de um campo do formulário de reserva. */
const CAMPO_LABEL: Record<string, string> = {
  name: "Nome completo", cpf: "CPF / CNPJ", phone: "WhatsApp", email: "E-mail",
  eventTime: "Horário", zip: "CEP", street: "Rua", number: "Número",
  complement: "Complemento", neighborhood: "Bairro", city: "Cidade", state: "UF",
};
/** Ordem em que os campos aparecem no formulário — o funil de abandono segue ela. */
const CAMPO_ORDEM = ["name", "cpf", "phone", "email", "eventTime", "zip", "street", "number", "neighborhood", "city", "state"];

export default function Metricas() {
  const [range, setRange] = useState<Range>("7d");
  const desde = startOf(range);

  const { data: events = [], isLoading } = useQuery({
    queryKey: ["site_events", range],
    queryFn: async () => {
      const { data } = await t("site_events")
        .select("session_id, event_type, created_at, utm_source, utm_medium, utm_campaign, utm_content, fbclid, referrer, meta")
        .gte("created_at", desde)
        .order("created_at", { ascending: true })
        .limit(20000);
      return (data ?? []) as Ev[];
    },
    staleTime: 60_000,
  });

  const { data: contratos = [] } = useQuery({
    queryKey: ["contracts_attrib", range],
    queryFn: async () => {
      const { data } = await t("contracts")
        .select("id, session_id, total_value, status, created_at, utm_source, utm_campaign")
        .gte("created_at", desde)
        .neq("status", "cancelled");
      return (data ?? []) as Contrato[];
    },
    staleTime: 60_000,
  });

  // ---------------------------------------------------------------- funil
  // O funil continua contando SESSÕES ÚNICAS: uma pessoa que voltou três vezes
  // à agenda é uma pessoa. A repetição vira o painel de hesitação, mais abaixo.
  const uniq = useMemo(() => {
    const m: Record<string, Set<string>> = {};
    for (const e of events) (m[e.event_type] ??= new Set()).add(e.session_id);
    return (k: string) => m[k]?.size ?? 0;
  }, [events]);

  const visitors = uniq("site_open");
  const space = uniq("space_view");
  const quote = uniq("quote_view");
  const visitClick = uniq("visit_click");
  const reserveClick = uniq("reserve_click");
  const reserveDone = uniq("reserve_submit");
  const visitDone = uniq("visit_book");
  const whatsapp = uniq("whatsapp_click");
  const photos = uniq("photos_view");
  const leads = uniq("lead_capture");

  // Taxa nunca passa de 100%: um evento intermediário perdido não deve virar
  // "200% de conversão" na tela.
  const pct = (n: number, base: number) => (base > 0 ? Math.min(100, Math.round((n / base) * 100)) : 0);

  const concluidos = reserveDone + visitDone;
  // Quem concluiu necessariamente agiu, mesmo que o clique não tenha sido
  // registrado — acontece quando a pessoa entra direto no link da reserva.
  const iniciaram = Math.max(reserveClick + visitClick, concluidos);

  // A tela do espaço (fotos + incluso + prova) passou a vir antes do preço.
  // Sessões anteriores a essa mudança não têm `space_view`: aparecem como zero
  // nesse degrau, e é assim mesmo — a etapa não existia.
  const funnel = [
    { etapa: "Entraram", valor: visitors, color: GREEN },
    // Desde 20/11/2026 o espaço é a primeira tela (todo mundo que entra vê);
    // o degrau que importa passou a ser sair dele para escolher a data.
    { etapa: "Foram escolher a data", valor: uniq("space_cta"), color: "#2D7A50" },
    { etapa: "Viram o valor", valor: quote, color: "#3A9466" },
    { etapa: "Iniciaram reserva/visita", valor: iniciaram, color: GOLD },
    { etapa: "Concluíram", valor: concluidos, color: "#B4893B" },
  ];

  // ------------------------------------------------------------- atribuição
  // Agrupa por canal e, dentro dele, pela campanha/conteúdo — é o que responde
  // "qual post do Instagram trouxe esse lead".
  const origens = useMemo(() => {
    const porSessao = new Map<string, Ev>();
    for (const e of events) if (!porSessao.has(e.session_id)) porSessao.set(e.session_id, e);

    const m = new Map<string, { canal: string; sessoes: number; campanhas: Map<string, number> }>();
    for (const e of porSessao.values()) {
      const canal = isPaidTraffic({ utmMedium: e.utm_medium, utmSource: e.utm_source })
        ? "Tráfego pago (anúncio)"
        : e.utm_source
        ? getSourceLabel(e.utm_source)
        : e.fbclid ? "Facebook"
        : e.referrer ? e.referrer.replace(/^www\./, "")
        : "Direto";
      const linha = m.get(canal) ?? { canal, sessoes: 0, campanhas: new Map() };
      linha.sessoes++;
      const camp = e.utm_campaign || e.utm_content || null;
      if (camp) linha.campanhas.set(camp, (linha.campanhas.get(camp) ?? 0) + 1);
      m.set(canal, linha);
    }
    return [...m.values()].sort((a, b) => b.sessoes - a.sessoes);
  }, [events]);

  // Receita atribuída: liga cada contrato à sessão que o originou.
  const receita = useMemo(() => {
    const canalDaSessao = new Map<string, string>();
    for (const e of events) {
      if (canalDaSessao.has(e.session_id)) continue;
      canalDaSessao.set(e.session_id,
        e.utm_source ? getSourceLabel(e.utm_source)
          : e.fbclid ? "Facebook"
          : e.referrer ? e.referrer.replace(/^www\./, "")
          : "Direto");
    }
    const m = new Map<string, { canal: string; valor: number; contratos: number }>();
    let semSessao = 0, valorSemSessao = 0;
    for (const c of contratos) {
      const canal = (c.session_id && canalDaSessao.get(c.session_id))
        || (c.utm_source ? getSourceLabel(c.utm_source) : null);
      if (!canal) { semSessao++; valorSemSessao += Number(c.total_value) || 0; continue; }
      const linha = m.get(canal) ?? { canal, valor: 0, contratos: 0 };
      linha.valor += Number(c.total_value) || 0;
      linha.contratos++;
      m.set(canal, linha);
    }
    return {
      linhas: [...m.values()].sort((a, b) => b.valor - a.valor),
      semSessao, valorSemSessao,
      totalAtribuido: [...m.values()].reduce((s, l) => s + l.valor, 0),
    };
  }, [events, contratos]);

  // -------------------------------------------------- abandono do formulário
  // Quantas sessões chegaram em cada campo e quantas passaram do seguinte.
  const abandono = useMemo(() => {
    const porCampo = new Map<string, Set<string>>();
    const erroPorCampo = new Map<string, number>();
    for (const e of events) {
      const campo = (e.meta as { field?: string } | null)?.field;
      if (!campo) continue;
      if (e.event_type === "form_field") {
        (porCampo.get(campo) ?? porCampo.set(campo, new Set()).get(campo)!).add(e.session_id);
      } else if (e.event_type === "form_error") {
        erroPorCampo.set(campo, (erroPorCampo.get(campo) ?? 0) + 1);
      }
    }
    const linhas = CAMPO_ORDEM
      .filter((c) => porCampo.has(c))
      .map((c) => ({
        campo: c,
        label: CAMPO_LABEL[c] ?? c,
        sessoes: porCampo.get(c)!.size,
        erros: erroPorCampo.get(c) ?? 0,
      }));
    const topo = linhas[0]?.sessoes ?? 0;
    return linhas.map((l, i) => {
      const prox = linhas[i + 1]?.sessoes ?? l.sessoes;
      return { ...l, retencao: topo ? Math.round((l.sessoes / topo) * 100) : 0, perdaAqui: l.sessoes - prox };
    });
  }, [events]);

  // ------------------------------------------------------------- hesitação
  // Agora que gravamos bruto, dá para ver quem ficou indo e voltando.
  const hesitacao = useMemo(() => {
    const contagem = new Map<string, Map<string, number>>();
    for (const e of events) {
      const m = contagem.get(e.event_type) ?? new Map<string, number>();
      m.set(e.session_id, (m.get(e.session_id) ?? 0) + 1);
      contagem.set(e.event_type, m);
    }
    const interessantes = ["space_view", "quote_view", "photos_view", "includes_open", "tour360_open"];
    return interessantes
      .filter((k) => contagem.has(k))
      .map((k) => {
        const m = contagem.get(k)!;
        const sessoes = m.size;
        const repetiram = [...m.values()].filter((n) => n >= 2).length;
        const total = [...m.values()].reduce((s, n) => s + n, 0);
        return {
          evento: k,
          label: { space_view: "Tela do espaço", quote_view: "Tela de valores", photos_view: "Fotos", includes_open: "O que está incluso", tour360_open: "Tour 360°" }[k] ?? k,
          sessoes, repetiram,
          media: sessoes ? (total / sessoes) : 0,
        };
      })
      .filter((l) => l.sessoes > 0);
  }, [events]);

  // ------------------------------------------------------- visitantes/dia
  const perDay = useMemo(() => {
    const m: Record<string, Set<string>> = {};
    for (const e of events) {
      if (e.event_type !== "site_open") continue;
      const day = e.created_at.slice(0, 10);
      (m[day] ??= new Set()).add(e.session_id);
    }
    return Object.entries(m).map(([day, s]) => ({
      day: day.slice(8, 10) + "/" + day.slice(5, 7),
      visitantes: s.size,
    }));
  }, [events]);

  const semDadosNovos = events.length > 0 && !events.some((e) => e.utm_source || e.fbclid || e.referrer || e.meta);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 p-1">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-2xl" style={{ background: GREEN }}><BarChart3 size={22} color={GOLD} /></div>
          <div>
            <h1 className="text-xl font-bold" style={{ color: GREEN }}>Métricas do site</h1>
            <p className="text-sm text-muted-foreground">Origem, funil, abandono e receita atribuída.</p>
          </div>
        </div>
        <div className="flex gap-1 rounded-xl border bg-white p-1">
          {RANGES.map((r) => (
            <button key={r.key} onClick={() => setRange(r.key)}
              className="rounded-lg px-4 py-2 text-sm font-semibold transition"
              style={range === r.key ? { background: GREEN, color: "#fff" } : { color: "#667085" }}>
              {r.label}
            </button>
          ))}
        </div>
      </header>

      {isLoading ? (
        <div className="grid place-items-center rounded-2xl border bg-white py-20"><Loader2 className="animate-spin" size={26} color={GREEN} /></div>
      ) : visitors === 0 ? (
        <div className="rounded-2xl border bg-white p-10 text-center">
          <Eye size={38} className="mx-auto mb-3 text-muted-foreground" />
          <p className="font-semibold" style={{ color: GREEN }}>Sem dados no período</p>
          <p className="text-sm text-muted-foreground">Assim que houver visitas ao site, as métricas aparecem aqui.</p>
        </div>
      ) : (
        <>
          {semDadosNovos && (
            <div className="flex items-start gap-2.5 rounded-xl border p-3" style={{ background: "#FFFBEB", borderColor: "#FDE68A" }}>
              <Info size={16} style={{ color: "#92400E", flexShrink: 0, marginTop: 1 }} />
              <p className="text-xs leading-relaxed" style={{ color: "#92400E" }}>
                Os painéis de origem, abandono e hesitação começam a preencher a partir das
                visitas feitas depois desta atualização. Eventos antigos não têm esses dados.
              </p>
            </div>
          )}

          {/* Cards */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card icon={<Users size={18} />} label="Visitantes" value={visitors} tone={GREEN} />
            <Card icon={<Tag size={18} />} label="Viram valores" value={quote} sub={`${pct(quote, visitors)}% dos visitantes`} />
            <Card icon={<CalendarHeart size={18} />} label="Iniciaram reserva" value={reserveClick} sub={`${reserveDone} concluíram`} />
            <Card icon={<CalendarDays size={18} />} label="Iniciaram visita" value={visitClick} sub={`${visitDone} agendaram`} />
            <Card icon={<FileSignature size={18} />} label="Reservas concluídas" value={reserveDone} tone={GOLD} sub={`${pct(reserveDone, visitors)}% dos visitantes`} />
            <Card icon={<MessageCircle size={18} />} label="Pediram proposta" value={leads} sub="nome + telefone" />
            <Card icon={<MessageCircle size={18} />} label="Cliques no WhatsApp" value={whatsapp} />
            <Card icon={<Eye size={18} />} label="Viram as fotos" value={photos} />
          </div>

          {/* Funil */}
          <Bloco icone={<TrendingUp size={17} />} titulo="Funil de conversão"
                 legenda="Sessões únicas em cada etapa — quem voltou várias vezes conta uma.">
            <ResponsiveContainer width="100%" height={230}>
              <BarChart data={funnel} layout="vertical" margin={{ left: 8, right: 24 }}>
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="etapa" width={150} tick={{ fontSize: 12, fill: "#475467" }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: "#F2F4F1" }} formatter={(v: number) => [`${v} sessões`, ""]} />
                <Bar dataKey="valor" radius={[0, 8, 8, 0]} label={{ position: "right", fontSize: 12, fill: "#475467" }}>
                  {funnel.map((e, i) => <Cell key={i} fill={e.color} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Rate label="Entrar → Espaço" value={pct(space, visitors)} />
              <Rate label="Espaço → Valor" value={pct(quote, space)} />
              <Rate label="Valor → Ação" value={pct(iniciaram, quote)} />
              <Rate label="Ação → Concluído" value={pct(concluidos, iniciaram)} />
            </div>
          </Bloco>

          {/* Origem do tráfego */}
          <Bloco icone={<Radio size={17} />} titulo="De onde vêm os visitantes"
                 legenda="Canal da primeira visita da sessão, com as campanhas dentro de cada um.">
            {origens.length === 0 ? (
              <Vazio texto="Nenhuma sessão com origem identificada ainda." />
            ) : (
              <div className="space-y-2.5">
                {origens.map((o) => {
                  const share = visitors ? Math.round((o.sessoes / visitors) * 100) : 0;
                  const topCampanhas = [...o.campanhas.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
                  return (
                    <div key={o.canal} className="rounded-xl border p-3">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="text-sm font-bold" style={{ color: GREEN }}>{o.canal}</span>
                        <span className="text-xs text-muted-foreground">{o.sessoes} {o.sessoes === 1 ? "sessão" : "sessões"} · {share}%</span>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full" style={{ width: `${share}%`, background: GREEN }} />
                      </div>
                      {topCampanhas.length > 0 ? (
                        <ul className="mt-2.5 space-y-1">
                          {topCampanhas.map(([c, n]) => (
                            <li key={c} className="flex items-baseline justify-between gap-3 text-xs">
                              <span className="truncate text-muted-foreground">{c}</span>
                              <span className="shrink-0 font-semibold" style={{ color: "#475467" }}>{n}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-2 text-[11px] text-muted-foreground">Sem campanha marcada — use utm_campaign nos links.</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Bloco>

          {/* Receita atribuída */}
          <Bloco icone={<DollarSign size={17} />} titulo="Receita por canal"
                 legenda="Contratos ligados à sessão que os originou.">
            {receita.linhas.length === 0 ? (
              <Vazio texto="Nenhum contrato atribuído no período." />
            ) : (
              <>
                <div className="space-y-2">
                  {receita.linhas.map((l) => {
                    const share = receita.totalAtribuido ? Math.round((l.valor / receita.totalAtribuido) * 100) : 0;
                    return (
                      <div key={l.canal} className="flex items-center gap-3 rounded-xl border p-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold" style={{ color: GREEN }}>{l.canal}</p>
                          <p className="text-xs text-muted-foreground">{l.contratos} {l.contratos === 1 ? "contrato" : "contratos"}</p>
                          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                            <div className="h-full rounded-full" style={{ width: `${share}%`, background: GOLD }} />
                          </div>
                        </div>
                        <span className="shrink-0 text-base font-bold" style={{ color: GREEN }}>{money(l.valor)}</span>
                      </div>
                    );
                  })}
                </div>
                {receita.semSessao > 0 && (
                  <p className="mt-3 flex items-start gap-2 text-xs text-muted-foreground">
                    <AlertTriangle size={13} style={{ color: GOLD, flexShrink: 0, marginTop: 1 }} />
                    {receita.semSessao} {receita.semSessao === 1 ? "contrato" : "contratos"} ({money(receita.valorSemSessao)}) sem origem —
                    fechados fora do site ou antes desta atualização.
                  </p>
                )}
              </>
            )}
          </Bloco>

          {/* Abandono do formulário */}
          <Bloco icone={<FormInput size={17} />} titulo="Onde o formulário perde gente"
                 legenda="Sessões que começaram cada campo da reserva, na ordem em que aparecem.">
            {abandono.length === 0 ? (
              <Vazio texto="Ninguém começou a preencher a reserva no período." />
            ) : (
              <div className="space-y-2">
                {abandono.map((c) => (
                  <div key={c.campo} className="rounded-xl border p-2.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-sm font-semibold" style={{ color: "#344054" }}>{c.label}</span>
                      <span className="text-xs text-muted-foreground">
                        {c.sessoes} · {c.retencao}%
                        {c.erros > 0 && <span style={{ color: RED }}> · {c.erros} {c.erros === 1 ? "erro" : "erros"}</span>}
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full transition-all"
                           style={{ width: `${c.retencao}%`, background: c.retencao >= 70 ? GREEN : c.retencao >= 40 ? GOLD : RED }} />
                    </div>
                    {c.perdaAqui > 0 && (
                      <p className="mt-1 text-[11px]" style={{ color: c.perdaAqui >= 3 ? RED : "#98A2B3" }}>
                        {c.perdaAqui} {c.perdaAqui === 1 ? "pessoa parou" : "pessoas pararam"} aqui
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Bloco>

          {/* Hesitação */}
          <Bloco icone={<Repeat size={17} />} titulo="Hesitação"
                 legenda="Quem voltou à mesma tela mais de uma vez antes de decidir.">
            {hesitacao.length === 0 ? (
              <Vazio texto="Sem dados de repetição no período." />
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {hesitacao.map((h) => (
                  <div key={h.evento} className="rounded-xl border p-3">
                    <p className="text-sm font-semibold" style={{ color: "#344054" }}>{h.label}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      <b style={{ color: h.repetiram > 0 ? GOLD : "#475467" }}>{h.repetiram}</b> de {h.sessoes}{" "}
                      {h.sessoes === 1 ? "sessão" : "sessões"} {h.repetiram === 1 ? "voltou" : "voltaram"}
                      {" · "}média de <b>{h.media.toFixed(1)}×</b>
                    </p>
                  </div>
                ))}
              </div>
            )}
          </Bloco>

          {/* Visitantes por dia */}
          {perDay.length > 1 && (
            <Bloco icone={<Users size={17} />} titulo="Visitantes por dia" legenda="">
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={perDay} margin={{ left: -18, right: 12 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EEF0EC" vertical={false} />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#98A2B3" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: "#98A2B3" }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip formatter={(v: number) => [`${v} visitantes`, ""]} />
                  <Line type="monotone" dataKey="visitantes" stroke={GREEN} strokeWidth={2.5} dot={{ r: 3, fill: GREEN }} />
                </LineChart>
              </ResponsiveContainer>
            </Bloco>
          )}
        </>
      )}
    </div>
  );
}

function Bloco({ icone, titulo, legenda, children }: { icone: React.ReactNode; titulo: string; legenda: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border bg-white p-4">
      <p className="mb-1 flex items-center gap-2 font-bold" style={{ color: GREEN }}>{icone} {titulo}</p>
      {legenda && <p className="mb-3 text-xs text-muted-foreground">{legenda}</p>}
      {children}
    </div>
  );
}

function Vazio({ texto }: { texto: string }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{texto}</p>;
}

function Card({ icon, label, value, sub, tone }: { icon: React.ReactNode; label: string; value: number; sub?: string; tone?: string }) {
  return (
    <div className="rounded-2xl border bg-white p-4">
      <div className="mb-1.5 flex items-center gap-2">
        <span className="grid h-8 w-8 place-items-center rounded-lg" style={{ background: `${tone || GREEN}12`, color: tone || GREEN }}>{icon}</span>
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
      </div>
      <p className="text-2xl font-bold" style={{ color: tone || "#101828" }}>{value.toLocaleString("pt-BR")}</p>
      {sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}
    </div>
  );
}

function Rate({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border p-2.5 text-center">
      <p className="text-lg font-bold" style={{ color: value >= 50 ? "#067647" : value >= 20 ? GOLD : RED }}>{value}%</p>
      <p className="text-[10.5px] leading-tight text-muted-foreground">{label}</p>
    </div>
  );
}
