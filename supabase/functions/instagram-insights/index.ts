const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const CONNECTORS = {
  instagram: {
    endpoint: 'instagram',
    fields: {
      profile: 'followers_count,media_count,name,username,biography',
      daily: 'date,views,likes,comments,shares,saves,total_interactions,reach_1d,follower_count_1d',
      posts: 'media_id,media_url,media_thumbnail_url,media_permalink,media_caption,media_type,media_like_count,media_comments_count,media_engagement,timestamp',
    },
  },
  facebook: {
    endpoint: 'facebook',
    fields: {
      campaigns: 'date,account_id,account_name,campaign,campaign_id,spend,impressions,reach,clicks,inline_link_clicks,cpc,cpm,ctr,actions_lead,unique_actions_lead',
    },
  },
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    const { connector = 'instagram', action, apiKey, dateFrom, dateTo } = await req.json();

    const key = apiKey || Deno.env.get('WINDSOR_API_KEY');
    if (!key) {
      return new Response(
        JSON.stringify({ error: 'Chave da Windsor.ai não configurada' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const selected = CONNECTORS[connector as keyof typeof CONNECTORS];
    if (!selected) {
      return new Response(
        JSON.stringify({ error: `Conector desconhecido: ${connector}` }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const fields = selected.fields[action as keyof typeof selected.fields];
    if (!fields) {
      return new Response(
        JSON.stringify({ error: `Ação desconhecida: ${connector}.${action}` }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    let url = `https://connectors.windsor.ai/${selected.endpoint}?api_key=${encodeURIComponent(key)}&fields=${encodeURIComponent(fields)}`;
    if (dateFrom) url += `&date_from=${dateFrom}`;
    if (dateTo) url += `&date_to=${dateTo}`;

    const res = await fetch(url);
    if (!res.ok) {
      const text = await res.text();
      return new Response(
        JSON.stringify({ error: `Erro da Windsor.ai: ${res.status}`, detail: text }),
        { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    }

    const data = await res.json();
    return new Response(JSON.stringify(data), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: String(err) }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
