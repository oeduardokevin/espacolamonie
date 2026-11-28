// portfolio-instagram (verify_jwt = false) — feed público do Instagram para o
// portfólio, via Windsor.ai. A chave é lida do lado do servidor (windsor_settings
// ou secret WINDSOR_API_KEY) e NUNCA é exposta ao visitante. Cada post retorna o
// permalink exato (abre o post/reel real ao clicar).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const POST_FIELDS = "media_id,media_url,media_thumbnail_url,media_permalink,media_caption,media_type,media_like_count,media_comments_count,timestamp";
const PROFILE_FIELDS = "followers_count,media_count,name,username,biography";
const POST_LIMIT = 24;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const supabase = createClient(SUPABASE_URL, SERVICE_KEY);

    // chave: secret do projeto OU a primeira chave configurada no CRM
    let key = Deno.env.get("WINDSOR_API_KEY") || "";
    if (!key) {
      const { data } = await supabase.from("windsor_settings").select("api_key").not("api_key", "is", null).limit(1).maybeSingle();
      key = (data as any)?.api_key || "";
    }
    if (!key) return json({ posts: [], profile: null, configured: false });

    const limit = 12;
    const url = `https://connectors.windsor.ai/instagram?api_key=${encodeURIComponent(key)}&fields=${encodeURIComponent(POST_FIELDS)}`;
    const res = await fetch(url);
    if (!res.ok) return json({ posts: [], profile: null, configured: true, error: `windsor ${res.status}` });
    const raw = await res.json();
    const rows: any[] = Array.isArray(raw?.data) ? raw.data : (Array.isArray(raw) ? raw : []);

    // Windsor devolve uma linha de aviso quando o plano/conta está com problema
    // (ex.: "Uh-oh! You've connected more accounts than your Free plan allows...").
    const isWindsorWarning = (v: unknown) => {
      const s = String(v || "").toLowerCase();
      return s.includes("windsor.ai/app/pricing") || s.includes("uh-oh") || s.includes("upgrade here") || s.includes("your free plan");
    };
    if (rows.some((r) => isWindsorWarning(r.media_permalink) || isWindsorWarning(r.media_caption))) {
      return json({ posts: [], profile: null, configured: true, reason: "plan_limit", error: "Limite de contas do plano Windsor.ai atingido" });
    }

    const seen = new Set<string>();
    const posts = rows
      .filter((r) => r.media_permalink && !isWindsorWarning(r.media_permalink))
      .filter((r) => { const k = r.media_id || r.media_permalink; if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((a, b) => String(b.timestamp || "").localeCompare(String(a.timestamp || "")))
      .slice(0, POST_LIMIT)
      .map((r) => {
        const type = String(r.media_type || "").toUpperCase();
        return {
          id: r.media_id || r.media_permalink,
          permalink: r.media_permalink,
          thumb: r.media_thumbnail_url || r.media_url || null,
          caption: r.media_caption || "",
          is_reel: type.includes("VIDEO") || type.includes("REEL"),
          likes: Number(r.media_like_count) || 0,
          comments: Number(r.media_comments_count) || 0,
          timestamp: r.timestamp || null,
        };
      });

    // perfil (opcional)
    let profile: any = null;
    try {
      const pres = await fetch(`https://connectors.windsor.ai/instagram?api_key=${encodeURIComponent(key)}&fields=${encodeURIComponent(PROFILE_FIELDS)}`);
      if (pres.ok) {
        const praw = await pres.json();
        const prow = (Array.isArray(praw?.data) ? praw.data[0] : (Array.isArray(praw) ? praw[0] : null));
        if (prow && !isWindsorWarning(prow.username)) profile = { username: prow.username || null, name: prow.name || null, biography: prow.biography || null, followers: Number(prow.followers_count) || null, media_count: Number(prow.media_count) || null };
      }
    } catch (_) {}

    return json({ posts, profile, configured: true });
  } catch (e) {
    return json({ posts: [], profile: null, configured: false, error: String(e) });
  }
});
