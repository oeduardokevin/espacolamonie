const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const PLACEHOLDERS = [
  "NOME_CLIENTE", "CPF_CLIENTE", "ENDERECO_CLIENTE", "TELEFONE_CLIENTE", "EMAIL_CLIENTE",
  "DATA_EVENTO", "DATA_EVENTO_FIM", "HORARIO_EVENTO", "TIPO_EVENTO", "CONVIDADOS",
  "VALOR_TOTAL", "VALOR_SINAL", "PERCENTUAL_SINAL", "VALOR_RESTANTE", "PERCENTUAL_RESTANTE",
  "DATA_ASSINATURA", "CIDADE_ASSINATURA",
];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { pdfBase64 } = await req.json();
    if (!pdfBase64) {
      return new Response(JSON.stringify({ success: false, error: "PDF em base64 é obrigatório" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const GOOGLE_AI_API_KEY = Deno.env.get("GOOGLE_AI_API_KEY");
    if (!GOOGLE_AI_API_KEY) {
      return new Response(JSON.stringify({ success: false, error: "IA não configurada" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const systemPrompt = `Você converte contratos de locação de espaço (Espaço Lamoniê) em TEMPLATES reutilizáveis.

REGRAS:
1. Extraia TODO o texto do PDF preservando estrutura, cláusulas, quebras de linha e ordem.
2. Substitua dados específicos do cliente/evento por placeholders ENTRE CHAVES DUPLAS. Use APENAS esta lista:
   {{NOME_CLIENTE}}, {{CPF_CLIENTE}}, {{ENDERECO_CLIENTE}}, {{TELEFONE_CLIENTE}}, {{EMAIL_CLIENTE}},
   {{DATA_EVENTO}}, {{DATA_EVENTO_FIM}}, {{HORARIO_EVENTO}}, {{TIPO_EVENTO}}, {{CONVIDADOS}},
   {{VALOR_TOTAL}}, {{VALOR_SINAL}}, {{PERCENTUAL_SINAL}}, {{VALOR_RESTANTE}}, {{PERCENTUAL_RESTANTE}},
   {{DATA_ASSINATURA}}, {{CIDADE_ASSINATURA}}
3. MANTENHA dados do LOCADOR (Espaço Lamoniê, CNPJ, endereço da empresa, telefone da empresa) como texto fixo.
4. NÃO invente placeholders fora da lista. Se um campo do contrato não corresponder a nenhum placeholder, mantenha o texto original.
5. Retorne APENAS o texto do template, sem comentários.`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GOOGLE_AI_API_KEY}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemPrompt }] },
          contents: [
            {
              role: "user",
              parts: [
                { text: "Converta este contrato em template, seguindo as regras." },
                { inline_data: { mime_type: "application/pdf", data: pdfBase64 } },
              ],
            },
          ],
          generationConfig: { maxOutputTokens: 8192, temperature: 0.1 },
        }),
      }
    );

    if (!response.ok) {
      const text = await response.text();
      console.error("Gemini API error:", response.status, text);
      if (response.status === 429)
        return new Response(JSON.stringify({ success: false, error: "Limite de requisições. Tente em instantes." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      return new Response(JSON.stringify({ success: false, error: "Erro ao processar PDF" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const data = await response.json();
    const templateText: string = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
    if (!templateText.trim()) {
      return new Response(JSON.stringify({ success: false, error: "IA não retornou texto" }),
        { status: 422, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const found = PLACEHOLDERS.filter((p) => templateText.includes(`{{${p}}}`));

    return new Response(
      JSON.stringify({ success: true, templateText, placeholders: found, allPlaceholders: PLACEHOLDERS }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (e) {
    console.error("Error:", e);
    return new Response(JSON.stringify({ success: false, error: e instanceof Error ? e.message : "Erro" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
