import { useMemo, useState } from "react";
import {
  Search, Loader2, Star, Globe, GlobeLock, Phone, MessageCircle, MapPin,
  Save, Download, Check, Building2,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

const GREEN = "#1F4D3A";

const PROSPECT_STATUS = ["Novo", "Contatado", "Em negociação", "Fechado", "Descartado"] as const;
type ProspectStatus = (typeof PROSPECT_STATUS)[number];

type ProspectRow = {
  google_place_id: string;
  nome: string;
  categoria: string | null;
  endereco: string | null;
  telefone: string | null;
  website: string | null;
  nota: number | null;
  total_avaliacoes: number | null;
  link_maps: string | null;
  status: ProspectStatus;
  saved: boolean;
};

type Filters = {
  categoria: string;
  localizacao: string;
  notaMin?: number;
  notaMax?: number;
  minAvaliacoes?: number;
  somenteComContato: boolean;
};

const PRESETS = [
  "Buffet", "Casa de festas", "Decoração de eventos", "Doces e bolos para festa",
  "Fotografia de eventos", "Assessoria de casamento", "Aluguel de mobiliário para festa",
  "DJ para eventos", "Floricultura", "Confeitaria", "Restaurante", "Loja de noivas",
];

const STATUS_TONE: Record<ProspectStatus, string> = {
  "Novo": "bg-blue-50 text-blue-700",
  "Contatado": "bg-emerald-50 text-emerald-700",
  "Em negociação": "bg-amber-50 text-amber-700",
  "Fechado": "bg-green-100 text-green-800",
  "Descartado": "bg-gray-100 text-gray-500",
};

const PAGE_SIZE = 10;
const onlyDigits = (v: string | null) => (v ?? "").replace(/\D/g, "");
function waLink(phone: string | null) {
  const d = onlyDigits(phone);
  if (!d) return null;
  return `https://wa.me/55${d.length <= 11 ? d : d.replace(/^55/, "")}`;
}

async function callProspeccao(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("crm-prospeccao", { body });
  if (error) throw new Error(error.message || "Falha na busca");
  return data as any;
}

export default function Prospeccao() {
  const [filters, setFilters] = useState<Filters>({
    categoria: "", localizacao: "", notaMin: undefined, notaMax: undefined,
    minAvaliacoes: undefined, somenteComContato: false,
  });
  const [rows, setRows] = useState<ProspectRow[]>([]);
  const [counts, setCounts] = useState({ encontrados: 0, semSite: 0, jaSalvos: 0 });
  const [pageToken, setPageToken] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState<string | null>(null);

  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setFilters((f) => ({ ...f, [k]: v }));

  async function runSearch() {
    setLoading(true); setError(null); setPage(1);
    try {
      const res = await callProspeccao({ action: "search", ...filters });
      if (res.error) { setError(res.error); setRows([]); setPageToken(undefined); return; }
      setRows(res.results); setCounts(res.counts); setPageToken(res.nextPageToken);
    } catch (e: any) {
      setError(e?.message || "Falha ao buscar. Tente novamente."); setRows([]);
    } finally { setLoading(false); }
  }

  async function loadMore() {
    if (!pageToken) return;
    setLoadingMore(true);
    try {
      const res = await callProspeccao({ action: "search", ...filters, pageToken });
      if (res.error) { setError(res.error); return; }
      setRows((prev) => {
        const seen = new Set(prev.map((r) => r.google_place_id));
        const merged = [...prev, ...res.results.filter((r: ProspectRow) => !seen.has(r.google_place_id))];
        setCounts({
          encontrados: merged.length,
          semSite: merged.filter((r: ProspectRow) => !r.website).length,
          jaSalvos: merged.filter((r: ProspectRow) => r.saved).length,
        });
        return merged;
      });
      setPageToken(res.nextPageToken);
    } catch (e: any) {
      setError(e?.message || "Falha ao carregar mais.");
    } finally { setLoadingMore(false); }
  }

  async function doSave(id: string) {
    setBusy(id);
    try {
      await callProspeccao({ action: "save", google_place_id: id });
      setRows((prev) => prev.map((r) => (r.google_place_id === id ? { ...r, saved: true } : r)));
      toast.success("Salvo no CRM");
    } catch { toast.error("Não foi possível salvar"); }
    finally { setBusy(null); }
  }

  async function doStatus(id: string, status: ProspectStatus) {
    setRows((prev) => prev.map((r) => (r.google_place_id === id ? { ...r, status, saved: true } : r)));
    try { await callProspeccao({ action: "status", google_place_id: id, status }); }
    catch { toast.error("Não foi possível atualizar o status"); }
  }

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const pageRows = useMemo(() => rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), [rows, page]);

  function exportCSV() {
    if (rows.length === 0) return;
    const headers = ["nome", "categoria", "endereco", "telefone", "website", "nota", "total_avaliacoes", "status", "link_maps"];
    const esc = (v: unknown) => {
      const s = v == null ? "" : String(v);
      return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = "﻿" + [headers.join(";"), ...rows.map((r) =>
      [r.nome, r.categoria, r.endereco, r.telefone, r.website, r.nota, r.total_avaliacoes, r.status, r.link_maps].map(esc).join(";")
    )].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `prospeccao-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click(); URL.revokeObjectURL(url);
  }

  const inputCls = "h-11 w-full rounded-xl border border-gray-200 px-3 text-sm outline-none focus:border-[#1F4D3A]";
  const lbl = "mb-1 block text-xs font-semibold text-gray-500";

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 p-1">
      <header className="flex items-center gap-3">
        <div className="grid h-11 w-11 place-items-center rounded-2xl" style={{ background: GREEN }}>
          <Building2 size={22} color="#C9A84C" />
        </div>
        <div>
          <h1 className="text-xl font-bold" style={{ color: GREEN }}>Prospecção de Empresas</h1>
          <p className="text-sm text-muted-foreground">Encontre parceiros e fornecedores pelo Google Maps.</p>
        </div>
      </header>

      <div className="rounded-2xl border bg-white p-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className={lbl}>Tipo de negócio / categoria</label>
            <input list="cat-presets" className={inputCls} placeholder="ex.: buffet"
              value={filters.categoria} onChange={(e) => set("categoria", e.target.value)} />
            <datalist id="cat-presets">{PRESETS.map((p) => <option key={p} value={p} />)}</datalist>
          </div>
          <div>
            <label className={lbl}>Localização (cidade, bairro ou CEP)</label>
            <input className={inputCls} placeholder="ex.: Ribeirão das Neves, MG"
              value={filters.localizacao} onChange={(e) => set("localizacao", e.target.value)} />
          </div>
          <div>
            <label className={lbl}>Mín. de avaliações</label>
            <input type="number" min={0} className={inputCls} placeholder="ex.: 10"
              value={filters.minAvaliacoes ?? ""} onChange={(e) => set("minAvaliacoes", e.target.value ? Number(e.target.value) : undefined)} />
          </div>
          <div>
            <label className={lbl}>Nota mínima</label>
            <input type="number" step="0.1" min={0} max={5} className={inputCls} placeholder="ex.: 3.5"
              value={filters.notaMin ?? ""} onChange={(e) => set("notaMin", e.target.value ? Number(e.target.value) : undefined)} />
          </div>
          <div>
            <label className={lbl}>Nota máxima</label>
            <input type="number" step="0.1" min={0} max={5} className={inputCls} placeholder="ex.: 5.0"
              value={filters.notaMax ?? ""} onChange={(e) => set("notaMax", e.target.value ? Number(e.target.value) : undefined)} />
          </div>
          <label className="flex items-end gap-2 pb-2 text-sm text-gray-600">
            <input type="checkbox" className="h-4 w-4 accent-[#1F4D3A]"
              checked={filters.somenteComContato} onChange={(e) => set("somenteComContato", e.target.checked)} />
            Somente com telefone
          </label>
        </div>

        <div className="mt-4 flex flex-wrap gap-3">
          <button onClick={runSearch} disabled={loading}
            className="inline-flex h-11 items-center gap-2 rounded-full px-6 text-sm font-semibold text-white disabled:opacity-60"
            style={{ background: GREEN }}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            {loading ? "Buscando…" : "Buscar empresas"}
          </button>
          {rows.length > 0 && (
            <button onClick={exportCSV} className="inline-flex h-11 items-center gap-2 rounded-full border bg-white px-5 text-sm font-medium hover:bg-gray-50">
              <Download className="h-4 w-4" /> Exportar CSV
            </button>
          )}
        </div>
        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      </div>

      {rows.length > 0 && (
        <div className="flex flex-wrap gap-2 text-sm">
          <span className="rounded-full bg-emerald-50 px-3 py-1 font-medium text-emerald-700">{counts.encontrados} encontradas</span>
          <span className="rounded-full bg-amber-50 px-3 py-1 font-medium text-amber-700">{counts.semSite} sem site</span>
          <span className="rounded-full bg-green-100 px-3 py-1 font-medium text-green-800">{counts.jaSalvos} já salvas</span>
        </div>
      )}

      {rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed bg-white p-10 text-center text-muted-foreground">
          Preencha os filtros e clique em <span className="font-medium">Buscar empresas</span>.
        </div>
      ) : (
        <>
          {/* Tabela (desktop) */}
          <div className="hidden overflow-hidden rounded-2xl border bg-white lg:block">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-3">Empresa</th><th className="px-4 py-3">Telefone</th>
                  <th className="px-4 py-3">Site</th><th className="px-4 py-3">Avaliação</th>
                  <th className="px-4 py-3">Status</th><th className="px-4 py-3">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {pageRows.map((r) => (
                  <tr key={r.google_place_id} className={!r.website ? "bg-amber-50/40" : "hover:bg-gray-50"}>
                    <td className="px-4 py-3">
                      <p className="font-medium">{r.nome}</p>
                      <p className="text-xs text-muted-foreground">{r.categoria || "—"}</p>
                      <p className="text-xs text-muted-foreground">{r.endereco || "—"}</p>
                    </td>
                    <td className="px-4 py-3">{r.telefone || <span className="text-muted-foreground">sem telefone</span>}</td>
                    <td className="px-4 py-3">
                      {r.website ? (
                        <a href={r.website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-emerald-700 hover:underline">
                          <Globe className="h-4 w-4" /> tem site
                        </a>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                          <GlobeLock className="h-3.5 w-3.5" /> sem site
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {r.nota != null ? (
                        <span className="inline-flex items-center gap-1">
                          <Star className="h-4 w-4 fill-amber-400 text-amber-400" /> {r.nota} <span className="text-muted-foreground">({r.total_avaliacoes ?? 0})</span>
                        </span>
                      ) : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <select value={r.status} onChange={(e) => doStatus(r.google_place_id, e.target.value as ProspectStatus)}
                        className={`h-8 rounded-lg border-0 px-2 text-xs font-medium ${STATUS_TONE[r.status]}`}>
                        {PROSPECT_STATUS.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        {waLink(r.telefone) && (
                          <a href={waLink(r.telefone)!} target="_blank" rel="noopener noreferrer" title="WhatsApp" className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 hover:bg-emerald-200">
                            <MessageCircle className="h-4 w-4" />
                          </a>
                        )}
                        {r.telefone && (
                          <a href={`tel:${onlyDigits(r.telefone)}`} title="Ligar" className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-gray-100 text-gray-600 hover:bg-gray-200">
                            <Phone className="h-4 w-4" />
                          </a>
                        )}
                        {r.link_maps && (
                          <a href={r.link_maps} target="_blank" rel="noopener noreferrer" title="Ver no Maps" className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-gray-100 text-gray-600 hover:bg-gray-200">
                            <MapPin className="h-4 w-4" />
                          </a>
                        )}
                        <button onClick={() => doSave(r.google_place_id)} disabled={r.saved || busy === r.google_place_id}
                          title={r.saved ? "Salvo" : "Salvar no CRM"}
                          className={`inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-medium ${r.saved ? "bg-green-100 text-green-800" : "text-white"}`}
                          style={r.saved ? undefined : { background: GREEN }}>
                          {busy === r.google_place_id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : r.saved ? <><Check className="h-3.5 w-3.5" /> Salvo</> : <><Save className="h-3.5 w-3.5" /> Salvar</>}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Cards (mobile) */}
          <div className="grid gap-3 lg:hidden">
            {pageRows.map((r) => (
              <div key={r.google_place_id} className={`rounded-2xl border p-4 ${!r.website ? "border-amber-200 bg-amber-50/40" : "bg-white"}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium">{r.nome}</p>
                    <p className="text-xs text-muted-foreground">{r.categoria || "—"}</p>
                  </div>
                  {!r.website && <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">sem site</span>}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{r.endereco || "—"}</p>
                <div className="mt-2 flex items-center gap-3 text-sm">
                  {r.nota != null && <span className="inline-flex items-center gap-1"><Star className="h-4 w-4 fill-amber-400 text-amber-400" />{r.nota} ({r.total_avaliacoes ?? 0})</span>}
                  {r.telefone && <span className="text-gray-600">{r.telefone}</span>}
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <select value={r.status} onChange={(e) => doStatus(r.google_place_id, e.target.value as ProspectStatus)}
                    className={`h-8 rounded-lg border-0 px-2 text-xs font-medium ${STATUS_TONE[r.status]}`}>
                    {PROSPECT_STATUS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  {waLink(r.telefone) && <a href={waLink(r.telefone)!} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"><MessageCircle className="h-4 w-4" /></a>}
                  {r.telefone && <a href={`tel:${onlyDigits(r.telefone)}`} className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-gray-100 text-gray-600"><Phone className="h-4 w-4" /></a>}
                  {r.link_maps && <a href={r.link_maps} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-gray-100 text-gray-600"><MapPin className="h-4 w-4" /></a>}
                  <button onClick={() => doSave(r.google_place_id)} disabled={r.saved || busy === r.google_place_id}
                    className={`ml-auto inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-medium ${r.saved ? "bg-green-100 text-green-800" : "text-white"}`}
                    style={r.saved ? undefined : { background: GREEN }}>
                    {r.saved ? <><Check className="h-3.5 w-3.5" />Salvo</> : <><Save className="h-3.5 w-3.5" />Salvar</>}
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm">
              <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}
                className="h-9 rounded-full border px-4 text-gray-600 disabled:opacity-50">Anterior</button>
              <span className="text-muted-foreground">Página {page} de {totalPages}</span>
              <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages}
                className="h-9 rounded-full border px-4 text-gray-600 disabled:opacity-50">Próxima</button>
            </div>
            {pageToken && (
              <button onClick={loadMore} disabled={loadingMore}
                className="inline-flex h-9 items-center gap-2 rounded-full bg-gray-100 px-4 text-sm font-medium hover:bg-gray-200 disabled:opacity-60">
                {loadingMore ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Carregar mais do Google
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
