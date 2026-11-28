import { useState, useRef, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Sparkles, Send, Loader2, User, Trash2, Check, X, Copy, ExternalLink, Pencil, ClipboardList, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";

// ─────────────────────────────────────────────────────────────────────────────
// Assistente IA — Etapa 1 (estrutura de chat)
//
// Esta etapa monta apenas a interface do chat. A chamada real ao backend
// (Edge Function `crm-ai-assistant`) entra na Etapa 2/3 — por enquanto
// `getAssistantReply` devolve uma resposta provisória.
//
// A estrutura JÁ está preparada para ações futuras (Etapa 4): cada mensagem
// pode carregar uma `action` (intenção interpretada pela IA) e um estado de
// confirmação, sem executar nada automaticamente.
// ─────────────────────────────────────────────────────────────────────────────

type Role = "user" | "assistant";

/** Intenção/ação que a IA poderá retornar no futuro (Etapa 4+). */
export interface AssistantAction {
  /** Ex.: create_expense, create_client, create_contract, create_visit. */
  type: string;
  /** Campos já interpretados pela IA (ex.: { amount, category, date, method }). */
  payload?: Record<string, unknown>;
  /** Resumo legível mostrado ao usuário para confirmação. */
  confirmationText?: string;
  status?: "pending_confirmation" | "confirmed" | "executed" | "cancelled";
}

export interface ChatMessage {
  id: string;
  role: Role;
  content: string;
  createdAt: number;
  /** Preenchido quando a IA interpretar uma ação (Etapa 4+). */
  action?: AssistantAction;
  /** Link gerado por uma ação executada (ex.: link de assinatura/confirmação). */
  link?: string;
}

const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const SUGGESTIONS = [
  "Qual o resumo financeiro do mês?",
  "Cadastre uma despesa de R$ 180 de decoração paga no Pix hoje",
  "Quais visitas estão agendadas para esta semana?",
  "Quanto recebi em sinais este mês?",
];

/**
 * Chama a Edge Function `crm-ai-assistant` (Etapa 3). O JWT do usuário é enviado
 * automaticamente pelo supabase.functions.invoke. Envia a mensagem + o histórico
 * recente; trata erro e resposta vazia com mensagens amigáveis.
 */
async function getAssistantReply(
  message: string,
  history: ChatMessage[],
): Promise<{ content: string; action?: AssistantAction }> {
  const { data, error } = await supabase.functions.invoke("crm-ai-assistant", {
    body: {
      message,
      history: history.map((m) => ({ role: m.role, content: m.content })),
    },
  });

  // Erro HTTP (não-2xx): tenta extrair a mensagem amigável que a função retornou.
  if (error) {
    let msg = "Não consegui falar com o assistente agora. Tente novamente em instantes.";
    try {
      const ctx = (error as { context?: Response }).context;
      const j = ctx ? await ctx.json() : null;
      if (j?.error) msg = String(j.error);
    } catch {
      /* mantém mensagem padrão */
    }
    throw new Error(msg);
  }

  if (data?.error) throw new Error(String(data.error));

  const content = typeof data?.reply === "string" ? data.reply.trim() : "";
  if (!content) throw new Error("O assistente não retornou uma resposta. Tente reformular a pergunta.");

  return { content, action: (data?.action as AssistantAction) ?? undefined };
}

function Avatar({ role }: { role: Role }) {
  const isAI = role === "assistant";
  return (
    <div
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]"
      style={{
        background: isAI ? "var(--fc-primary-lt)" : "var(--fc-bg)",
        border: "1px solid var(--fc-border)",
      }}
    >
      {isAI ? (
        <Sparkles size={16} style={{ color: "var(--fc-primary)" }} />
      ) : (
        <User size={16} style={{ color: "var(--fc-text-500)" }} />
      )}
    </div>
  );
}

function Bubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      className={`flex items-start gap-2.5 ${isUser ? "flex-row-reverse" : "flex-row"}`}
    >
      <Avatar role={message.role} />
      <div
        className="max-w-[80%] rounded-2xl px-4 py-2.5 text-[14px] leading-relaxed whitespace-pre-wrap"
        style={
          isUser
            ? {
                background: "var(--fc-primary)",
                color: "#fff",
                borderTopRightRadius: 6,
                fontFamily: "var(--font-body)",
              }
            : {
                background: "var(--fc-surface)",
                color: "var(--fc-text-700)",
                border: "1px solid var(--fc-border)",
                borderTopLeftRadius: 6,
                boxShadow: "var(--fc-shadow-xs)",
                fontFamily: "var(--font-body)",
              }
        }
      >
        {message.content}
      </div>
    </motion.div>
  );
}

function TypingIndicator() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex items-start gap-2.5"
    >
      <Avatar role="assistant" />
      <div
        className="rounded-2xl px-4 py-3"
        style={{ background: "var(--fc-surface)", border: "1px solid var(--fc-border)", borderTopLeftRadius: 6 }}
      >
        <div className="flex items-center gap-1">
          {[0, 1, 2].map((i) => (
            <motion.span
              key={i}
              className="h-1.5 w-1.5 rounded-full"
              style={{ background: "var(--fc-text-300)" }}
              animate={{ opacity: [0.3, 1, 0.3], y: [0, -2, 0] }}
              transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }}
            />
          ))}
        </div>
      </div>
    </motion.div>
  );
}

// ─── Esquema de campos por ação (espelha os modais do CRM) ───
type FieldType = "text" | "phone" | "number" | "currency" | "percent" | "date" | "select" | "address";
interface Field {
  key: string; // caminho no payload (suporta "client.nome")
  label: string;
  type: FieldType;
  required?: boolean;
  options?: string[];
  cepKey?: string; // para type=address: onde gravar o CEP
}

const ORIGENS = ["Orgânico", "Tráfego Pago", "Instagram", "Facebook", "Google", "Indicação", "Outro"];
const SLOTS = ["08:00 às 20:00", "09:00 às 21:00", "10:00 às 22:00", "11:00 às 23:00"];
const PAY_METHODS = ["Pix", "Dinheiro", "Cartão", "Transferência", "Boleto"];
const EVENT_TYPES = [
  "Aniversário 15 anos", "Aniversário Adulto", "Aniversário Infantil", "Casamento",
  "Chá de bebê", "Chá de fraldas", "Chá de panela", "Chá de revelação",
  "Confraternização", "Evento Corporativo", "Recepção de casamento",
];

const ACTION_FIELDS: Record<string, Field[]> = {
  create_expense: [
    { key: "description", label: "Descrição", type: "text", required: true },
    { key: "amount", label: "Valor", type: "currency", required: true },
    { key: "category", label: "Categoria", type: "text" },
    { key: "date", label: "Data", type: "date", required: true },
    { key: "payment_method", label: "Forma de pagamento", type: "select", options: PAY_METHODS, required: true },
  ],
  create_client: [
    { key: "name", label: "Nome completo", type: "text", required: true },
    { key: "phone", label: "Telefone", type: "phone", required: true },
    { key: "cpf", label: "CPF", type: "text" },
    { key: "address", label: "Endereço", type: "address", cepKey: "cep", required: true },
    { key: "lead_source", label: "Origem do lead", type: "select", options: ORIGENS, required: true },
  ],
  create_contract: [
    { key: "client.name", label: "Nome completo", type: "text", required: true },
    { key: "client.cpf", label: "CPF", type: "text" },
    { key: "client.phone", label: "Telefone", type: "phone" },
    { key: "client.address", label: "Endereço", type: "address", cepKey: "client.cep", required: true },
    { key: "event_type", label: "Tipo de evento", type: "select", options: EVENT_TYPES, required: true },
    { key: "event_date", label: "Data do evento", type: "date", required: true },
    { key: "event_time", label: "Horário", type: "select", options: SLOTS, required: true },
    { key: "total_value", label: "Valor total", type: "currency", required: true },
    { key: "deposit_percent", label: "Sinal (%)", type: "percent", required: true },
    { key: "guest_count", label: "Convidados", type: "number" },
    { key: "lead_source", label: "Origem do lead", type: "select", options: ORIGENS, required: true },
  ],
  create_visit: [
    { key: "client_name", label: "Nome do cliente", type: "text", required: true },
    { key: "client_phone", label: "Telefone", type: "phone", required: true },
    { key: "visit_date", label: "Data da visita", type: "date", required: true },
    { key: "visit_time", label: "Horário (HH:MM)", type: "text", required: true },
    { key: "event_type_desired", label: "Tipo de evento (interesse)", type: "text" },
    { key: "lead_source", label: "Origem do lead", type: "select", options: ORIGENS, required: true },
  ],
};

