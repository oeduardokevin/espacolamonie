import { useEffect, useMemo, useState } from "react";
import { capVariants } from "@/lib/listMotion";
import { motion } from "framer-motion";

const cardContainer = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.055, delayChildren: 0.04 } },
};
const cardItem = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 400, damping: 17 } },
};
import { useSearchParams } from "react-router-dom";
import {
  Plus, Search, Pencil, Trash2, Phone, Star, Instagram, Globe,
  MessageCircle, Mail, MapPin, Filter, Truck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  getSuppliers, addSupplier, updateSupplier, deleteSupplier,
  toggleSupplierFavorite, SUPPLIER_CATEGORIES,
  type Supplier, type SupplierInput,
} from "@/data/supplierStore";

const PRICE_OPTIONS = ["$", "$$", "$$$", "$$$$"];

const emptyForm: SupplierInput = {
  name: "", phone: "", email: "", category: "", services: "",
  priceRange: "", rating: 0, isFavorite: false, isActive: true,
  address: "", instagram: "", website: "", notes: "",
};

function formatPhone(value: string): string {
  const d = value.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

function waLink(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return "";
  const full = digits.length <= 11 ? `55${digits}` : digits;
  return `https://wa.me/${full}`;
}

function StarRating({ value, onChange, readOnly = false, size = 16 }: {
  value: number; onChange?: (v: number) => void; readOnly?: boolean; size?: number;
}) {
  return (
    <div className="flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          disabled={readOnly}
          onClick={() => onChange?.(n === value ? 0 : n)}
          className={`${readOnly ? "cursor-default" : "cursor-pointer hover:scale-110"} transition-transform`}
        >
          <Star
            size={size}
            className={n <= value ? "fill-amber-400 text-amber-400" : "text-muted-foreground/30"}
          />
        </button>
      ))}
    </div>
  );
}

