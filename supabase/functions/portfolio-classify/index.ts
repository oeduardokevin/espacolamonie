// portfolio-classify (verify_jwt = true) — sugere a categoria de uma mídia do
// portfólio a partir da imagem (OpenAI vision). Apenas SUGESTÃO: o admin
// confirma/altera manualmente. Requer JWT (admin autenticado).
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const CATEGORIES = [
  "Casamentos reais", "Aniversários", "Day use", "Área externa gramada",
  "Área interna/coberta", "Área gourmet", "Piscina", "Jardim e passarela",
  "Suíte da noiva", "Decorações e detalhes", "Bastidores e limpeza", "Eventos em família",
];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });

  try {
    const { image_base64, mime_type } = await req.json();
    if (!image_base64) return json({ error: "Imagem obrigatória" }, 400);
    const apiKey = Deno.env.get("OPENAI_API_KEY");
    if (!apiKey) return json({ suggestion: null, note: "IA indisponível" });

    const mime = mime_type || "image/jpeg";
    const prompt = `Classifique a foto de um espaço de eventos em UMA das categorias abaixo (responda APENAS a categoria exata da lista):\n${CATEGORIES.map((c) => `- ${c}`).join("\n")}\nDicas: gramado/palmeiras=Área externa gramada; jardim/passarela=Jardim e passarela; piscina=Piscina; churrasqueira/cozinha/bancada=Área gourmet; salão coberto/mesas=Área interna/coberta; altar/cadeiras/corredor de casamento=Casamentos reais; quarto/espelho/penteadeira=Suíte da noiva.`;

    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [{ role: "user", content: [
          { type: "text", text: prompt },
          { type: "image_url", image_url: { url: `data:${mime};base64,${image_base64.includes(",") ? image_base64.split(",")[1] : image_base64}` } },
        ] }],
        max_tokens: 30, temperature: 0,
      }),
    });
    const data = await res.json();
    const raw = (data?.choices?.[0]?.message?.content || "").trim();
    const suggestion = CATEGORIES.find((c) => raw.toLowerCase().includes(c.toLowerCase())) || null;
    return json({ suggestion });
  } catch (e) {
    return json({ suggestion: null, error: String(e) }, 200);
  }
});