const ACTION_TITLES: Record<string, string> = {
  create_expense: "Cadastrar despesa",
  create_client: "Cadastrar cliente",
  create_contract: "Gerar contrato",
  create_visit: "Agendar visita",
};

function getPath(obj: any, path: string) {
  return path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
}
function setPath(obj: any, path: string, val: any) {
  const ks = path.split(".");
  const root = obj ? JSON.parse(JSON.stringify(obj)) : {};
  let o = root;
  for (let i = 0; i < ks.length - 1; i++) {
    if (o[ks[i]] == null || typeof o[ks[i]] !== "object") o[ks[i]] = {};
    o = o[ks[i]];
  }
  o[ks[ks.length - 1]] = val;
  return root;
}
function isEmpty(v: any) {
  return v == null || String(v).trim() === "" || (typeof v === "number" && isNaN(v));
}
function missingRequired(type: string, payload: any): Field[] {
  return (ACTION_FIELDS[type] || []).filter((f) => f.required && isEmpty(getPath(payload, f.key)));
}
function fmtFieldValue(f: Field, v: any): string {
  if (isEmpty(v)) return "—";
  if (f.type === "currency") return Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  if (f.type === "percent") return `${v}%`;
  if (f.type === "date") { const p = String(v).split("-"); return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : String(v); }
  return String(v);
}

async function lookupCep(cep: string) {
  const d = cep.replace(/\D/g, "");
  if (d.length !== 8) return null;
  try {
    const r = await fetch(`https://viacep.com.br/ws/${d}/json/`);
    const j = await r.json();
    if (j.erro) return null;
    return j as { logradouro: string; bairro: string; localidade: string; uf: string };
  } catch {
    return null;
  }
}

/** Resumo da ação no chat, com botões Confirmar / Editar / Completar. */
function ActionSummary({
  message, onConfirm, onCancel, onEdit, onComplete,
}: {
  message: ChatMessage;
  onConfirm: () => void;
  onCancel: () => void;
  onEdit: () => void;
  onComplete: () => void;
}) {
  const action = message.action!;
  const type = action.type;
  const fields = ACTION_FIELDS[type] || [];
  const payload = action.payload || {};
  const missing = missingRequired(type, payload);
  const complete = missing.length === 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="ml-[42px] max-w-[88%] rounded-xl p-3.5"
      style={{ background: "var(--fc-primary-lt)", border: "1px solid var(--fc-primary-md)" }}
    >
      <div className="mb-2 flex items-center gap-1.5">
        <ClipboardList size={14} style={{ color: "var(--fc-primary)" }} />
        <span className="text-[10.5px] font-bold uppercase tracking-wider" style={{ color: "var(--fc-primary)" }}>
          {ACTION_TITLES[type] || "Confirmar ação"} — revise os dados
        </span>
      </div>

      <div className="mb-3 space-y-1">
        {fields.filter((f) => f.required || !isEmpty(getPath(payload, f.key))).map((f) => {
          const v = getPath(payload, f.key);
          const miss = f.required && isEmpty(v);
          return (
            <div key={f.key} className="flex items-baseline justify-between gap-3 text-[12.5px]">
              <span style={{ color: "var(--fc-text-500)" }}>{f.label}</span>
              <span style={{ color: miss ? "var(--fc-pink-dk)" : "var(--fc-text-900)", fontWeight: 600 }}>
                {miss ? "faltando" : fmtFieldValue(f, v)}
              </span>
            </div>
          );
        })}
      </div>

      {complete ? (
        <div className="flex flex-wrap gap-2">
          <Button onClick={onConfirm} className="h-9 gap-1.5 rounded-lg text-[13px]">
            <Check size={15} /> Confirmar e criar
          </Button>
          <Button onClick={onEdit} variant="outline" className="h-9 gap-1.5 rounded-lg text-[13px]">
            <Pencil size={14} /> Editar
          </Button>
          <Button onClick={onCancel} variant="ghost" className="h-9 rounded-lg text-[13px]">Cancelar</Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button onClick={onComplete} className="h-9 gap-1.5 rounded-lg text-[13px]">
            <Pencil size={14} /> Completar dados ({missing.length})
          </Button>
          <Button onClick={onCancel} variant="ghost" className="h-9 rounded-lg text-[13px]">Cancelar</Button>
        </div>
      )}
    </motion.div>
  );
}