export default function Suppliers() {
  const isMobile = useIsMobile();
  const [searchParams, setSearchParams] = useSearchParams();

  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [favOnly, setFavOnly] = useState(false);

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [form, setForm] = useState<SupplierInput>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Supplier | null>(null);

  const load = async () => {
    setLoading(true);
    try { setSuppliers(await getSuppliers()); }
    catch (e: any) { toast.error(e.message || "Erro ao carregar"); }
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  useEffect(() => {
    if (searchParams.get("new") === "1") {
      openNew();
      const next = new URLSearchParams(searchParams);
      next.delete("new");
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    suppliers.forEach((s) => s.category && set.add(s.category));
    return Array.from(set).sort();
  }, [suppliers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers.filter((s) => {
      if (favOnly && !s.isFavorite) return false;
      if (categoryFilter !== "all" && s.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.services.toLowerCase().includes(q) ||
        s.phone.includes(q.replace(/\D/g, "")) ||
        s.email.toLowerCase().includes(q)
      );
    });
  }, [suppliers, search, categoryFilter, favOnly]);

  const openNew = () => { setEditing(null); setForm(emptyForm); setOpen(true); };
  const openEdit = (s: Supplier) => {
    setEditing(s);
    const { id, createdAt, updatedAt, ...rest } = s;
    setForm(rest);
    setOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) { toast.error("Informe o nome do fornecedor"); return; }
    setSaving(true);
    try {
      if (editing) {
        await updateSupplier(editing.id, form);
        toast.success("Fornecedor atualizado");
      } else {
        await addSupplier(form);
        toast.success("Fornecedor cadastrado");
      }
      setOpen(false);
      load();
    } catch (e: any) {
      toast.error(e.message || "Erro ao salvar");
    } finally { setSaving(false); }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteSupplier(deleteTarget.id);
      toast.success("Fornecedor excluído");
      setDeleteTarget(null);
      load();
    } catch (e: any) { toast.error(e.message || "Erro ao excluir"); }
  };

  const toggleFav = async (s: Supplier) => {
    try {
      await toggleSupplierFavorite(s.id, !s.isFavorite);
      setSuppliers((prev) => prev.map((x) => x.id === s.id ? { ...x, isFavorite: !x.isFavorite } : x));
    } catch (e: any) { toast.error(e.message || "Erro"); }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
      >
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: "var(--fc-text-900)", fontFamily: "var(--font-body)" }}>
            Fornecedores
          </h1>
          <p className="text-sm mt-1" style={{ color: "var(--fc-text-500)" }}>
            Sua agenda de contatos e parceiros do dia a dia
          </p>
        </div>
        <Button onClick={openNew} className="gap-2">
          <Plus size={16} /> Novo fornecedor
        </Button>
      </motion.div>

      {/* Filters */}
      <Card className="p-4 flex flex-col md:flex-row gap-3 md:items-center">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Buscar por nome, serviço, telefone…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-10 rounded-full"
          />
        </div>
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="md:w-56">
            <Filter size={14} className="mr-2" />
            <SelectValue placeholder="Categoria" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas as categorias</SelectItem>
            {[...new Set([...categories, ...SUPPLIER_CATEGORIES])].map((c) => (
              <SelectItem key={c} value={c}>{c}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant={favOnly ? "default" : "outline"}
          onClick={() => setFavOnly((v) => !v)}
          className="gap-2"
        >
          <Star size={14} className={favOnly ? "fill-current" : ""} />
          Favoritos
        </Button>
      </Card>

      {/* List */}
      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 animate-pulse">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="rounded-[22px] border p-4 space-y-3" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)" }}>
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-2xl bg-muted shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-2/3 rounded bg-muted" />
                  <div className="h-3 w-1/3 rounded bg-muted" />
                </div>
              </div>
              <div className="h-3 w-full rounded bg-muted" />
              <div className="h-8 w-full rounded-lg bg-muted" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-12 text-center">
          <Truck className="mx-auto mb-3 text-muted-foreground" size={36} />
          <p className="font-medium">Nenhum fornecedor encontrado</p>
          <p className="text-sm text-muted-foreground mt-1">
            {suppliers.length === 0
              ? "Cadastre seu primeiro fornecedor para começar."
              : "Ajuste os filtros ou faça uma nova busca."}
          </p>
        </Card>
      ) : (
        <motion.div
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
          initial="hidden"
          animate="show"
          variants={cardContainer}
        >
          {filtered.map((s, i) => (
            <motion.div
              key={s.id}
              variants={capVariants(cardItem, i)}
              whileHover={{ y: -3, transition: { type: "spring", stiffness: 400, damping: 17 } }}
              className={`rounded-[22px] border p-4 flex flex-col gap-3 transition-shadow hover:shadow-md ${
                !s.isActive ? "opacity-60" : ""
              }`}
              style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold truncate">{s.name}</h3>
                    {!s.isActive && (
                      <Badge variant="secondary" className="text-[10px]">Inativo</Badge>
                    )}
                  </div>
                  {s.category && (
                    <Badge variant="outline" className="mt-1 text-[10px]">
                      {s.category}
                    </Badge>
                  )}
                </div>
                <button
                  onClick={() => toggleFav(s)}
                  className="shrink-0 p-1 rounded hover:bg-muted transition-colors"
                  aria-label="Favoritar"
                >
                  <Star
                    size={18}
                    className={s.isFavorite ? "fill-amber-400 text-amber-400" : "text-muted-foreground"}
                  />
                </button>
              </div>

              {s.services && (
                <p className="text-xs text-muted-foreground line-clamp-2">{s.services}</p>
              )}

              <div className="flex items-center justify-between text-xs">
                {s.rating > 0 ? <StarRating value={s.rating} readOnly size={12} /> : <span />}
                {s.priceRange && (
                  <span className="font-mono text-emerald-600 font-semibold">{s.priceRange}</span>
                )}
              </div>

              <div className="space-y-1 text-xs text-muted-foreground">
                {s.phone && (
                  <div className="flex items-center gap-2"><Phone size={12} /> {s.phone}</div>
                )}
                {s.email && (
                  <div className="flex items-center gap-2 truncate"><Mail size={12} /> {s.email}</div>
                )}
                {s.address && (
                  <div className="flex items-center gap-2 truncate"><MapPin size={12} /> {s.address}</div>
                )}
              </div>

              <div className="flex items-center justify-between gap-1 pt-2 border-t">
                <div className="flex gap-1">
                  {s.phone && (
                    <a href={waLink(s.phone)} target="_blank" rel="noreferrer"
                       className="p-1.5 rounded-md hover:bg-emerald-50 text-emerald-600 transition-colors" title="WhatsApp">
                      <MessageCircle size={14} />
                    </a>
                  )}
                  {s.phone && (
                    <a href={`tel:${s.phone.replace(/\D/g, "")}`}
                       className="p-1.5 rounded-md hover:bg-muted transition-colors" title="Ligar">
                      <Phone size={14} />
                    </a>
                  )}
                  {s.instagram && (
                    <a href={s.instagram.startsWith("http") ? s.instagram : `https://instagram.com/${s.instagram.replace("@", "")}`}
                       target="_blank" rel="noreferrer"
                       className="p-1.5 rounded-md hover:bg-pink-50 text-pink-600 transition-colors" title="Instagram">
                      <Instagram size={14} />
                    </a>
                  )}
                  {s.website && (
                    <a href={s.website.startsWith("http") ? s.website : `https://${s.website}`}
                       target="_blank" rel="noreferrer"
                       className="p-1.5 rounded-md hover:bg-blue-50 text-blue-600 transition-colors" title="Site">
                      <Globe size={14} />
                    </a>
                  )}
                </div>
                <div className="flex gap-1">
                  <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => openEdit(s)}>
                    <Pencil size={13} />
                  </Button>
                  <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:text-destructive"
                          onClick={() => setDeleteTarget(s)}>
                    <Trash2 size={13} />
                  </Button>
                </div>
              </div>
            </motion.div>
          ))}
        </motion.div>
      )}

      {/* Form modal */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Editar fornecedor" : "Novo fornecedor"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <Label htmlFor="name">Nome *</Label>
                <Input id="name" value={form.name}
                       onChange={(e) => setForm({ ...form, name: e.target.value })}
                       placeholder="Ex: Buffet Sabor & Arte" required />
              </div>

              <div>
                <Label htmlFor="category">Categoria</Label>
                <Select value={form.category || undefined}
                        onValueChange={(v) => setForm({ ...form, category: v })}>
                  <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                  <SelectContent>
                    {SUPPLIER_CATEGORIES.map((c) => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="priceRange">Faixa de preço</Label>
                <Select value={form.priceRange || undefined}
                        onValueChange={(v) => setForm({ ...form, priceRange: v })}>
                  <SelectTrigger><SelectValue placeholder="Ex: $$" /></SelectTrigger>
                  <SelectContent>
                    {PRICE_OPTIONS.map((p) => (
                      <SelectItem key={p} value={p}>{p}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="phone">Telefone / WhatsApp</Label>
                <Input id="phone" value={form.phone}
                       onChange={(e) => setForm({ ...form, phone: formatPhone(e.target.value) })}
                       placeholder="(11) 99999-9999" />
              </div>

              <div>
                <Label htmlFor="email">E-mail</Label>
                <Input id="email" type="email" value={form.email}
                       onChange={(e) => setForm({ ...form, email: e.target.value })}
                       placeholder="contato@fornecedor.com" />
              </div>

              <div className="sm:col-span-2">
                <Label htmlFor="services">O que entrega / serviços</Label>
                <Textarea id="services" value={form.services} rows={2}
                          onChange={(e) => setForm({ ...form, services: e.target.value })}
                          placeholder="Ex: Buffet completo, garçons, equipamentos de cozinha…" />
              </div>

              <div>
                <Label htmlFor="instagram">Instagram</Label>
                <Input id="instagram" value={form.instagram}
                       onChange={(e) => setForm({ ...form, instagram: e.target.value })}
                       placeholder="@fornecedor" />
              </div>

              <div>
                <Label htmlFor="website">Site</Label>
                <Input id="website" value={form.website}
                       onChange={(e) => setForm({ ...form, website: e.target.value })}
                       placeholder="www.fornecedor.com" />
              </div>

              <div className="sm:col-span-2">
                <Label htmlFor="address">Endereço</Label>
                <Input id="address" value={form.address}
                       onChange={(e) => setForm({ ...form, address: e.target.value })}
                       placeholder="Rua, número, bairro, cidade" />
              </div>

              <div className="sm:col-span-2">
                <Label>Avaliação</Label>
                <div className="mt-2">
                  <StarRating value={form.rating} onChange={(v) => setForm({ ...form, rating: v })} size={22} />
                </div>
              </div>

              <div className="sm:col-span-2">
                <Label htmlFor="notes">Observações</Label>
                <Textarea id="notes" value={form.notes} rows={3}
                          onChange={(e) => setForm({ ...form, notes: e.target.value })}
                          placeholder="Anotações internas, condições, prazos, formas de pagamento…" />
              </div>

              <div className="flex items-center justify-between rounded-md border p-3">
                <div>
                  <Label htmlFor="fav" className="cursor-pointer">Favorito</Label>
                  <p className="text-xs text-muted-foreground">Aparece primeiro na lista</p>
                </div>
                <Switch id="fav" checked={form.isFavorite}
                        onCheckedChange={(v) => setForm({ ...form, isFavorite: v })} />
              </div>

              <div className="flex items-center justify-between rounded-md border p-3">
                <div>
                  <Label htmlFor="active" className="cursor-pointer">Ativo</Label>
                  <p className="text-xs text-muted-foreground">Desative se não trabalha mais</p>
                </div>
                <Switch id="active" checked={form.isActive}
                        onCheckedChange={(v) => setForm({ ...form, isActive: v })} />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button type="submit" disabled={saving}>
                {saving ? "Salvando…" : editing ? "Salvar alterações" : "Cadastrar"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir fornecedor?</AlertDialogTitle>
            <AlertDialogDescription>
              Essa ação não pode ser desfeita. <strong>{deleteTarget?.name}</strong> será removido permanentemente.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive hover:bg-destructive/90">
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
