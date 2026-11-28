import { useEffect, useState } from "react";
import { capVariants } from "@/lib/listMotion";
import { motion } from "framer-motion";
import { useSearchParams } from "react-router-dom";
import { Plus, Search, Pencil, Trash2, Loader2, Phone, Users, Megaphone, MessageCircle, UserPlus, History } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useIsMobile } from "@/hooks/use-mobile";
import EmptyState from "@/components/EmptyState";
import { Skeleton } from "@/components/ui/skeleton";
import { waLink, initials, colorFromString } from "@/lib/contact";
import ClientHistoryModal from "@/components/ClientHistoryModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { getSafeErrorMessage } from "@/lib/errorSanitizer";
import { getClients, addClient, updateClient, deleteClient, getContractsByClient, getContracts } from "@/data/store";
import { formatFullAddress } from "@/types";
import { formatDoc, docLabel, docDigits, isValidDocLength, DOC_LENGTH_ERROR, DOC_MAX_LENGTH, DOC_PLACEHOLDER } from "@/lib/document";
import type { Client } from "@/types";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

// Entrada dos itens da lista (só os primeiros animam — ver capVariants).
const LIST_ITEM_VARIANTS = { hidden: { opacity: 0, y: 16 }, show: { opacity: 1, y: 0, transition: { type: "spring" as const, stiffness: 380, damping: 28 } } };

const ORIGIN_OPTIONS = ["Orgânico", "Tráfego Pago"];

const emptyForm = {
  name: "", cpf: "", phone: "",
  addressStreet: "", addressNumber: "", addressComplement: "",
  addressNeighborhood: "", addressCity: "", addressState: "", addressZip: "",
  notes: "", utmSource: "Orgânico",
};

function formatPhone(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 11);
  if (digits.length <= 2) return digits.length ? `(${digits}` : "";
  if (digits.length <= 7) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

function formatCEP(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 5) return digits;
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