/** Modal para preencher/editar os campos de uma ação. */
function FieldModal({
  open, onOpenChange, title, fields, payload, onSave,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  fields: Field[];
  payload: Record<string, unknown>;
  onSave: (next: Record<string, unknown>) => void;
}) {
  const [local, setLocal] = useState<Record<string, unknown>>({});
  // estado auxiliar do endereço (CEP + número + partes resolvidas)
  const [addr, setAddr] = useState<{ cep: string; numero: string; logradouro: string; bairro: string; cidade: string; uf: string }>({ cep: "", numero: "", logradouro: "", bairro: "", cidade: "", uf: "" });
  const [cepLoading, setCepLoading] = useState(false);
  const addressField = fields.find((f) => f.type === "address");

  useEffect(() => {
    if (!open) return;
    setLocal(payload ? JSON.parse(JSON.stringify(payload)) : {});
    if (addressField) {
      const cep = String(getPath(payload, addressField.cepKey || "cep") || "");
      const existing = String(getPath(payload, addressField.key) || "");
      setAddr({ cep, numero: "", logradouro: existing, bairro: "", cidade: "", uf: "" });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const setField = (key: string, val: any) => setLocal((prev) => setPath(prev, key, val));

  const doLookupCep = async (cep: string) => {
    setAddr((a) => ({ ...a, cep }));
    if (cep.replace(/\D/g, "").length !== 8) return;
    setCepLoading(true);
    const res = await lookupCep(cep);
    setCepLoading(false);
    if (res) setAddr((a) => ({ ...a, logradouro: res.logradouro || a.logradouro, bairro: res.bairro || "", cidade: res.localidade || "", uf: res.uf || "" }));
  };

  const composedAddress = () => {
    const parts = [addr.logradouro, addr.numero].filter(Boolean).join(", ");
    const tail = [addr.bairro, addr.cidade && addr.uf ? `${addr.cidade}/${addr.uf}` : addr.cidade].filter(Boolean).join(" - ");
    return [parts, tail].filter(Boolean).join(" - ");
  };

  const save = () => {
    let next = local;
    if (addressField) {
      next = setPath(next, addressField.cepKey || "cep", addr.cep);
      const composed = composedAddress();
      if (composed) next = setPath(next, addressField.key, composed);
    }
    onSave(next);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3.5 py-1">
          {fields.map((f) => {
            if (f.type === "address") {
              return (
                <div key={f.key} className="space-y-2 rounded-lg border p-3" style={{ borderColor: "var(--fc-border)" }}>
                  <Label className="text-xs font-medium" style={{ color: "var(--fc-text-700)" }}>Endereço (por CEP)</Label>
                  <div className="flex gap-2">
                    <Input value={addr.cep} onChange={(e) => doLookupCep(e.target.value)} placeholder="CEP" inputMode="numeric" className="h-9" />
                    <Input value={addr.numero} onChange={(e) => setAddr((a) => ({ ...a, numero: e.target.value }))} placeholder="Número" className="h-9 w-24" />
                  </div>
                  {cepLoading ? (
                    <p className="text-[11px] flex items-center gap-1" style={{ color: "var(--fc-text-500)" }}><Loader2 size={11} className="animate-spin" /> Buscando endereço…</p>
                  ) : (addr.logradouro || addr.cidade) ? (
                    <p className="text-[11px]" style={{ color: "var(--fc-text-500)" }}>
                      {[addr.logradouro, addr.bairro, addr.cidade && `${addr.cidade}/${addr.uf}`].filter(Boolean).join(" · ")}
                    </p>
                  ) : (
                    <p className="text-[11px] flex items-center gap-1" style={{ color: "var(--fc-text-300)" }}><Search size={11} /> Digite o CEP para buscar o endereço.</p>
                  )}
                </div>
              );
            }
            const val = getPath(local, f.key);
            return (
              <div key={f.key} className="space-y-1.5">
                <Label className="text-xs font-medium" style={{ color: "var(--fc-text-700)" }}>
                  {f.label}{f.required && <span style={{ color: "var(--fc-pink)" }}> *</span>}
                </Label>
                {f.type === "select" ? (
                  <Select value={val ? String(val) : ""} onValueChange={(v) => setField(f.key, v)}>
                    <SelectTrigger className="h-9"><SelectValue placeholder="Selecione" /></SelectTrigger>
                    <SelectContent>
                      {(f.options || []).map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    value={val == null ? "" : String(val)}
                    onChange={(e) => setField(f.key, f.type === "number" || f.type === "currency" || f.type === "percent" ? e.target.value.replace(",", ".").replace(/[^\d.]/g, "") : e.target.value)}
                    type={f.type === "date" ? "date" : "text"}
                    inputMode={f.type === "number" || f.type === "currency" || f.type === "percent" ? "decimal" : f.type === "phone" ? "tel" : undefined}
                    placeholder={f.type === "currency" ? "0,00" : f.type === "percent" ? "30" : ""}
                    className="h-9"
                  />
                )}
              </div>
            );
          })}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} className="rounded-lg">Cancelar</Button>
          <Button onClick={save} className="rounded-lg gap-1.5"><Check size={15} /> Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Link gerado por uma ação (ex.: link de assinatura) com botão de copiar. */
function LinkRow({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch { /* */ }
  };
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="ml-[42px] flex max-w-[85%] items-center gap-2 rounded-xl px-3 py-2.5"
      style={{ background: "var(--fc-primary-lt)", border: "1px solid var(--fc-primary-md)" }}
    >
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-[12.5px] font-medium"
        style={{ color: "var(--fc-primary)" }}
      >
        <ExternalLink size={13} className="shrink-0" />
        <span className="truncate">{url}</span>
      </a>
      <button
        onClick={copy}
        className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-[12px] font-semibold"
        style={{ background: "var(--fc-primary)", color: "#fff" }}
      >
        {copied ? <><Check size={13} /> Copiado</> : <><Copy size={13} /> Copiar</>}
      </button>
    </motion.div>
  );
}

export default function AIAssistant() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [modal, setModal] = useState<{ messageId: string; mode: "complete" | "edit" } | null>(null);
  const autoOpenedRef = useRef<Set<string>>(new Set());
  const scrollRef = useRef<HTMLDivElement>(null);

  // Carrega o histórico persistido (memória da conversa) ao abrir a página.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data } = await supabase
          .from("ai_messages")
          .select("id, role, content, action, created_at")
          .order("created_at", { ascending: true })
          .limit(200);
        if (active && data?.length) {
          setMessages(
            data.map((r) => ({
              id: r.id,
              role: r.role as Role,
              content: r.content,
              createdAt: new Date(r.created_at).getTime(),
              // Ações de turnos anteriores não ficam "confirmáveis" após recarregar
              // (evita executar duas vezes). O texto da proposta permanece visível.
              action: undefined,
            })),
          );
        }
      } catch {
        /* sem histórico não é fatal */
      } finally {
        if (active) setInitialLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Auto-scroll para a última mensagem
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  // Atualiza o payload de uma ação (após preencher/editar no modal).
  const updateActionPayload = useCallback((messageId: string, nextPayload: Record<string, unknown>) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId && m.action ? { ...m, action: { ...m.action, payload: nextPayload } } : m)),
    );
  }, []);

  // Abre o modal automaticamente quando a IA propõe uma ação com campos faltando.
  useEffect(() => {
    const last = messages[messages.length - 1];
    if (!last || last.role !== "assistant" || !last.action || last.action.status !== "pending_confirmation") return;
    if (autoOpenedRef.current.has(last.id)) return;
    if (missingRequired(last.action.type, last.action.payload || {}).length > 0) {
      autoOpenedRef.current.add(last.id);
      setModal({ messageId: last.id, mode: "complete" });
    }
  }, [messages]);

  // Resolve a ação proposta: confirma (executa no backend) ou cancela.
  const resolveAction = useCallback(
    async (msgId: string, decision: "confirmed" | "cancelled") => {
      const target = messages.find((m) => m.id === msgId);
      const action = target?.action;
      // Esconde os botões do card imediatamente.
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId && m.action ? { ...m, action: { ...m.action, status: decision } } : m)),
      );

      if (decision === "cancelled") {
        setMessages((prev) => [...prev, { id: uid(), role: "assistant", content: "Tudo bem, cancelei essa ação. 👍", createdAt: Date.now() }]);
        return;
      }
      if (!action) return;

      setLoading(true);
      try {
        const { data, error } = await supabase.functions.invoke("crm-ai-assistant", { body: { confirmAction: action } });
        if (error) {
          let msg = "Não consegui executar a ação agora. Tente novamente.";
          try {
            const ctx = (error as { context?: Response }).context;
            const j = ctx ? await ctx.json() : null;
            if (j?.error) msg = String(j.error);
          } catch { /* */ }
          throw new Error(msg);
        }
        if (data?.error) throw new Error(String(data.error));
        setMessages((prev) => [
          ...prev,
          { id: uid(), role: "assistant", content: String(data?.reply || "Feito."), link: data?.link, createdAt: Date.now() },
        ]);
      } catch (err) {
        const content = err instanceof Error && err.message ? err.message : "Erro ao executar a ação.";
        setMessages((prev) => [...prev, { id: uid(), role: "assistant", content, createdAt: Date.now() }]);
      } finally {
        setLoading(false);
      }
    },
    [messages],
  );

  // Limpa a memória da conversa (banco + tela).
  const clearConversation = useCallback(async () => {
    if (!window.confirm("Apagar todo o histórico desta conversa? Isso não pode ser desfeito.")) return;
    setMessages([]);
    try {
      await supabase.from("ai_messages").delete().gte("created_at", "1900-01-01");
    } catch {
      /* ignora */
    }
  }, []);

  const send = useCallback(
    async (text: string) => {
      const content = text.trim();
      if (!content || loading) return;

      const userMsg: ChatMessage = { id: uid(), role: "user", content, createdAt: Date.now() };
      setMessages((prev) => [...prev, userMsg]);
      setInput("");
      setLoading(true);

      try {
        // Histórico = mensagens anteriores a este turno (a função adiciona a atual).
        const reply = await getAssistantReply(content, messages);
        const aiMsg: ChatMessage = {
          id: uid(),
          role: "assistant",
          content: reply.content,
          createdAt: Date.now(),
          action: reply.action,
        };
        setMessages((prev) => [...prev, aiMsg]);
      } catch (err) {
        const content =
          err instanceof Error && err.message
            ? err.message
            : "Desculpe, tive um problema para responder agora. Tente novamente em instantes.";
        setMessages((prev) => [
          ...prev,
          { id: uid(), role: "assistant", content, createdAt: Date.now() },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [loading, messages],
  );

  const empty = messages.length === 0;

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-3xl flex-col">
      {/* Cabeçalho */}
      <div className="mb-5 flex shrink-0 items-center gap-3">
        <div
          className="flex h-11 w-11 items-center justify-center rounded-2xl"
          style={{ background: "var(--fc-primary-lt)", border: "1px solid var(--fc-border)" }}
        >
          <Sparkles size={22} style={{ color: "var(--fc-primary)" }} />
        </div>
        <div>
          <h1 className="text-[20px] font-bold tracking-tight" style={{ color: "var(--fc-text-900)", fontFamily: "var(--font-body)" }}>
            Assistente IA
          </h1>
          <p className="text-[13px]" style={{ color: "var(--fc-text-500)" }}>
            Converse e peça ajuda com o seu CRM em linguagem natural.
          </p>
        </div>
        {messages.length > 0 && (
          <Button
            onClick={clearConversation}
            variant="outline"
            className="ml-auto h-9 gap-1.5 rounded-lg text-[12.5px]"
          >
            <Trash2 size={14} /> Limpar
          </Button>
        )}
      </div>

      {/* Card do chat */}
      <div
        className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[18px]"
        style={{
          minHeight: 320,
          background: "var(--fc-bg)",
          border: "1px solid var(--fc-border)",
          boxShadow: "var(--fc-shadow-sm)",
        }}
      >
        {/* Área de mensagens */}
        <div
          ref={scrollRef}
          className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-4 py-5 sm:px-6 space-y-4"
          style={{ WebkitOverflowScrolling: "touch" }}
        >
          {initialLoading ? (
            <div className="flex h-full items-center justify-center">
              <Loader2 size={22} className="animate-spin" style={{ color: "var(--fc-text-300)" }} />
            </div>
          ) : empty ? (
            <div className="flex h-full flex-col items-center justify-center text-center px-4">
              <div
                className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl"
                style={{ background: "var(--fc-primary-lt)" }}
              >
                <Sparkles size={26} style={{ color: "var(--fc-primary)" }} />
              </div>
              <h2 className="text-[16px] font-semibold" style={{ color: "var(--fc-text-900)" }}>
                Como posso ajudar?
              </h2>
              <p className="mt-1 mb-5 text-[13px] max-w-sm" style={{ color: "var(--fc-text-500)" }}>
                Comece com uma das sugestões abaixo ou escreva o que precisar.
              </p>
              <div className="grid w-full max-w-md gap-2 sm:grid-cols-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => send(s)}
                    className="rounded-xl px-3.5 py-2.5 text-left text-[12.5px] transition-colors"
                    style={{
                      background: "var(--fc-surface)",
                      border: "1px solid var(--fc-border)",
                      color: "var(--fc-text-700)",
                      boxShadow: "var(--fc-shadow-xs)",
                    }}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messages.map((m) => (
                <div key={m.id} className="space-y-2">
                  <Bubble message={m} />
                  {m.role === "assistant" && m.action && m.action.status === "pending_confirmation" && (
                    <ActionSummary
                      message={m}
                      onConfirm={() => resolveAction(m.id, "confirmed")}
                      onCancel={() => resolveAction(m.id, "cancelled")}
                      onEdit={() => setModal({ messageId: m.id, mode: "edit" })}
                      onComplete={() => setModal({ messageId: m.id, mode: "complete" })}
                    />
                  )}
                  {m.role === "assistant" && m.link && <LinkRow url={m.link} />}
                </div>
              ))}
              <AnimatePresence>{loading && <TypingIndicator />}</AnimatePresence>
            </>
          )}
        </div>

        {/* Barra de input */}
        <div
          className="shrink-0 px-3 py-3 sm:px-4"
          style={{ borderTop: "1px solid var(--fc-border)", background: "var(--fc-surface)" }}
        >
          <div className="flex items-end gap-2">
            <Textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Escreva sua mensagem... (Enter pula linha; envie no botão)"
              rows={1}
              className="min-h-[44px] max-h-32 resize-none rounded-xl text-[14px]"
              disabled={loading}
            />
            <Button
              onClick={() => send(input)}
              disabled={loading || !input.trim()}
              className="h-11 w-11 shrink-0 rounded-xl p-0"
              aria-label="Enviar"
            >
              {loading ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
            </Button>
          </div>
          <p className="mt-2 px-1 text-[11px]" style={{ color: "var(--fc-text-300)" }}>
            O assistente ainda está em construção e pode cometer erros. Ações no sistema sempre pedirão confirmação.
          </p>
        </div>
      </div>

      {/* Modal de preenchimento/edição de campos da ação */}
      {(() => {
        const msg = modal ? messages.find((m) => m.id === modal.messageId) : null;
        const type = msg?.action?.type || "";
        const allFields = ACTION_FIELDS[type] || [];
        const miss = msg?.action ? missingRequired(type, msg.action.payload || {}) : [];
        const fields = !msg?.action ? [] : modal?.mode === "edit" ? allFields : (miss.length ? miss : allFields);
        return (
          <FieldModal
            open={!!modal && !!msg?.action}
            onOpenChange={(v) => { if (!v) setModal(null); }}
            title={(modal?.mode === "edit" ? "Editar — " : "Completar — ") + (ACTION_TITLES[type] || "dados")}
            fields={fields}
            payload={msg?.action?.payload || {}}
            onSave={(next) => { if (modal) updateActionPayload(modal.messageId, next); }}
          />
        );
      })()}
    </div>
  );
}
