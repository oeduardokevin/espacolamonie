import { useEffect, useRef, useState } from "react";
import {
  ImagePlus, Trash2, Eye, EyeOff, Star, ArrowUp, ArrowDown, Loader2, Save, Sparkles,
  Instagram, Video, Image as ImageIcon, ExternalLink, Plus, RefreshCw, CheckCircle2,
  KeyRound, Link2, XCircle, UploadCloud, MapPin, Phone, LayoutGrid, MessageSquareQuote,
  Settings2, GripVertical, Quote, HelpCircle, Compass,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { BUILTIN_PORTFOLIO_MEDIA, PORTFOLIO_CATEGORIES, portfolioUrl, suggestCategoryByKeywords } from "@/lib/portfolio";
import { loadWindsorKey, saveWindsorKey, clearWindsorKey } from "@/lib/windsorKey";
import { getAuthUser } from "@/lib/authUser";

const db = supabase as any;
const GREEN = "#1F4D3A";
const TABS = [
  { id: "midias", label: "Mídias", Icon: LayoutGrid },
  { id: "config", label: "Configurações", Icon: Settings2 },
  { id: "instagram", label: "Instagram", Icon: Instagram },
  { id: "social", label: "Depoimentos & FAQ", Icon: MessageSquareQuote },
] as const;
type Tab = (typeof TABS)[number]["id"];

export default function PortfolioAdmin({ embedded = false }: { embedded?: boolean }) {
  const [tab, setTab] = useState<Tab>("midias");
  const [uid, setUid] = useState<string | null>(null);
  useEffect(() => { getAuthUser().then(({ data }) => setUid(data.user?.id || null)); }, []);

  return (
    <div className={embedded ? "" : "mx-auto w-full max-w-5xl px-3 py-5 sm:px-4"}>
      {!embedded && (
        <div className="mb-4">
          <h1 className="text-xl font-bold" style={{ color: GREEN, fontFamily: "'Playfair Display', serif" }}>Mídias do site</h1>
          <p className="text-sm text-muted-foreground">Gerencie as fotos e vídeos exibidos na página principal do <a href="/" target="_blank" rel="noopener noreferrer" className="underline" style={{ color: GREEN }}>espacolamonie.com.br</a>.</p>
        </div>
      )}

      {/* Sub-abas em pílula */}
      <div className="mb-5 flex gap-1.5 overflow-x-auto rounded-xl border bg-muted/40 p-1.5">
        {TABS.map(({ id, label, Icon }) => (
          <button key={id} onClick={() => setTab(id)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${tab === id ? "bg-white shadow-sm" : "text-muted-foreground hover:text-foreground"}`}
            style={tab === id ? { color: GREEN } : undefined}>
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      {uid && tab === "midias" && <MediaManager uid={uid} />}
      {uid && tab === "config" && <SettingsManager uid={uid} />}
      {uid && tab === "instagram" && <InstagramManager uid={uid} />}
      {uid && tab === "social" && <TestimonialsFaq uid={uid} />}
      {!uid && <p className="py-8 text-center text-sm text-muted-foreground">Carregando…</p>}
    </div>
  );
}

function SectionTitle({ icon, title, hint }: { icon: React.ReactNode; title: string; hint?: string }) {
  return (
    <div className="mb-3">
      <p className="flex items-center gap-2 text-sm font-semibold" style={{ color: GREEN }}>{icon} {title}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

// ─────────────────────────── MÍDIAS ───────────────────────────
function MediaManager({ uid }: { uid: string }) {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const pano360Ref = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const replacingItem = useRef<any>(null);
  const [replacingId, setReplacingId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    const { data } = await db.from("portfolio_media").select("*").order("sort_order", { ascending: true });
    let nextItems = data || [];
    const existingPaths = new Set(nextItems.map((item: any) => item.file_path));
    const missingBuiltins = BUILTIN_PORTFOLIO_MEDIA.filter(([path]) => !existingPaths.has(path));
    if (missingBuiltins.length) {
      const maxOrder = nextItems.reduce((max: number, item: any) => Math.max(max, Number(item.sort_order) || 0), 0);
      const { error } = await db.from("portfolio_media").insert(missingBuiltins.map(([path, category], index) => ({
        user_id: uid,
        title: path.split("/").pop()?.replace(/\.[^.]+$/, "") || "Mídia do site",
        category,
        media_type: "photo",
        file_path: path,
        visible: true,
        featured: false,
        sort_order: maxOrder + index + 1,
        ai_suggested_category: null,
        is_360: false,
      })));
      if (!error) {
        const refreshed = await db.from("portfolio_media").select("*").order("sort_order", { ascending: true });
        nextItems = refreshed.data || nextItems;
      }
    }
    setItems(nextItems);
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  function imgRatio(file: File): Promise<number> {
    return new Promise((res) => { const img = new Image(); img.onload = () => { res(img.naturalWidth / (img.naturalHeight || 1)); URL.revokeObjectURL(img.src); }; img.onerror = () => res(0); img.src = URL.createObjectURL(file); });
  }

  async function processFiles(files: File[], force360 = false) {
    if (!files.length) return;
    setUploading(true); setProgress({ done: 0, total: files.length });
    let ok = 0, count360 = 0, maxOrder = items.reduce((m, i) => Math.max(m, i.sort_order || 0), 0);
    for (const file of files) {
      try {
        if (file.size > 15 * 1024 * 1024) { toast.error(`${file.name} excede 15MB`); }
        else {
          const isVideo = file.type.startsWith("video/");
          let is360 = false;
          if (!isVideo) { const r = await imgRatio(file); is360 = force360 || (r >= 1.85 && r <= 2.2); }
          const ext = file.name.split(".").pop() || (isVideo ? "mp4" : "jpg");
          const path = `${uid}/${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${ext}`;
          const { error: upErr } = await supabase.storage.from("portfolio").upload(path, file, { contentType: file.type, upsert: false });
          if (upErr) { toast.error(`Falha ao enviar ${file.name}`); }
          else {
            const suggested = suggestCategoryByKeywords(file.name) || "Decorações e detalhes";
            maxOrder += 1;
            const { error: insErr } = await db.from("portfolio_media").insert({
              user_id: uid, title: file.name.replace(/\.[^.]+$/, ""), category: suggested,
              media_type: isVideo ? "video" : "photo", file_path: path, visible: true, featured: false,
              sort_order: maxOrder, ai_suggested_category: suggested, is_360: is360,
            });
            if (!insErr) { ok++; if (is360) count360++; }
          }
        }
      } catch (_) {}
      setProgress((p) => (p ? { ...p, done: p.done + 1 } : p));
    }
    setUploading(false); setProgress(null);
    if (fileRef.current) fileRef.current.value = "";
    if (pano360Ref.current) pano360Ref.current.value = "";
    if (ok) toast.success(`${ok} mídia(s) enviada(s)${count360 ? ` · ${count360} em 360°` : ""}`);
    load();
  }

  const onDrop = (e: React.DragEvent) => { e.preventDefault(); setDragOver(false); processFiles(Array.from(e.dataTransfer.files || [])); };

  async function aiSuggest(item: any) {
    const toastId = toast.loading("Analisando imagem…");
    try {
      const blob = await fetch(portfolioUrl(item.file_path)).then((r) => r.blob());
      const b64 = await new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(blob); });
      const { data, error } = await supabase.functions.invoke("portfolio-classify", { body: { image_base64: b64, mime_type: blob.type } });
      if (error) throw error;
      if (data?.suggestion) { await update(item.id, { category: data.suggestion, ai_suggested_category: data.suggestion }); toast.success(`Sugestão da IA: ${data.suggestion}`, { id: toastId }); }
      else toast.message("IA não retornou sugestão. Escolha manualmente.", { id: toastId });
    } catch { toast.error("IA indisponível. Escolha a categoria manualmente.", { id: toastId }); }
  }
  async function update(id: string, patch: Record<string, unknown>) { await db.from("portfolio_media").update(patch).eq("id", id); load(); }
  async function move(item: any, dir: -1 | 1) {
    const sorted = [...items].sort((a, b) => a.sort_order - b.sort_order);
    const idx = sorted.findIndex((i) => i.id === item.id); const swap = sorted[idx + dir];
    if (!swap) return;
    await db.from("portfolio_media").update({ sort_order: swap.sort_order }).eq("id", item.id);
    await db.from("portfolio_media").update({ sort_order: item.sort_order }).eq("id", swap.id);
    load();
  }
  async function remove(item: any) {
    if (!confirm("Remover esta mídia do portfólio?")) return;
    if (!item.file_path.startsWith("/")) await supabase.storage.from("portfolio").remove([item.file_path]);
    const { error } = await db.from("portfolio_media").delete().eq("id", item.id);
    if (error) toast.error("Não foi possível remover a mídia");
    else toast.success("Mídia removida do site");
    load();
  }

  function pickReplacement(item: any) {
    replacingItem.current = item;
    replaceRef.current?.click();
  }
  async function onReplaceFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const item = replacingItem.current;
    if (replaceRef.current) replaceRef.current.value = "";
    if (!file || !item) return;
    if (file.size > 15 * 1024 * 1024) { toast.error("O arquivo excede 15MB"); return; }
    const isVideo = file.type.startsWith("video/");
    setReplacingId(item.id);
    const toastId = toast.loading("Trocando a imagem…");
    try {
      let is360 = !!item.is_360;
      if (!isVideo) { const r = await imgRatio(file); is360 = r >= 1.85 && r <= 2.2; }
      const ext = file.name.split(".").pop() || (isVideo ? "mp4" : "jpg");
      const path = `${uid}/${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${ext}`;
      const { error: upErr } = await supabase.storage.from("portfolio").upload(path, file, { contentType: file.type, upsert: false });
      if (upErr) { toast.error("Falha ao enviar o novo arquivo", { id: toastId }); setReplacingId(null); return; }
      const { error: updErr } = await db.from("portfolio_media").update({
        file_path: path,
        media_type: isVideo ? "video" : "photo",
        is_360: isVideo ? false : is360,
      }).eq("id", item.id);
      if (updErr) { toast.error("Não foi possível atualizar a mídia", { id: toastId }); setReplacingId(null); return; }
      // Remove o arquivo antigo só se estiver no storage (não os estáticos do site).
      if (!String(item.file_path).startsWith("/")) await supabase.storage.from("portfolio").remove([item.file_path]);
      toast.success("Imagem trocada", { id: toastId });
      await load();
    } catch { toast.error("Erro ao trocar a imagem", { id: toastId }); }
    finally { setReplacingId(null); replacingItem.current = null; }
  }

  const visibleCount = items.filter((i) => i.visible).length;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border bg-white px-4 py-3">
        <p className="text-sm font-semibold" style={{ color: GREEN }}>Fotos e vídeos do site principal</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Todas as mídias cadastradas aqui aparecem na página principal de <a href="/" target="_blank" rel="noopener noreferrer" className="underline" style={{ color: GREEN }}>espacolamonie.com.br</a> quando estão visíveis. Você pode adicionar, ocultar, reorganizar ou excluir cada item.
        </p>
      </div>

      {/* Dropzone */}
      <div
        onClick={() => fileRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        className={`cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition-colors ${dragOver ? "bg-green-50" : "bg-muted/30 hover:bg-muted/50"}`}
        style={{ borderColor: dragOver ? GREEN : "#D8D2C4" }}
      >
        <input ref={fileRef} type="file" accept="image/*,video/*" multiple onChange={(e) => processFiles(Array.from(e.target.files || []))} className="hidden" />
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full" style={{ background: "#E8F0EA", color: GREEN }}>
          {uploading ? <Loader2 size={26} className="animate-spin" /> : <UploadCloud size={26} />}
        </div>
        {uploading ? (
          <p className="text-sm font-medium" style={{ color: GREEN }}>Enviando… {progress ? `${progress.done}/${progress.total}` : ""}</p>
        ) : (
          <>
            <p className="text-sm font-semibold text-foreground">Arraste fotos e vídeos aqui, ou <span style={{ color: GREEN }}>clique para enviar</span></p>
            <p className="mt-1 text-xs text-muted-foreground">JPG, PNG, WEBP, HEIC ou MP4 · até 15MB cada · categoria sugerida automaticamente · fotos 360° são detectadas sozinhas</p>
          </>
        )}
      </div>

      {/* Envio dedicado de foto 360° */}
      <div className="flex items-center gap-2 rounded-xl border bg-white p-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg" style={{ background: "#E8F0EA", color: GREEN }}><Compass size={17} /></div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Foto 360° (tour virtual)</p>
          <p className="text-xs text-muted-foreground">Panorama do drone (imagem 2:1). Vira um visualizador navegável no portfólio.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => pano360Ref.current?.click()} disabled={uploading} className="shrink-0 gap-1.5"><Compass size={14} /> Enviar 360°</Button>
        <input ref={pano360Ref} type="file" accept="image/*" multiple onChange={(e) => processFiles(Array.from(e.target.files || []), true)} className="hidden" />
        <input ref={replaceRef} type="file" accept="image/*,video/*" onChange={onReplaceFile} className="hidden" />
      </div>

      {/* Legenda de categorias */}
      <div className="flex flex-wrap gap-1.5">
        {PORTFOLIO_CATEGORIES.map((c) => <span key={c} className="rounded-full border bg-white px-2.5 py-1 text-[11px] text-muted-foreground">{c}</span>)}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 animate-pulse">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="rounded-2xl border bg-white overflow-hidden" style={{ borderColor: "var(--fc-border)" }}>
              <div className="aspect-video w-full bg-muted" />
              <div className="p-3 space-y-2">
                <div className="h-3 w-1/3 rounded bg-muted" />
                <div className="h-3 w-2/3 rounded bg-muted" />
              </div>
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border bg-white py-12 text-center">
          <ImageIcon size={34} className="mx-auto mb-3 text-muted-foreground/50" />
          <p className="text-sm font-medium text-foreground">Nenhuma mídia ainda</p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">Envie as fotos e vídeos do espaço acima. Eles aparecem no site principal agrupados por categoria — enquanto isso, o site usa as fotos padrão.</p>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between px-1">
            <p className="text-xs text-muted-foreground">{items.length} mídia(s) · {visibleCount} visível(is)</p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {items.map((item) => (
              <Card key={item.id} className={`flex gap-3 p-3 transition ${!item.visible ? "opacity-60" : ""}`}>
                <button
                  type="button"
                  onClick={() => pickReplacement(item)}
                  title="Trocar por outra imagem"
                  className="group relative h-28 w-28 shrink-0 overflow-hidden rounded-xl bg-gray-100"
                >
                  {item.media_type === "video"
                    ? <div className="flex h-full w-full items-center justify-center bg-black/80"><Video size={22} color="#fff" /></div>
                    : <img src={portfolioUrl(item.file_path)} alt="" className="h-full w-full object-cover" />}
                  {item.featured && <span className="absolute left-1.5 top-1.5 rounded-full bg-[#C9A84C] p-1 text-white"><Star size={11} fill="#fff" /></span>}
                  {item.is_360 && <span className="absolute right-1.5 top-1.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold text-white" style={{ background: GREEN }}>360°</span>}
                  <span className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/45 text-[10px] font-semibold text-white opacity-0 transition group-hover:opacity-100">
                    {replacingId === item.id ? <Loader2 size={18} className="animate-spin" /> : <><RefreshCw size={18} /><span>Trocar</span></>}
                  </span>
                  {replacingId === item.id && (
                    <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-white"><Loader2 size={18} className="animate-spin" /></span>
                  )}
                </button>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <Input defaultValue={item.title || ""} onBlur={(e) => update(item.id, { title: e.target.value })} className="h-8 text-sm" placeholder="Título (opcional)" />
                  <div className="flex items-center gap-1.5">
                    <Select value={item.category} onValueChange={(v) => update(item.id, { category: v })}>
                      <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>{PORTFOLIO_CATEGORIES.map((c) => <SelectItem key={c} value={c} className="text-xs">{c}</SelectItem>)}</SelectContent>
                    </Select>
                    {item.media_type === "photo" && (
                      <Button size="icon" variant="outline" className="h-8 w-8 shrink-0" title="Sugerir categoria com IA" onClick={() => aiSuggest(item)}><Sparkles size={14} /></Button>
                    )}
                  </div>
                  <div className="mt-auto flex flex-wrap items-center gap-1">
                    <IconToggle on={item.visible} onClick={() => update(item.id, { visible: !item.visible })} onIcon={<Eye size={14} />} offIcon={<EyeOff size={14} />} labelOn="Visível" labelOff="Oculto" />
                    <IconToggle on={item.featured} onClick={() => update(item.id, { featured: !item.featured })} onIcon={<Star size={14} fill="#C9A84C" color="#C9A84C" />} offIcon={<Star size={14} />} labelOn="Destaque" labelOff="Destaque" gold />
                    {item.media_type === "photo" && <IconToggle on={item.is_360} onClick={() => update(item.id, { is_360: !item.is_360 })} onIcon={<Compass size={14} />} offIcon={<Compass size={14} />} labelOn="360°" labelOff="360°" />}
                    <button onClick={() => pickReplacement(item)} disabled={replacingId === item.id} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted disabled:opacity-50" title="Trocar por outra imagem">{replacingId === item.id ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}</button>
                    <button onClick={() => move(item, -1)} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted" title="Subir"><ArrowUp size={14} /></button>
                    <button onClick={() => move(item, 1)} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted" title="Descer"><ArrowDown size={14} /></button>
                    <button onClick={() => remove(item)} className="ml-auto rounded-md p-1.5 text-red-600 hover:bg-red-50" title="Remover"><Trash2 size={15} /></button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function IconToggle({ on, onClick, onIcon, offIcon, labelOn, labelOff, gold }: any) {
  return (
    <button onClick={onClick} className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition ${on ? (gold ? "bg-amber-50 text-amber-700" : "bg-green-50 text-green-700") : "text-muted-foreground hover:bg-muted"}`}>
      {on ? onIcon : offIcon} {on ? labelOn : labelOff}
    </button>
  );
}

// ─────────────────────────── CONFIGURAÇÕES ───────────────────────────
function SettingsManager({ uid }: { uid: string }) {
  const [s, setS] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const heroRef = useRef<HTMLInputElement>(null);
  const [heroUploading, setHeroUploading] = useState(false);
  const avatarRef = useRef<HTMLInputElement>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);

  useEffect(() => {
    db.from("portfolio_settings").select("*").eq("user_id", uid).maybeSingle().then(({ data }: any) => {
      setS(data || { user_id: uid, headline: "", subheadline: "", whatsapp: "5531996703686", instagram_handle: "", instagram_url: "", address: "", maps_url: "", values_text: "", show_instagram: true, hero_type: "image", diferenciais: [], estrutura: [] });
    });
  }, [uid]);
  const set = (k: string, v: any) => setS((p: any) => ({ ...p, [k]: v }));

  async function save() {
    setSaving(true);
    const payload = { ...s, user_id: uid }; delete payload.id; delete payload.created_at; delete payload.updated_at;
    const { error } = await db.from("portfolio_settings").upsert({ ...payload, user_id: uid }, { onConflict: "user_id" });
    setSaving(false);
    error ? toast.error("Erro ao salvar") : toast.success("Configurações salvas");
  }
  async function uploadHero(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; if (!file) return;
    setHeroUploading(true);
    const isVideo = file.type.startsWith("video/");
    const path = `${uid}/hero_${Date.now()}.${file.name.split(".").pop() || "jpg"}`;
    const { error } = await supabase.storage.from("portfolio").upload(path, file, { contentType: file.type, upsert: true });
    setHeroUploading(false);
    if (error) { toast.error("Falha no upload"); return; }
    set("hero_path", path); set("hero_type", isVideo ? "video" : "image");
    toast.success("Capa enviada. Clique em Salvar para aplicar.");
  }
  async function uploadAvatar(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; if (!file) return;
    setAvatarUploading(true);
    const path = `${uid}/ig_avatar_${Date.now()}.${file.name.split(".").pop() || "jpg"}`;
    const { error } = await supabase.storage.from("portfolio").upload(path, file, { contentType: file.type, upsert: true });
    setAvatarUploading(false);
    if (error) { toast.error("Falha no upload"); return; }
    set("instagram_avatar_path", path);
    toast.success("Foto de perfil enviada. Clique em Salvar para aplicar.");
  }

  if (!s) return <p className="py-8 text-center text-sm text-muted-foreground">Carregando…</p>;
  const linesToArr = (v: string) => v.split("\n").map((x) => x.trim()).filter(Boolean);

  return (
    <div className="grid max-w-2xl gap-4">
      <Card className="p-4">
        <SectionTitle icon={<ImageIcon size={15} />} title="Capa (hero)" hint="Foto ou vídeo grande no topo do portfólio." />
        <div className="flex items-center gap-3">
          <div className="h-16 w-24 shrink-0 overflow-hidden rounded-lg bg-muted">
            {s.hero_path ? (s.hero_type === "video" ? <div className="flex h-full w-full items-center justify-center bg-black/80"><Video size={18} color="#fff" /></div> : <img src={portfolioUrl(s.hero_path)} className="h-full w-full object-cover" />) : <div className="flex h-full w-full items-center justify-center text-muted-foreground/50"><ImageIcon size={18} /></div>}
          </div>
          <Button variant="outline" onClick={() => heroRef.current?.click()} disabled={heroUploading} className="gap-2">
            {heroUploading ? <Loader2 size={15} className="animate-spin" /> : <ImagePlus size={15} />} {s.hero_path ? "Trocar capa" : "Enviar capa"}
          </Button>
          <input ref={heroRef} type="file" accept="image/*,video/*" onChange={uploadHero} className="hidden" />
        </div>
        <div className="mt-3 grid gap-3">
          <Field label="Título principal"><Input value={s.headline || ""} onChange={(e) => set("headline", e.target.value)} placeholder="Abraçando sonhos, transformando momentos" /></Field>
          <Field label="Subtítulo"><Input value={s.subheadline || ""} onChange={(e) => set("subheadline", e.target.value)} placeholder="Um espaço aconchegante, cercado de verde…" /></Field>
        </div>
      </Card>

      <Card className="p-4">
        <SectionTitle icon={<Phone size={15} />} title="Contato & redes" />
        <div className="grid gap-3">
          <Field label="WhatsApp (com DDI, ex: 5531996703686)"><Input value={s.whatsapp || ""} onChange={(e) => set("whatsapp", e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Instagram @"><Input value={s.instagram_handle || ""} onChange={(e) => set("instagram_handle", e.target.value)} placeholder="@espacolamonie" /></Field>
            <Field label="Instagram URL"><Input value={s.instagram_url || ""} onChange={(e) => set("instagram_url", e.target.value)} placeholder="https://instagram.com/…" /></Field>
          </div>
          <Field label="Foto de perfil do Instagram">
            <div className="flex items-center gap-3">
              <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full bg-muted">
                {s.instagram_avatar_path ? <img src={portfolioUrl(s.instagram_avatar_path)} className="h-full w-full object-cover" /> : <div className="flex h-full w-full items-center justify-center text-muted-foreground/50"><Instagram size={18} /></div>}
              </div>
              <Button variant="outline" size="sm" onClick={() => avatarRef.current?.click()} disabled={avatarUploading} className="gap-2">
                {avatarUploading ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={14} />} {s.instagram_avatar_path ? "Trocar foto" : "Enviar foto"}
              </Button>
              <input ref={avatarRef} type="file" accept="image/*" onChange={uploadAvatar} className="hidden" />
            </div>
          </Field>
          <Field label="Seguindo (opcional — a Windsor não fornece esse número)"><Input type="number" value={s.instagram_following ?? ""} onChange={(e) => set("instagram_following", e.target.value ? Number(e.target.value) : null)} placeholder="Ex: 120" /></Field>
          <p className="text-xs text-muted-foreground">Publicações e seguidores são puxados automaticamente do Instagram (via Windsor.ai). A foto de perfil e o "seguindo" você define aqui.</p>
          <label className="flex items-center gap-2 text-sm"><Switch checked={!!s.show_instagram} onCheckedChange={(v) => set("show_instagram", v)} /> Exibir seção do Instagram</label>
        </div>
      </Card>

      <Card className="p-4">
        <SectionTitle icon={<MapPin size={15} />} title="Localização" />
        <div className="grid gap-3">
          <Field label="Endereço"><Input value={s.address || ""} onChange={(e) => set("address", e.target.value)} placeholder="Rua Cascadura, 380 — Ribeirão das Neves, MG" /></Field>
          <Field label="Link do Google Maps"><Input value={s.maps_url || ""} onChange={(e) => set("maps_url", e.target.value)} placeholder="https://maps.google.com/…" /></Field>
        </div>
      </Card>

      <Card className="p-4">
        <SectionTitle icon={<Settings2 size={15} />} title="Textos do portfólio" hint="Um item por linha nos diferenciais e na estrutura." />
        <div className="grid gap-3">
          <Field label="Texto de valores"><Textarea rows={3} value={s.values_text || ""} onChange={(e) => set("values_text", e.target.value)} /></Field>
          <Field label="Diferenciais (um por linha)"><Textarea rows={4} value={(s.diferenciais || []).join("\n")} onChange={(e) => set("diferenciais", linesToArr(e.target.value))} /></Field>
          <Field label="Estrutura (um por linha)"><Textarea rows={4} value={(s.estrutura || []).join("\n")} onChange={(e) => set("estrutura", linesToArr(e.target.value))} /></Field>
        </div>
      </Card>

      <div className="sticky bottom-3 z-10">
        <Button onClick={save} disabled={saving} className="w-full gap-2 shadow-lg" style={{ background: GREEN }}>{saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Salvar configurações</Button>
      </div>
    </div>
  );
}

// ─────────────────────────── INSTAGRAM ───────────────────────────
function InstagramManager({ uid }: { uid: string }) {
  const [posts, setPosts] = useState<any[]>([]);
  const [url, setUrl] = useState(""); const [thumb, setThumb] = useState(""); const [caption, setCaption] = useState(""); const [type, setType] = useState("post");
  const [wKey, setWKey] = useState(""); const [wSaved, setWSaved] = useState(false); const [wSaving, setWSaving] = useState(false);
  const [wTesting, setWTesting] = useState(false); const [wResult, setWResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const load = () => db.from("portfolio_instagram_posts").select("*").order("sort_order", { ascending: true }).then(({ data }: any) => setPosts(data || []));
  useEffect(() => { load(); loadWindsorKey().then((k) => { setWKey(k || ""); setWSaved(!!k); }); }, []);

  async function saveWindsor() { setWSaving(true); try { await saveWindsorKey(wKey.trim()); setWSaved(!!wKey.trim()); toast.success("Chave salva"); } catch { toast.error("Erro ao salvar"); } finally { setWSaving(false); } }
  async function disconnectWindsor() { if (!confirm("Desconectar a Windsor.ai?")) return; await clearWindsorKey(); setWKey(""); setWSaved(false); setWResult(null); toast.success("Desconectado"); }
  async function testFeed() {
    setWTesting(true); setWResult(null);
    try {
      if (wKey.trim()) await saveWindsorKey(wKey.trim());
      const { data, error } = await supabase.functions.invoke("portfolio-instagram", { body: {} });
      if (error) throw error;
      const count = data?.posts?.length || 0;
      if (data?.configured === false) setWResult({ ok: false, msg: "Nenhuma chave configurada. Cole a chave da Windsor.ai e salve." });
      else if (data?.reason === "plan_limit") { setWSaved(true); setWResult({ ok: false, msg: "Chave válida, mas o plano gratuito da Windsor.ai está com contas demais. Deixe só o Instagram conectado (ou faça upgrade) e teste de novo." }); }
      else if (count > 0) { setWSaved(true); setWResult({ ok: true, msg: `Conectado! ${count} publicações carregadas do Instagram.` }); }
      else setWResult({ ok: false, msg: "Chave válida, mas nenhum post retornou. Verifique se o conector do Instagram está ativo na Windsor.ai." });
    } catch { setWResult({ ok: false, msg: "Não foi possível testar agora. Confira a chave e tente de novo." }); }
    finally { setWTesting(false); }
  }
  async function add() {
    if (!url) { toast.error("Informe a URL do post/reel"); return; }
    const maxOrder = posts.reduce((m, p) => Math.max(m, p.sort_order || 0), 0);
    const { error } = await db.from("portfolio_instagram_posts").insert({ user_id: uid, url, thumb_url: thumb || null, caption: caption || null, post_type: type, visible: true, sort_order: maxOrder + 1 });
    if (error) { toast.error("Erro ao adicionar"); return; }
    setUrl(""); setThumb(""); setCaption(""); load(); toast.success("Post adicionado");
  }
  async function remove(id: string) { await db.from("portfolio_instagram_posts").delete().eq("id", id); load(); }
  async function toggle(p: any) { await db.from("portfolio_instagram_posts").update({ visible: !p.visible }).eq("id", p.id); load(); }

  return (
    <div className="grid max-w-2xl gap-4">
      {/* Windsor */}
      <Card className="p-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <SectionTitle icon={<Link2 size={15} />} title="Conectar Instagram (Windsor.ai)" />
          <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${wSaved ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"}`}>
            {wSaved ? <><CheckCircle2 size={12} /> Conectado</> : <><XCircle size={12} /> Não conectado</>}
          </span>
        </div>
        <p className="mb-2 text-xs text-muted-foreground">Cole a API key da Windsor.ai para exibir o feed do Instagram automaticamente. A chave fica salva com segurança e não aparece para os visitantes.</p>
        <div className="flex gap-2">
          <div className="relative flex-1"><KeyRound size={15} className="absolute left-3 top-2.5 text-muted-foreground" /><Input type="password" value={wKey} onChange={(e) => setWKey(e.target.value)} placeholder="Windsor.ai API key" className="pl-9" /></div>
          <Button onClick={saveWindsor} disabled={wSaving || !wKey.trim()} className="gap-1.5 shrink-0" style={{ background: GREEN }}>{wSaving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Salvar</Button>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={testFeed} disabled={wTesting} className="gap-1.5">{wTesting ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Testar / atualizar feed</Button>
          {wSaved && <Button variant="ghost" size="sm" onClick={disconnectWindsor} className="gap-1.5 text-red-600"><Trash2 size={14} /> Desconectar</Button>}
          <a href="https://onboard.windsor.ai/login" target="_blank" rel="noreferrer" className="ml-auto inline-flex items-center gap-1 text-xs underline" style={{ color: GREEN }}><ExternalLink size={12} /> Painel Windsor.ai</a>
        </div>
        {wResult && (
          <div className={`mt-2 flex items-start gap-2 rounded-lg border p-2.5 text-xs ${wResult.ok ? "border-green-200 bg-green-50 text-green-800" : "border-amber-300 bg-amber-50 text-amber-800"}`}>
            {wResult.ok ? <CheckCircle2 size={14} className="mt-0.5 shrink-0" /> : <XCircle size={14} className="mt-0.5 shrink-0" />}<span>{wResult.msg}</span>
          </div>
        )}
      </Card>

      {/* Manual */}
      <Card className="p-4">
        <SectionTitle icon={<Plus size={15} />} title="Adicionar post/reel manualmente" hint="Reforço/fallback caso o feed automático não seja usado. Sem scraping." />
        <div className="grid gap-2">
          <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="URL do post/reel do Instagram" />
          <Input value={thumb} onChange={(e) => setThumb(e.target.value)} placeholder="URL da imagem/thumbnail (opcional)" />
          <div className="flex gap-2">
            <Select value={type} onValueChange={setType}><SelectTrigger className="w-28"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="post">Post</SelectItem><SelectItem value="reel">Reel</SelectItem></SelectContent></Select>
            <Input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Legenda (opcional)" />
            <Button onClick={add} className="shrink-0 gap-1.5" style={{ background: GREEN }}><Plus size={15} /> Adicionar</Button>
          </div>
        </div>
        {posts.length > 0 && (
          <div className="mt-3 grid gap-2">
            {posts.map((p) => (
              <div key={p.id} className="flex items-center gap-3 rounded-lg border p-2">
                {p.thumb_url ? <img src={p.thumb_url} className="h-11 w-11 rounded object-cover" /> : <div className="flex h-11 w-11 items-center justify-center rounded" style={{ background: GREEN }}><Instagram size={16} color="#fff" /></div>}
                <div className="min-w-0 flex-1"><p className="truncate text-sm">{p.caption || p.url}</p><span className="text-xs text-muted-foreground">{p.post_type}</span></div>
                <a href={p.url} target="_blank" rel="noreferrer" className="text-muted-foreground"><ExternalLink size={15} /></a>
                <button onClick={() => toggle(p)} className="text-muted-foreground">{p.visible ? <Eye size={15} /> : <EyeOff size={15} />}</button>
                <button onClick={() => remove(p.id)} className="text-red-600"><Trash2 size={15} /></button>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

// ─────────────────────────── DEPOIMENTOS & FAQ ───────────────────────────
function TestimonialsFaq({ uid }: { uid: string }) {
  const [tests, setTests] = useState<any[]>([]); const [faqs, setFaqs] = useState<any[]>([]);
  const [author, setAuthor] = useState(""); const [text, setText] = useState("");
  const [q, setQ] = useState(""); const [a, setA] = useState("");

  const load = () => {
    db.from("portfolio_testimonials").select("*").order("sort_order", { ascending: true }).then(({ data }: any) => setTests(data || []));
    db.from("portfolio_faqs").select("*").order("sort_order", { ascending: true }).then(({ data }: any) => setFaqs(data || []));
  };
  useEffect(() => { load(); }, []);
  async function addTest() { if (!author || !text) { toast.error("Preencha nome e depoimento"); return; } await db.from("portfolio_testimonials").insert({ user_id: uid, author, text, rating: 5, visible: true, sort_order: tests.length }); setAuthor(""); setText(""); load(); toast.success("Depoimento adicionado"); }
  async function addFaq() { if (!q || !a) { toast.error("Preencha pergunta e resposta"); return; } await db.from("portfolio_faqs").insert({ user_id: uid, question: q, answer: a, visible: true, sort_order: faqs.length }); setQ(""); setA(""); load(); toast.success("Pergunta adicionada"); }
  const delRow = async (t: string, id: string) => { await db.from(t).delete().eq("id", id); load(); };

  return (
    <div className="grid max-w-2xl gap-4">
      <Card className="p-4">
        <SectionTitle icon={<Quote size={15} />} title="Depoimentos" hint="Aparecem em cards com estrelas no portfólio." />
        <div className="grid gap-2">
          <Input value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="Nome do cliente" />
          <Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="Depoimento" />
          <Button onClick={addTest} className="w-fit gap-1.5" style={{ background: GREEN }}><Plus size={15} /> Adicionar depoimento</Button>
        </div>
        {tests.length > 0 && (
          <div className="mt-3 grid gap-2">
            {tests.map((t) => (
              <div key={t.id} className="flex items-start gap-2 rounded-lg border p-3"><div className="flex-1"><p className="text-sm italic">“{t.text}”</p><p className="mt-0.5 text-xs font-semibold" style={{ color: GREEN }}>{t.author}</p></div><button onClick={() => delRow("portfolio_testimonials", t.id)} className="text-red-600"><Trash2 size={15} /></button></div>
            ))}
          </div>
        )}
      </Card>

      <Card className="p-4">
        <SectionTitle icon={<HelpCircle size={15} />} title="Perguntas frequentes" hint="Exibidas em accordion no portfólio." />
        <div className="grid gap-2">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pergunta" />
          <Textarea rows={2} value={a} onChange={(e) => setA(e.target.value)} placeholder="Resposta" />
          <Button onClick={addFaq} className="w-fit gap-1.5" style={{ background: GREEN }}><Plus size={15} /> Adicionar pergunta</Button>
        </div>
        {faqs.length > 0 && (
          <div className="mt-3 grid gap-2">
            {faqs.map((f) => (
              <div key={f.id} className="flex items-start gap-2 rounded-lg border p-3"><div className="flex-1"><p className="text-sm font-semibold">{f.question}</p><p className="mt-0.5 text-xs text-muted-foreground">{f.answer}</p></div><button onClick={() => delRow("portfolio_faqs", f.id)} className="text-red-600"><Trash2 size={15} /></button></div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><Label className="mb-1.5 block text-xs font-semibold text-muted-foreground">{label}</Label>{children}</div>;
}
