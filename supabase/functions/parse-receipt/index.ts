import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Método não permitido" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const body = await req.json();
    const { image_base64, mime_type } = body;

    if (!image_base64) {
      return new Response(JSON.stringify({ error: "Imagem obrigatória" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const apiKey = Deno.env.get("OPENAI_API_KEY");
    if (!apiKey) {
      return new Response(JSON.stringify({ error: "API key não configurada" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const prompt = `Analise esta imagem de comprovante de pagamento bancário (pode ser PIX, transferência, depósito, etc.) e extraia os seguintes dados:

- "amount": valor da transação (número positivo, sem R$)
- "date": data da transação no formato YYYY-MM-DD
- "time": hora da transação (HH:MM) se disponível, senão null
- "payer_name": nome do pagador/remetente se disponível
- "receiver_name": nome do recebedor/destinatário se disponível
- "bank": nome do banco/instituição (ex: Inter, Nubank, Itaú, etc.) se identificável
- "transaction_type": tipo de transação (pix, transferencia, deposito, boleto, outro)
- "description": descrição ou observação se houver
- "transaction_id": ID/código da transação se visível

Retorne APENAS um JSON com esses campos. Se não conseguir identificar algum campo, use null.
Se a imagem não for um comprovante de pagamento, preencha "error" com "not_receipt".
Retorne null em "error" quando conseguir extrair ao menos parte dos dados.`;

    const mediaType = mime_type || "image/jpeg";
    if (!mediaType.startsWith("image/")) {
      return new Response(JSON.stringify({ error: "Envie uma imagem do comprovante para leitura automática." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const response = await fetch(
      "https://api.openai.com/v1/responses",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          input: [
            {
              role: "user",
              content: [
                { type: "input_text", text: prompt },
                { type: "input_image", image_url: `data:${mediaType};base64,${image_base64}`, detail: "high" },
              ],
            },
          ],
          temperature: 0.1,
          max_output_tokens: 1024,
          text: {
            format: {
              type: "json_schema",
              name: "receipt_data",
              strict: true,
              schema: {
                type: "object",
                additionalProperties: false,
                properties: {
                  amount: { type: ["number", "null"] },
                  date: { type: ["string", "null"], description: "Data da transação no formato YYYY-MM-DD" },
                  time: { type: ["string", "null"], description: "Hora da transação no formato HH:MM" },
                  payer_name: { type: ["string", "null"] },
                  receiver_name: { type: ["string", "null"] },
                  bank: { type: ["string", "null"] },
                  transaction_type: {
                    type: ["string", "null"],
                    enum: ["pix", "transferencia", "deposito", "boleto", "outro", null],
                  },
                  description: { type: ["string", "null"] },
                  transaction_id: { type: ["string", "null"] },
                  error: {
                    type: ["string", "null"],
                    enum: ["not_receipt", null],
                  },
                },
                required: [
                  "amount",
                  "date",
                  "time",
                  "payer_name",
                  "receiver_name",
                  "bank",
                  "transaction_type",
                  "description",
                  "transaction_id",
                  "error",
                ],
              },
            },
          },
        }),
      }
    );

    if (!response.ok) {
      const errText = await response.text();
      console.error("OpenAI API error:", response.status, errText);
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Muitas requisições. Tente novamente." }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ error: "Erro ao processar imagem" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const result = await response.json();
    const content =
      result.output_text ||
      result.output?.flatMap((item: any) => item.content || [])
        ?.find((part: any) => part.type === "output_text")?.text ||
      "{}";

    let jsonStr = content.trim();
    const jsonMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (jsonMatch) {
      jsonStr = jsonMatch[1].trim();
    }

    let parsed;
    try {
      parsed = JSON.parse(jsonStr);
    } catch {
      console.error("Failed to parse AI response:", jsonStr);
      return new Response(JSON.stringify({ error: "Não foi possível ler o comprovante. Tente uma imagem mais nítida." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (parsed?.error === "not_receipt") {
      return new Response(JSON.stringify({ error: "A imagem não parece ser um comprovante de pagamento." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ receipt: parsed }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("Error:", err);
    return new Response(JSON.stringify({ error: "Erro interno" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