export default function Clients() {
  const isMobile = useIsMobile();
  const [clients, setClients] = useState<Client[]>([]);
  const [clientStats, setClientStats] = useState<Record<string, { count: number; total: number; lastDate: string }>>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Client | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [loadingCep, setLoadingCep] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Client | null>(null);
  const [historyClient, setHistoryClient] = useState<Client | null>(null);

  const [searchParams, setSearchParams] = useSearchParams();

  const load = async () => {
    try {
      const [cls, contracts] = await Promise.all([getClients(), getContracts()]);
      setClients(cls);
      const stats: Record<string, { count: number; total: number; lastDate: string }> = {};
      for (const ct of contracts) {
        if (ct.status === "cancelled") continue;
        const s = stats[ct.clientId] || { count: 0, total: 0, lastDate: "" };
        s.count += 1;
        s.total += ct.totalValue;
        if (ct.eventDate > s.lastDate) s.lastDate = ct.eventDate;
        stats[ct.clientId] = s;
      }
      setClientStats(stats);
    } catch {} finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  // Open create modal when arriving via QuickActions ?new=1
  useEffect(() => {
    if (searchParams.get("new") === "1") {
      setEditing(null);
      setForm(emptyForm);
      setOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete("new");
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const searchDigits = docDigits(search);
  const searchLower = search.toLowerCase();
  const filtered = clients.filter(
    (c) =>
      c.name.toLowerCase().includes(searchLower) ||
      (!!searchDigits && docDigits(c.cpf).includes(searchDigits)) ||
      c.phone.includes(search)
  );

  const _now = new Date();
  const novosMes = clients.filter((c) => {
    const d = new Date(c.createdAt);
    return d.getMonth() === _now.getMonth() && d.getFullYear() === _now.getFullYear();
  }).length;
  const organico = clients.filter((c) => c.utmSource === "Orgânico").length;
  const pago = clients.filter((c) => c.utmSource === "Tráfego Pago").length;

  const openNew = () => { setEditing(null); setForm(emptyForm); setOpen(true); };
  const openEdit = (c: Client) => {
    setEditing(c);
    setForm({
      name: c.name, cpf: formatDoc(c.cpf), phone: c.phone,
      addressStreet: c.addressStreet, addressNumber: c.addressNumber,
      addressComplement: c.addressComplement, addressNeighborhood: c.addressNeighborhood,
      addressCity: c.addressCity, addressState: c.addressState, addressZip: c.addressZip,
      notes: c.notes, utmSource: c.utmSource || "",
    });
    setOpen(true);
  };

  const handleCepLookup = async (cepValue: string) => {
    const digits = cepValue.replace(/\D/g, "");
    if (digits.length !== 8) return;
    setLoadingCep(true);
    try {
      const res = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
      const data = await res.json();
      if (data.erro) { toast.error("CEP não encontrado"); return; }
      setForm((p) => ({
        ...p,
        addressStreet: data.logradouro || "",
        addressNeighborhood: data.bairro || "",
        addressCity: data.localidade || "",
        addressState: data.uf || "",
        addressZip: data.cep || p.addressZip,
      }));
      toast.success("Endereço preenchido automaticamente");
    } catch { toast.error("Erro ao buscar CEP"); }
    finally { setLoadingCep(false); }
  };

  const handleSave = async () => {
    if (!form.name.trim()) { toast.error("Preencha o nome do cliente"); return; }
    if (!isValidDocLength(form.cpf)) { toast.error(DOC_LENGTH_ERROR); return; }
    const phoneDigits = form.phone.replace(/\D/g, "");
    if (phoneDigits.length > 0 && phoneDigits.length < 10) { toast.error("Telefone deve ter pelo menos 10 dígitos"); return; }

    const fullAddress = formatFullAddress({
      addressStreet: form.addressStreet, addressNumber: form.addressNumber,
      addressComplement: form.addressComplement, addressNeighborhood: form.addressNeighborhood,
      addressCity: form.addressCity, addressState: form.addressState, addressZip: form.addressZip,
    }).replace(/\n/g, ", ");

    try {
      const payload = {
        name: form.name, cpf: formatDoc(form.cpf), phone: form.phone, email: "",
        address: fullAddress, notes: form.notes,
        address_street: form.addressStreet, address_number: form.addressNumber,
        address_complement: form.addressComplement, address_neighborhood: form.addressNeighborhood,
        address_city: form.addressCity, address_state: form.addressState, address_zip: form.addressZip,
        utm_source: form.utmSource || "Orgânico",
      };
      if (editing) {
        await updateClient(editing.id, payload);
        toast.success("Cliente salvo com sucesso");
      } else {
        const created = await addClient(payload as any);
        // Aparece na lista na hora; a recarga abaixo só confirma em segundo plano.
        setClients((prev) => [created as Client, ...prev.filter((x) => x.id !== created.id)]);
        toast.success("Cliente cadastrado com sucesso");
      }
      setOpen(false);
      load();
    } catch (e: any) { toast.error(getSafeErrorMessage(e)); }
  };

  const handleDeleteRequest = async (c: Client) => {
    try {
      const contracts = await getContractsByClient(c.id);
      if (contracts.length > 0) {
        toast.error(`Este cliente possui ${contracts.length} contrato(s). Exclua os contratos primeiro.`);
        return;
      }
      setDeleteTarget(c);
    } catch (e: any) { toast.error(getSafeErrorMessage(e)); }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    const removed = deleteTarget;
    try {
      await deleteClient(removed.id);
      setDeleteTarget(null);
      await load();
      toast.success("Cliente removido", {
        action: {
          label: "Desfazer",
          onClick: async () => {
            try {
              await addClient({
                name: removed.name, cpf: removed.cpf, phone: removed.phone, email: "",
                address: removed.address || "", notes: removed.notes || "",
                address_street: removed.addressStreet, address_number: removed.addressNumber,
                address_complement: removed.addressComplement, address_neighborhood: removed.addressNeighborhood,
                address_city: removed.addressCity, address_state: removed.addressState, address_zip: removed.addressZip,
                utm_source: removed.utmSource,
              } as any);
              await load();
              toast.success("Cliente restaurado");
            } catch (e: any) { toast.error(getSafeErrorMessage(e)); }
          },
        },
      });
    }
    catch (e: any) { toast.error(getSafeErrorMessage(e)); }
  };

  const set = (field: string, value: string) => setForm((p) => ({ ...p, [field]: value }));

  const getDisplayAddress = (c: Client) => {
    if (c.addressStreet) {
      return formatFullAddress(c).replace(/\n/g, ", ");
    }
    return c.address || "—";
  };

  return (
    <div className="animate-fade-in space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {!isMobile && (
            <>
              <h1 className="text-3xl font-display font-semibold tracking-tight">Clientes</h1>
              <p className="text-sm text-muted-foreground mt-1">{clients.length} cliente{clients.length !== 1 ? "s" : ""} cadastrado{clients.length !== 1 ? "s" : ""}</p>
            </>
          )}
        </div>
        {!isMobile && (
          <Button onClick={openNew} className="gap-2 rounded-xl">
            <Plus size={16} /> Novo cliente
          </Button>
        )}
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: "Total de clientes", value: clients.length, icon: Users, color: "var(--fc-primary)", bg: "var(--fc-primary-lt)" },
          { label: "Novos este mês", value: novosMes, icon: UserPlus, color: "#2563eb", bg: "#eff6ff" },
          { label: "Orgânico", value: organico, icon: Users, color: "#16a34a", bg: "#f0fdf4" },
          { label: "Tráfego Pago", value: pago, icon: Megaphone, color: "#7c3aed", bg: "#f5f3ff" },
        ].map((s) => (
          <div key={s.label} className="rounded-[22px] border p-4 transition-transform active:scale-[0.98]" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}>
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider truncate" style={{ color: "var(--fc-text-400)" }}>{s.label}</span>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl" style={{ background: s.bg, color: s.color }}>
                <s.icon size={16} />
              </span>
            </div>
            <p className="text-2xl font-extrabold tracking-tight" style={{ color: "var(--fc-text-900)" }}>{s.value}</p>
          </div>
        ))}
      </div>

      <div className="relative max-w-sm">
        <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input placeholder="Buscar por nome, CPF/CNPJ ou telefone" className="pl-9 h-10 text-sm rounded-full" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      {isMobile ? (
        <motion.div
          className="space-y-3"
          initial="hidden"
          animate="show"
          variants={{ hidden: { opacity: 0 }, show: { opacity: 1, transition: { staggerChildren: 0.055 } } }}
        >
          {loading ? (
            [...Array(4)].map((_, i) => (
              <div key={i} className="rounded-2xl border p-4" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)" }}>
                <div className="flex items-center gap-3">
                  <Skeleton className="h-11 w-11 rounded-xl shrink-0" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-1/2 rounded" />
                    <Skeleton className="h-3 w-1/3 rounded" />
                  </div>
                </div>
              </div>
            ))
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={Users}
              title={search ? "Nenhum cliente encontrado" : "Nenhum cliente cadastrado"}
              description={search ? "Tente outro termo de busca." : "Cadastre seu primeiro cliente para começar."}
              action={search ? undefined : { label: "Novo cliente", onClick: openNew, icon: Plus }}
            />
          ) : (
            filtered.map((c, i) => (
              <motion.div
                key={c.id}
                variants={capVariants(LIST_ITEM_VARIANTS, i)}
                className="rounded-[22px] border overflow-hidden transition-all duration-200 active:scale-[0.99]"
                style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}
              >
                <div className="p-4">
                  <button type="button" onClick={() => setHistoryClient(c)} className="flex items-start gap-3 mb-2 w-full text-left">
                     <div
                       className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-sm font-bold text-white"
                       style={{ background: colorFromString(c.name) }}
                     >
                       {initials(c.name)}
                     </div>
                     <div className="flex-1 min-w-0">
                       <p className="font-display font-semibold text-base truncate">{c.name}</p>
                       {c.cpf && <p className="text-xs text-muted-foreground tabular-nums mt-0.5">{docLabel(c.cpf)}: {formatDoc(c.cpf)}</p>}
                     </div>
                     {c.utmSource && (
                       <span className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${c.utmSource === "Tráfego Pago" ? "bg-primary/15 text-primary" : "bg-success/15 text-success"}`}>
                         <Megaphone size={10} /> {c.utmSource}
                       </span>
                     )}
                   </button>
                   {c.phone && (
                     <a href={`tel:${c.phone.replace(/\D/g, "")}`} className="text-sm text-primary flex items-center gap-1.5 mb-2">
                       <Phone size={14} /> {c.phone}
                     </a>
                   )}
                   {(c.addressStreet || c.address) && (
                     <p className="text-xs text-muted-foreground line-clamp-1">{getDisplayAddress(c)}</p>
                   )}
                   {clientStats[c.id] && (
                     <div className="mt-2.5 flex items-center gap-2 flex-wrap">
                       <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-1 rounded-lg bg-primary/10 text-primary">
                         {clientStats[c.id].count} contrato{clientStats[c.id].count !== 1 ? "s" : ""}
                       </span>
                       <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-1 rounded-lg bg-success/10 text-success tabular-nums">
                         {clientStats[c.id].total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                       </span>
                       {clientStats[c.id].lastDate && (
                         <span className="text-[10px] text-muted-foreground">Último: {new Date(clientStats[c.id].lastDate + "T12:00:00").toLocaleDateString("pt-BR")}</span>
                       )}
                     </div>
                   )}
                </div>
                <div className="flex border-t border-border">
                  {c.phone && (
                    <a
                      href={waLink(c.phone)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 flex items-center justify-center gap-1.5 py-3 text-sm font-medium text-emerald-600 hover:bg-emerald-50 transition-colors"
                    >
                      <MessageCircle size={15} /> WhatsApp
                    </a>
                  )}
                  <button
                    className="flex-1 flex items-center justify-center gap-1.5 py-3 text-sm font-medium text-muted-foreground hover:bg-muted/50 transition-colors border-l border-border"
                    onClick={() => openEdit(c)}
                  >
                    <Pencil size={15} /> Editar
                  </button>
                  <button
                    className="flex items-center justify-center gap-1.5 px-4 py-3 text-sm font-medium text-destructive hover:bg-destructive/5 transition-colors border-l border-border"
                    onClick={() => handleDeleteRequest(c)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </motion.div>
            ))
          )}
        </motion.div>
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto">
          <table className="table-premium">
            <thead>
              <tr>
                <th>Nome</th>
                <th className="hidden sm:table-cell">CPF/CNPJ</th>
                <th className="hidden md:table-cell">Telefone</th>
                <th className="hidden lg:table-cell">Origem</th>
                <th className="hidden xl:table-cell">Endereço</th>
                <th className="text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [...Array(5)].map((_, i) => (
                  <tr key={i}><td colSpan={6} className="!py-3"><Skeleton className="h-6 w-full rounded" /></td></tr>
                ))
              ) : filtered.length === 0 ? (
                <tr><td colSpan={6} className="!py-0">
                  <EmptyState
                    icon={Users}
                    title={search ? "Nenhum cliente encontrado" : "Nenhum cliente cadastrado"}
                    description={search ? "Tente outro termo de busca." : "Cadastre seu primeiro cliente para começar."}
                    action={search ? undefined : { label: "Novo cliente", onClick: openNew, icon: Plus }}
                  />
                </td></tr>
              ) : (
                filtered.map((c) => (
                  <tr key={c.id}>
                    <td className="font-medium">
                      <div className="flex items-center gap-2.5">
                        <div
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold text-white"
                          style={{ background: colorFromString(c.name) }}
                        >
                          {initials(c.name)}
                        </div>
                        <div className="min-w-0">
                          <span className="truncate block">{c.name}</span>
                          {clientStats[c.id] && (
                            <span className="text-[11px] text-muted-foreground tabular-nums">
                              {clientStats[c.id].count} contrato{clientStats[c.id].count !== 1 ? "s" : ""} · {clientStats[c.id].total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="hidden sm:table-cell text-muted-foreground tabular-nums">{c.cpf ? formatDoc(c.cpf) : "—"}</td>
                    <td className="hidden md:table-cell text-muted-foreground">{c.phone || "—"}</td>
                    <td className="hidden lg:table-cell">
                      {c.utmSource ? (
                        <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full ${c.utmSource === "Tráfego Pago" ? "bg-primary/15 text-primary" : "bg-success/15 text-success"}`}>
                          {c.utmSource}
                        </span>
                      ) : (
                        <span className="text-muted-foreground text-xs">Não definido</span>
                      )}
                    </td>
                    <td className="hidden xl:table-cell text-muted-foreground max-w-[250px] truncate">{getDisplayAddress(c)}</td>
                    <td className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg" onClick={() => setHistoryClient(c)} title="Histórico">
                          <History size={14} />
                        </Button>
                        {c.phone && (
                          <Button asChild variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-emerald-600 hover:text-emerald-600 hover:bg-emerald-50">
                            <a href={waLink(c.phone)} target="_blank" rel="noopener noreferrer" title="WhatsApp">
                              <MessageCircle size={14} />
                            </a>
                          </Button>
                        )}
                        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg" onClick={() => openEdit(c)}>
                          <Pencil size={14} />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg text-destructive hover:text-destructive" onClick={() => handleDeleteRequest(c)}>
                          <Trash2 size={14} />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent hideClose className={isMobile ? "max-w-[100vw] w-full max-h-[92dvh] rounded-t-[28px] border-0 flex flex-col p-0" : "!block max-w-2xl max-h-[90vh] overflow-y-auto overflow-x-hidden"}>
          {isMobile && (
            <div className="shrink-0 flex items-center justify-between border-b border-border px-4" style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 12px)", paddingBottom: "12px" }}>
              <div>
                <h2 className="text-lg font-display font-semibold">{editing ? "Editar cliente" : "Novo cliente"}</h2>
                <p className="text-xs text-muted-foreground mt-0.5">{editing ? "Atualize as informações" : "Preencha os dados"}</p>
              </div>
            </div>
          )}
          {!isMobile && (
            <DialogHeader className="space-y-0">
              <div className="relative overflow-hidden rounded-2xl px-5 py-5 pr-14 flex items-center gap-3.5" style={{ background: "linear-gradient(135deg, #1F4D3A 0%, #2a6b51 100%)" }}>
                <div className="absolute -right-10 -top-10 w-32 h-32 rounded-full pointer-events-none" style={{ background: "rgba(255,255,255,0.07)" }} />
                <button type="button" onClick={() => setOpen(false)} aria-label="Fechar" className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-xl text-white/85 hover:bg-white/15 transition-colors">
                  <Plus size={20} className="rotate-45" />
                </button>
                <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl" style={{ background: "rgba(255,255,255,0.18)" }}>
                  {editing ? <Pencil size={20} className="text-white" /> : <UserPlus size={20} className="text-white" />}
                </div>
                <div className="relative min-w-0">
                  <DialogTitle className="font-display text-xl text-white leading-tight">{editing ? "Editar cliente" : "Novo cliente"}</DialogTitle>
                  <p className="text-xs text-white/75 mt-1">{editing ? "Atualize as informações do cliente" : "Preencha os dados para cadastrar um novo cliente"}</p>
                </div>
              </div>
            </DialogHeader>
          )}
          <div className={isMobile ? "flex-1 overflow-y-auto px-4 py-5" : ""}>
          <div className="grid gap-5 py-3">
            {/* Personal info */}
            <div className="space-y-4">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest">Dados pessoais</p>
              <div className="grid gap-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Nome completo *</Label>
                <Input value={form.name} onChange={(e) => set("name", e.target.value)} className="rounded-lg" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="grid gap-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">{docLabel(form.cpf)}</Label>
                  <Input
                    value={form.cpf}
                    onChange={(e) => set("cpf", formatDoc(e.target.value))}
                    placeholder={DOC_PLACEHOLDER}
                    inputMode="numeric"
                    maxLength={DOC_MAX_LENGTH}
                    className="rounded-lg tabular-nums"
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">Telefone</Label>
                  <Input value={form.phone} onChange={(e) => set("phone", formatPhone(e.target.value))} placeholder="(00) 00000-0000" maxLength={15} className="rounded-lg tabular-nums" />
                </div>
              </div>
              <div className="grid gap-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Origem do lead</Label>
                <Select value={form.utmSource} onValueChange={(v) => set("utmSource", v)}>
                  <SelectTrigger className="rounded-lg">
                    <SelectValue placeholder="Selecione a origem" />
                  </SelectTrigger>
                  <SelectContent>
                    {ORIGIN_OPTIONS.map((o) => (
                      <SelectItem key={o} value={o}>{o}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Address section */}
            <div className="space-y-4 rounded-xl border border-border bg-secondary/30 p-4">
              <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-widest">Endereço</p>

              <div className="grid grid-cols-[140px_1fr] gap-3">
                <div className="grid gap-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">CEP</Label>
                  <div className="flex gap-1.5 items-center">
                    <Input
                      value={form.addressZip}
                      onChange={(e) => {
                        const formatted = formatCEP(e.target.value);
                        set("addressZip", formatted);
                        if (formatted.replace(/\D/g, "").length === 8) handleCepLookup(formatted);
                      }}
                      placeholder="00000-000"
                      maxLength={9}
                      className="rounded-lg tabular-nums"
                    />
                    {loadingCep && <Loader2 size={14} className="animate-spin text-muted-foreground shrink-0" />}
                  </div>
                </div>
                <div className="grid gap-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">Logradouro</Label>
                  <Input value={form.addressStreet} onChange={(e) => set("addressStreet", e.target.value)} placeholder="Rua, Avenida..." className="rounded-lg" />
                </div>
              </div>

              <div className="grid grid-cols-[100px_1fr] gap-3">
                <div className="grid gap-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">Número</Label>
                  <Input value={form.addressNumber} onChange={(e) => set("addressNumber", e.target.value)} placeholder="Nº" className="rounded-lg" />
                </div>
                <div className="grid gap-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">Complemento</Label>
                  <Input value={form.addressComplement} onChange={(e) => set("addressComplement", e.target.value)} placeholder="Apto, bloco... (opcional)" className="rounded-lg" />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="grid gap-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">Bairro</Label>
                  <Input value={form.addressNeighborhood} onChange={(e) => set("addressNeighborhood", e.target.value)} className="rounded-lg" />
                </div>
                <div className="grid gap-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">Cidade</Label>
                  <Input value={form.addressCity} onChange={(e) => set("addressCity", e.target.value)} className="rounded-lg" />
                </div>
                <div className="grid gap-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">Estado</Label>
                  <Input value={form.addressState} onChange={(e) => set("addressState", e.target.value)} placeholder="UF" maxLength={2} className="rounded-lg" />
                </div>
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label className="text-xs font-medium text-muted-foreground">Observações</Label>
              <Textarea value={form.notes} onChange={(e) => set("notes", e.target.value)} rows={3} className="rounded-lg" placeholder="Informações adicionais sobre o cliente (opcional)" />
            </div>
            {isMobile ? null : <Button onClick={handleSave} className="mt-1 rounded-lg h-10">{editing ? "Salvar cliente" : "Cadastrar cliente"}</Button>}
          </div>
          </div>
          {isMobile && (
            <div className="shrink-0 flex flex-col gap-2 px-4 pt-3 border-t border-border bg-background" style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 16px)" }}>
              <Button onClick={handleSave} className="h-12 w-full font-semibold rounded-lg">{editing ? "Salvar cliente" : "Cadastrar cliente"}</Button>
              <Button variant="outline" className="h-12 w-full rounded-lg" onClick={() => setOpen(false)}>Cancelar</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {historyClient && <ClientHistoryModal client={historyClient} onClose={() => setHistoryClient(null)} />}

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display">Excluir cliente</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir <strong>{deleteTarget?.name}</strong>? Esta ação é irreversível.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={handleDeleteConfirm}>
              Excluir cliente
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
