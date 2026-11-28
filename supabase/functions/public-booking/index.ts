import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const GOOGLE_CLIENT_ID = Deno.env.get('GOOGLE_CLIENT_ID')!;
const GOOGLE_CLIENT_SECRET = Deno.env.get('GOOGLE_CLIENT_SECRET')!;

// For now we use the first connected google_settings user as the "owner"
// In production you'd scope this to a specific user/tenant
async function getOwnerSettings(supabase: ReturnType<typeof createClient>) {
  const { data } = await supabase
    .from('google_settings')
    .select('*')
    .eq('is_connected', true)
    .limit(1)
    .single();
  return data;
}

async function getValidToken(supabase: ReturnType<typeof createClient>, userId: string, settings: Record<string, unknown>): Promise<string> {
  const expiresAt = settings.token_expires_at ? new Date(settings.token_expires_at as string) : null;
  const now = new Date();
  if (!expiresAt || expiresAt.getTime() - now.getTime() < 5 * 60 * 1000) {
    if (!settings.refresh_token) throw new Error('Token de atualização indisponível');
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        refresh_token: settings.refresh_token as string,
        grant_type: 'refresh_token',
      }),
    });
    const tokens = await tokenRes.json();
    if (!tokenRes.ok || !tokens.access_token) throw new Error('Falha ao atualizar o token');
    const newExpiry = new Date(Date.now() + (tokens.expires_in || 3600) * 1000).toISOString();
    await supabase.from('google_settings').update({
      access_token: tokens.access_token,
      token_expires_at: newExpiry,
    }).eq('user_id', userId);
    return tokens.access_token;
  }
  return settings.access_token as string;
}

async function syncPublicVisitToGoogle(visitId: string, confirmationToken: string) {
  const response = await fetch(`${SUPABASE_URL}/functions/v1/google-calendar-sync`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
    },
    body: JSON.stringify({
      action: 'public-sync-visit',
      visit_id: visitId,
      confirmation_token: confirmationToken,
    }),
  });

  const text = await response.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }

  if (!response.ok || body?.success === false) {
    return {
      success: false,
      status: response.status,
      error: body?.error || body?.reason || 'Falha ao sincronizar visita no Google Agenda',
      body,
    };
  }

  return {
    success: true,
    status: response.status,
    google_event_id: body?.google_event_id ?? null,
    skipped: body?.skipped ?? false,
    reason: body?.reason ?? null,
  };
}

// Default available hours: 09:00 to 20:00
const DEFAULT_AVAILABLE_HOURS = Array.from({ length: 12 }, (_, i) => i + 9);
const DEFAULT_ALLOWED_DAYS = [2, 4]; // Tuesday, Thursday

async function getScheduleSettings(supabase: ReturnType<typeof createClient>) {
  const { data } = await supabase
    .from('booking_schedule_settings')
    .select('*')
    .limit(1)
    .single();
  if (data) {
    return {
      allowed_days: data.allowed_days || DEFAULT_ALLOWED_DAYS,
      start_hour: data.start_hour ?? 9,
      end_hour: data.end_hour ?? 20,
      blocked_hours: data.blocked_hours || [],
    };
  }
  return {
    allowed_days: DEFAULT_ALLOWED_DAYS,
    start_hour: 9,
    end_hour: 20,
    blocked_hours: [] as number[],
  };
}

function isAllowedDay(dateStr: string, allowedDays: number[]): boolean {
  const d = new Date(dateStr + 'T12:00:00');
  const day = d.getDay();
  return allowedDays.includes(day);
}

async function isVisitDateBlocked(
  supabase: ReturnType<typeof createClient>,
  date: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from('visit_blocked_dates')
    .select('id')
    .eq('blocked_date', date)
    .limit(1);

  if (error) {
    console.error('Error checking blocked visit date:', error);
    throw new Error('Não foi possível verificar a disponibilidade da data');
  }

  return Boolean(data?.length);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  try {
    const body = await req.json().catch(() => ({}));
    const action = body.action as string;

    // ─── DAY USE ACTIONS ───
    if (action === 'day-use-settings') {
      const { data } = await supabase.from('day_use_settings').select('*').limit(1).maybeSingle();
      const settings = data || {
        price: 380,
        max_guests: 40,
        allowed_weekdays: [1, 2, 3, 4],
        time_slots: ['08:00 às 20:00', '09:00 às 21:00', '10:00 às 22:00', '11:00 às 23:00'],
        included_items: '- Acesso à piscina\n- Churrasqueira e bancada gourmet\n- Banheiro masculino e feminino\n- Salão coberto com mesas e cadeiras\n- Área verde com gramado',
      };
      return new Response(JSON.stringify({ settings }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (action === 'day-use-busy-dates') {
      const { start_date, end_date } = body;
      if (!start_date || !end_date) {
        return new Response(JSON.stringify({ error: 'Data inicial e data final são obrigatórias' }), { status: 400, headers: corsHeaders });
      }
      const busyDates: string[] = [];
      // Block any date with a contract (event or day use) or visit.
      //
      // Duas buscas: uma por event_date no intervalo, outra por event_date_end
      // no intervalo. Um contrato de Réveillon (31/12→01/01) com event_date
      // fora do mês pedido (ex.: consultando janeiro) só aparece na segunda —
      // sem ela, o 1º de janeiro nunca seria bloqueado nessa consulta.
      const { data: contractsByStart } = await supabase
        .from('contracts')
        .select('event_date, event_date_end')
        .gte('event_date', start_date)
        .lte('event_date', end_date)
        .neq('status', 'cancelled');
      const { data: contractsByEnd } = await supabase
        .from('contracts')
        .select('event_date, event_date_end')
        .gte('event_date_end', start_date)
        .lte('event_date_end', end_date)
        .neq('status', 'cancelled');
      for (const c of [...(contractsByStart || []), ...(contractsByEnd || [])]) {
        if (c.event_date && !busyDates.includes(c.event_date)) busyDates.push(c.event_date);
        if (c.event_date_end && !busyDates.includes(c.event_date_end)) busyDates.push(c.event_date_end);
      }
      const { data: visits } = await supabase
        .from('visits')
        .select('visit_date')
        .gte('visit_date', start_date)
        .lte('visit_date', end_date)
        .neq('status', 'Cancelada');
      for (const v of (visits || [])) {
        if (v.visit_date && !busyDates.includes(v.visit_date)) busyDates.push(v.visit_date);
      }
      return new Response(JSON.stringify({ busy_dates: busyDates }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (action === 'create-day-use') {
      // Day use desligado (nov/2026) — mesma chave em src/pages/BookDayUse.tsx.
      const DAY_USE_ENABLED = false;
      if (!DAY_USE_ENABLED) {
        return new Response(JSON.stringify({ error: 'Day use indisponível no momento.' }), {
          status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const makeSlug = (name: string) => name
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')
        .replace(/-+/g, '-').replace(/^-|-$/g, '');

      const { clientName, clientPhone, clientEmail, clientCpf, eventDate, eventTime, guestCount,
        utm_source, utm_medium, utm_campaign, utm_content, utm_term, fbclid } = body;

      if (!clientName || !clientPhone || !eventDate || !eventTime) {
        return new Response(JSON.stringify({ error: 'Campos obrigatórios não preenchidos' }), { status: 400, headers: corsHeaders });
      }

      const { data: duSettings } = await supabase.from('day_use_settings').select('*').limit(1).maybeSingle();
      const price = Number(duSettings?.price || 380);
      const allowedWeekdays: number[] = duSettings?.allowed_weekdays || [2, 3, 4];

      const dow = new Date(eventDate + 'T12:00:00').getDay();
      if (!allowedWeekdays.includes(dow)) {
        return new Response(JSON.stringify({ error: 'Dia da semana não disponível para Day Use' }), { status: 400, headers: corsHeaders });
      }

      const today = new Date().toISOString().split('T')[0];
      if (eventDate < today) {
        return new Response(JSON.stringify({ error: 'Não é possível agendar em datas passadas' }), { status: 400, headers: corsHeaders });
      }

      // Check date conflict
      const { data: conflicts } = await supabase
        .from('contracts')
        .select('id')
        .eq('event_date', eventDate)
        .neq('status', 'cancelled')
        .limit(1);
      if (conflicts && conflicts.length > 0) {
        return new Response(JSON.stringify({ error: 'Esta data acabou de ficar indisponível' }), { status: 409, headers: corsHeaders });
      }

      // Find owner
      const { data: owner } = await supabase.from('day_use_settings').select('user_id').limit(1).maybeSingle();
      let userId = owner?.user_id as string | undefined;
      if (!userId) {
        const { data: anyContract } = await supabase.from('contracts').select('user_id').limit(1).maybeSingle();
        userId = anyContract?.user_id;
      }
      if (!userId) {
        return new Response(JSON.stringify({ error: 'Sistema não configurado' }), { status: 500, headers: corsHeaders });
      }

      // Find or create client
      const normalizedPhone = String(clientPhone).replace(/\D/g, '');
      const { data: existingClients } = await supabase.from('clients').select('id, phone').eq('user_id', userId);
      const match = (existingClients || []).find((c: any) => c.phone.replace(/\D/g, '') === normalizedPhone);
      let clientId: string;
      if (match) {
        clientId = match.id;
      } else {
        const { data: newClient, error: cErr } = await supabase.from('clients').insert({
          user_id: userId,
          name: clientName.trim(),
          phone: clientPhone.trim(),
          email: clientEmail || '',
          cpf: clientCpf || '',
          notes: 'Cliente Day Use',
          utm_source: utm_source || '', utm_medium: utm_medium || '', utm_campaign: utm_campaign || '',
          utm_content: utm_content || '', utm_term: utm_term || '', fbclid: fbclid || '',
        }).select().single();
        if (cErr || !newClient) {
          return new Response(JSON.stringify({ error: 'Erro ao criar cliente' }), { status: 500, headers: corsHeaders });
        }
        clientId = newClient.id;
      }

      // Create contract (is_day_use=true, full payment required = depositPercent 100)
      const reservedUntil = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      const { data: contract, error: kErr } = await supabase.from('contracts').insert({
        user_id: userId,
        client_id: clientId,
        event_type: 'Day Use',
        event_date: eventDate,
        rental_type: 'Locação (1 dia)',
        event_time: eventTime,
        guest_count: guestCount || 0,
        total_value: price,
        deposit_percent: 100,
        deposit_value: price,
        remaining_value: price,
        status: 'awaiting_signature',
        payment_status: 'pending',
        source: 'Day Use (público)',
        reserved_until: reservedUntil,
        is_day_use: true,
      } as any).select().single();
      if (kErr || !contract) {
        console.error('contract insert err:', kErr);
        return new Response(JSON.stringify({ error: 'Erro ao criar reserva' }), { status: 500, headers: corsHeaders });
      }

      // Create signature record so /assinar/:slug works
      let slug = makeSlug(clientName) || `day-use-${contract.id.slice(0, 6)}`;
      const { data: collide } = await supabase.from('contract_signatures').select('id').eq('slug', slug).limit(1);
      if (collide && collide.length > 0) slug = `${slug}-${contract.id.slice(0, 6)}`;

      await supabase.from('contract_signatures').insert({
        contract_id: contract.id,
        client_name: clientName,
        client_phone: clientPhone,
        client_cpf: clientCpf || null,
        client_address: '',
        event_date: eventDate,
        event_type: 'Day Use',
        total_value: price,
        deposit_percent: 100,
        rental_type: 'Locação (1 dia)',
        user_id: userId,
        slug,
      } as any);

      return new Response(JSON.stringify({ success: true, slug, contract_id: contract.id }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ─── CREATE EVENT RESERVATION (Sex/Sab/Dom/Feriado) ───
    if (action === 'create-event-reservation') {
      const makeSlug = (name: string) => name
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')
        .replace(/-+/g, '-').replace(/^-|-$/g, '');

      const {
        clientName, clientPhone, clientEmail, clientCpf,
        eventType, eventDate, eventTime, guestCount,
        totalValue, depositPercent, pricingCategory,
        utm_source, utm_medium, utm_campaign, utm_content, utm_term, fbclid,
      } = body;

      if (!clientName || !clientPhone || !clientCpf || !eventDate || !eventTime || !eventType || !totalValue) {
        return new Response(JSON.stringify({ error: 'Campos obrigatórios não preenchidos' }), { status: 400, headers: corsHeaders });
      }

      const today = new Date().toISOString().split('T')[0];
      if (eventDate < today) {
        return new Response(JSON.stringify({ error: 'Não é possível reservar datas passadas' }), { status: 400, headers: corsHeaders });
      }

      // Date conflict
      const { data: conflicts } = await supabase
        .from('contracts')
        .select('id')
        .eq('event_date', eventDate)
        .neq('status', 'cancelled')
        .limit(1);
      if (conflicts && conflicts.length > 0) {
        return new Response(JSON.stringify({ error: 'Esta data acabou de ficar indisponível' }), { status: 409, headers: corsHeaders });
      }

      // Find owner
      const { data: owner } = await supabase.from('day_use_settings').select('user_id').limit(1).maybeSingle();
      let userId = owner?.user_id as string | undefined;
      if (!userId) {
        const { data: anyContract } = await supabase.from('contracts').select('user_id').limit(1).maybeSingle();
        userId = anyContract?.user_id;
      }
      if (!userId) {
        return new Response(JSON.stringify({ error: 'Sistema não configurado' }), { status: 500, headers: corsHeaders });
      }

      // Find or create client
      const normalizedPhone = String(clientPhone).replace(/\D/g, '');
      const { data: existingClients } = await supabase.from('clients').select('id, phone').eq('user_id', userId);
      const match = (existingClients || []).find((c: any) => c.phone.replace(/\D/g, '') === normalizedPhone);
      let clientId: string;
      if (match) {
        clientId = match.id;
      } else {
        const { data: newClient, error: cErr } = await supabase.from('clients').insert({
          user_id: userId,
          name: clientName.trim(),
          phone: clientPhone.trim(),
          email: clientEmail || '',
          cpf: clientCpf || '',
          notes: `Cliente Evento (${pricingCategory || 'público'})`,
          utm_source: utm_source || '', utm_medium: utm_medium || '', utm_campaign: utm_campaign || '',
          utm_content: utm_content || '', utm_term: utm_term || '', fbclid: fbclid || '',
        }).select().single();
        if (cErr || !newClient) {
          console.error('client insert err:', cErr);
          return new Response(JSON.stringify({ error: 'Erro ao criar cliente' }), { status: 500, headers: corsHeaders });
        }
        clientId = newClient.id;
      }

      const dep = Number(depositPercent) || 50;
      const total = Number(totalValue);
      const depositValue = (total * dep) / 100;
      const reservedUntil = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

      const { data: contract, error: kErr } = await supabase.from('contracts').insert({
        user_id: userId,
        client_id: clientId,
        event_type: eventType,
        event_date: eventDate,
        rental_type: 'Locação (1 dia)',
        event_time: eventTime,
        guest_count: guestCount || 0,
        total_value: total,
        deposit_percent: dep,
        deposit_value: depositValue,
        remaining_value: total - depositValue,
        status: 'awaiting_signature',
        payment_status: 'pending',
        source: `Evento público (${pricingCategory || 'web'})`,
        reserved_until: reservedUntil,
        is_day_use: false,
      } as any).select().single();
      if (kErr || !contract) {
        console.error('contract insert err:', kErr);
        return new Response(JSON.stringify({ error: 'Erro ao criar reserva' }), { status: 500, headers: corsHeaders });
      }

      let slug = makeSlug(clientName) || `evento-${contract.id.slice(0, 6)}`;
      const { data: collide } = await supabase.from('contract_signatures').select('id').eq('slug', slug).limit(1);
      if (collide && collide.length > 0) slug = `${slug}-${contract.id.slice(0, 6)}`;

      await supabase.from('contract_signatures').insert({
        contract_id: contract.id,
        client_name: clientName,
        client_phone: clientPhone,
        client_cpf: clientCpf || null,
        client_address: '',
        event_date: eventDate,
        event_type: eventType,
        total_value: total,
        deposit_percent: dep,
        rental_type: 'Locação (1 dia)',
        user_id: userId,
        slug,
      } as any);

      // Push notification (best effort)
      try {
        await fetch(`${SUPABASE_URL}/functions/v1/manage-push`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` },
          body: JSON.stringify({
            action: 'send-notification',
            title: '🎉 Nova reserva de evento!',
            body: `${clientName} reservou ${eventDate.split('-').reverse().join('/')} (${eventType}).`,
            url: '/contracts',
            tag: `event-booked-${contract.id}`,
          }),
        });
      } catch {}

      return new Response(JSON.stringify({ success: true, slug, contract_id: contract.id }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }



    // Get busy event dates for a month range (for /datas-eventos page)
    if (action === 'get-busy-event-dates') {
      const { start_date, end_date } = body;
      if (!start_date || !end_date) {
        return new Response(JSON.stringify({ error: 'Data inicial e data final são obrigatórias' }), { status: 400, headers: corsHeaders });
      }

      const busyDates: string[] = [];
      const settings = await getOwnerSettings(supabase);
      if (settings?.is_connected) {
        try {
          const token = await getValidToken(supabase, settings.user_id, settings);
          const calendarId = settings.calendar_id || 'primary';
          const timeMin = `${start_date}T00:00:00-03:00`;
          const timeMax = `${end_date}T23:59:59-03:00`;

          const eventsRes = await fetch(
            `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}&singleEvents=true&orderBy=startTime&timeZone=America/Sao_Paulo&maxResults=250`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          const eventsData = await eventsRes.json();

          for (const event of (eventsData.items || [])) {
            if (event.status === 'cancelled') continue;

            // All-day events: block the date(s)
            if (event.start?.date && !event.start?.dateTime) {
              const startStr = event.start.date; // "YYYY-MM-DD"
              const endStr = event.end?.date || startStr;
              // Google all-day events: end date is exclusive
              const startD = new Date(startStr + 'T12:00:00');
              const endD = new Date(endStr + 'T12:00:00');
              for (let d = new Date(startD); d < endD; d.setDate(d.getDate() + 1)) {
                const ds = d.toISOString().split('T')[0];
                if (!busyDates.includes(ds)) busyDates.push(ds);
              }
              continue;
            }

            // Timed events that span significant hours also block the date
            if (event.start?.dateTime) {
              const startMatch = event.start.dateTime.match(/(\d{4}-\d{2}-\d{2})T(\d{2}):/);
              const endMatch = (event.end?.dateTime || event.start.dateTime).match(/(\d{4}-\d{2}-\d{2})T(\d{2}):/);
              if (startMatch && endMatch) {
                const startHour = parseInt(startMatch[2], 10);
                const endHour = parseInt(endMatch[2], 10);
                const duration = endHour - startHour;
                // If event is 4+ hours, consider the day busy (it's likely a real event)
                if (duration >= 4) {
                  const ds = startMatch[1];
                  if (!busyDates.includes(ds)) busyDates.push(ds);
                }
              }
            }
          }
        } catch (e) {
          console.error('Error fetching Google Calendar for event dates:', e);
        }
      }

      // Also check contracts table for event dates.
      //
      // Duas buscas (event_date e event_date_end) pelo mesmo motivo do
      // day-use-busy-dates acima: um contrato de Réveillon cujo event_date
      // (31/12) cai fora do mês pedido só é encontrado pela busca em
      // event_date_end (01/01).
      const { data: contractsByStart } = await supabase
        .from('contracts')
        .select('event_date, event_date_end')
        .gte('event_date', start_date)
        .lte('event_date', end_date)
        .neq('status', 'cancelled');
      const { data: contractsByEnd } = await supabase
        .from('contracts')
        .select('event_date, event_date_end')
        .gte('event_date_end', start_date)
        .lte('event_date_end', end_date)
        .neq('status', 'cancelled');

      for (const c of [...(contractsByStart || []), ...(contractsByEnd || [])]) {
        if (c.event_date && !busyDates.includes(c.event_date)) {
          busyDates.push(c.event_date);
        }
        if (c.event_date_end && !busyDates.includes(c.event_date_end)) {
          busyDates.push(c.event_date_end);
        }
      }

      return new Response(JSON.stringify({ busy_dates: busyDates }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'get-available-slots') {
      const { date } = body;
      if (!date) {
        return new Response(JSON.stringify({ error: 'Data obrigatória' }), { status: 400, headers: corsHeaders });
      }

      const schedule = await getScheduleSettings(supabase);

      if (!isAllowedDay(date, schedule.allowed_days)) {
        return new Response(JSON.stringify({ slots: [], message: 'Este dia da semana não está disponível para visitas' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const today = new Date().toISOString().split('T')[0];
      if (date < today) {
        return new Response(JSON.stringify({ slots: [], message: 'Não é possível agendar em datas passadas' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (await isVisitDateBlocked(supabase, date)) {
        return new Response(JSON.stringify({ slots: [], message: 'Não recebemos visitas nesta data. Escolha outro dia disponível.' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Se houver evento contratado nesse dia, o dia inteiro fica indisponível
      // para visitas (o cliente escolhe a próxima quarta-feira livre).
      const { data: dayContracts } = await supabase
        .from('contracts')
        .select('id, event_date, event_date_end')
        .neq('status', 'cancelled')
        .or(`event_date.eq.${date},event_date_end.eq.${date}`);
      if (dayContracts && dayContracts.length > 0) {
        return new Response(JSON.stringify({ slots: [], message: 'Temos um evento neste dia — escolha a próxima quarta-feira livre.' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Check existing visits in DB for that date
      const { data: existingVisits } = await supabase
        .from('visits')
        .select('visit_time, status')
        .eq('visit_date', date)
        .neq('status', 'Cancelada');

      const bookedTimes = new Set(
        (existingVisits || []).map((v: any) => {
          // visit_time is "HH:MM:SS" or "HH:MM"
          return parseInt(v.visit_time.split(':')[0], 10);
        })
      );

      // Check Google Calendar for busy times
      let googleBusyHours = new Set<number>();
      const settings = await getOwnerSettings(supabase);
      if (settings?.is_connected) {
        try {
          const token = await getValidToken(supabase, settings.user_id, settings);
          const calendarId = settings.calendar_id || 'primary';
          const timeMin = `${date}T09:00:00-03:00`;
          const timeMax = `${date}T21:00:00-03:00`;
          
          const eventsRes = await fetch(
            `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}&singleEvents=true&orderBy=startTime&timeZone=America/Sao_Paulo`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          const eventsData = await eventsRes.json();
          
          for (const event of (eventsData.items || [])) {
            if (event.status === 'cancelled') continue;

            // Evento de dia inteiro (evento contratado) bloqueia o dia todo para visitas.
            if (event.start?.date && !event.start?.dateTime) {
              return new Response(JSON.stringify({ slots: [], message: 'Temos um evento neste dia — escolha a próxima quarta-feira livre.' }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
              });
            }

            if (event.start?.dateTime) {
              // Extract hour from the dateTime string directly to avoid UTC conversion
              // Google returns format like "2026-03-10T14:00:00-03:00"
              const startMatch = event.start.dateTime.match(/T(\d{2}):/);
              const endMatch = (event.end?.dateTime || event.start.dateTime).match(/T(\d{2}):/);
              const startHour = startMatch ? parseInt(startMatch[1], 10) : 0;
              const endHour = endMatch ? parseInt(endMatch[1], 10) : startHour + 1;
              // Block all hours the event spans
              for (let h = startHour; h < Math.max(endHour, startHour + 1); h++) {
                if (h >= 9 && h <= 20) googleBusyHours.add(h);
              }
            }
          }
        } catch (e) {
          console.error('Error fetching Google Calendar:', e);
        }
      }

      const AVAILABLE_HOURS = Array.from(
        { length: schedule.end_hour - schedule.start_hour + 1 },
        (_, i) => i + schedule.start_hour
      ).filter(h => !schedule.blocked_hours.includes(h));

      const slots = AVAILABLE_HOURS.map(hour => {
        const timeStr = `${hour.toString().padStart(2, '0')}:00`;
        const isBooked = bookedTimes.has(hour);
        const isGoogleBusy = googleBusyHours.has(hour);
        return {
          time: timeStr,
          available: !isBooked && !isGoogleBusy,
        };
      });

      return new Response(JSON.stringify({ slots }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'book-visit') {
      // Slug helper (no accents, lowercase, hyphenated)
      const makeSlug = (name: string) => name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9-]/g, '')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');

      const { clientName, clientPhone, interestEventDate, guestCount, visitDate, visitTime, notes, eventTypeDesired,
        lead_source, utm_source, utm_medium, utm_campaign, utm_content, utm_term, fbclid, meta_campaign_id, meta_adset_id, meta_ad_id } = body;
      const leadSource = lead_source === 'Tráfego Pago' ? 'Tráfego Pago' : 'Orgânico';

      // Validations
      if (!clientName || !clientPhone || !visitDate || !visitTime) {
        return new Response(JSON.stringify({ error: 'Campos obrigatórios não preenchidos' }), { status: 400, headers: corsHeaders });
      }

      const schedule = await getScheduleSettings(supabase);

      if (!isAllowedDay(visitDate, schedule.allowed_days)) {
        return new Response(JSON.stringify({ error: 'Este dia da semana não está disponível para visitas' }), { status: 400, headers: corsHeaders });
      }

      const today = new Date().toISOString().split('T')[0];
      if (visitDate < today) {
        return new Response(JSON.stringify({ error: 'Não é possível agendar em datas passadas' }), { status: 400, headers: corsHeaders });
      }

      if (await isVisitDateBlocked(supabase, visitDate)) {
        return new Response(JSON.stringify({ error: 'Não recebemos visitas nesta data. Escolha outro dia disponível.' }), { status: 409, headers: corsHeaders });
      }

      const hour = parseInt(visitTime.split(':')[0], 10);
      if (hour < schedule.start_hour || hour > schedule.end_hour) {
        return new Response(JSON.stringify({ error: 'Horário fora do permitido' }), { status: 400, headers: corsHeaders });
      }

      if (schedule.blocked_hours.includes(hour)) {
        return new Response(JSON.stringify({ error: 'Este horário está bloqueado' }), { status: 400, headers: corsHeaders });
      }

      // Double-booking check
      const { data: existing } = await supabase
        .from('visits')
        .select('id')
        .eq('visit_date', visitDate)
        .eq('visit_time', visitTime + ':00')
        .neq('status', 'Cancelada')
        .limit(1);

      if (existing && existing.length > 0) {
        return new Response(JSON.stringify({ error: 'Este horário acabou de ficar indisponível. Por favor, escolha outro.' }), {
          status: 409, headers: corsHeaders,
        });
      }

      // Find the owner user_id (from google_settings or first user)
      const settings = await getOwnerSettings(supabase);
      const ownerUserId = settings?.user_id;
      
      if (!ownerUserId) {
        // Fallback: get any user from visits table
        const { data: anyVisit } = await supabase.from('visits').select('user_id').limit(1).single();
        if (!anyVisit) {
          return new Response(JSON.stringify({ error: 'Sistema não configurado' }), { status: 500, headers: corsHeaders });
        }
      }

      const userId = ownerUserId || (await supabase.from('visits').select('user_id').limit(1).single()).data?.user_id;

      // Auto-create or link client
      let clientId: string | null = null;
      const normalizedPhone = clientPhone.replace(/\D/g, '');
      
      const { data: existingClients } = await supabase
        .from('clients')
        .select('id, name, phone')
        .eq('user_id', userId);
      
      const matchingClient = (existingClients || []).find(
        (c: any) => c.phone.replace(/\D/g, '') === normalizedPhone
      );
      
      if (matchingClient) {
        clientId = matchingClient.id;
        if (utm_source || leadSource) {
          await supabase.from('clients').update({
            utm_source: utm_source || leadSource,
            utm_medium: utm_medium || '',
            utm_campaign: utm_campaign || '',
          }).eq('id', matchingClient.id);
        }
      } else {
        const { data: newClient } = await supabase
          .from('clients')
          .insert({
            user_id: userId,
            name: clientName.trim(),
            phone: clientPhone.trim(),
            notes: notes || '',
            utm_source: utm_source || '',
            utm_medium: utm_medium || '',
            utm_campaign: utm_campaign || '',
            utm_content: utm_content || '',
            utm_term: utm_term || '',
            fbclid: fbclid || '',
            meta_campaign_id: meta_campaign_id || '',
            meta_adset_id: meta_adset_id || '',
            meta_ad_id: meta_ad_id || '',
          })
          .select()
          .single();
        if (newClient) clientId = newClient.id;
      }

      // Create visit
      const { data: visit, error: insertError } = await supabase.from('visits').insert({
        user_id: userId,
        client_name: clientName,
        client_phone: clientPhone,
        interest_event_date: interestEventDate || null,
        guest_count: guestCount || 0,
        visit_date: visitDate,
        visit_time: visitTime + ':00',
        notes: notes || '',
        lead_source: leadSource,
        status: 'Agendada',
        event_type_desired: eventTypeDesired || '',
        client_id: clientId,
        utm_source: utm_source || '',
        utm_medium: utm_medium || '',
        utm_campaign: utm_campaign || '',
        utm_content: utm_content || '',
        utm_term: utm_term || '',
        fbclid: fbclid || '',
        meta_campaign_id: meta_campaign_id || '',
        meta_adset_id: meta_adset_id || '',
        meta_ad_id: meta_ad_id || '',
      }).select().single();

      if (insertError) {
        console.error('Insert error:', insertError);
        // Check if it's a duplicate
        if (insertError.code === '23505') {
          return new Response(JSON.stringify({ error: 'Este horário acabou de ficar indisponível.' }), {
            status: 409, headers: corsHeaders,
          });
        }
        return new Response(JSON.stringify({ error: 'Erro ao agendar visita' }), { status: 500, headers: corsHeaders });
      }

      // Generate unique confirmation slug from client name
      let confirmationSlug = makeSlug(clientName) || `visita-${visit.id.slice(0, 6)}`;
      try {
        const { data: collide } = await supabase
          .from('visits')
          .select('id')
          .eq('confirmation_slug', confirmationSlug)
          .neq('id', visit.id)
          .limit(1);
        if (collide && collide.length > 0) {
          confirmationSlug = `${confirmationSlug}-${visit.id.slice(0, 6)}`;
        }
        await supabase.from('visits').update({ confirmation_slug: confirmationSlug }).eq('id', visit.id);
      } catch (e) {
        console.error('slug generation error:', e);
      }

      // Run Google Calendar sync + push notification in background (non-blocking)
      const backgroundTasks = async () => {
        // Google Calendar. Bot-created visits are synced by visita-api immediately after
        // booking so errors can be returned/logged and duplicate events are avoided.
        const isBotVisit = String(notes || '').includes('Agendamento via bot');
        if (settings?.is_connected && !isBotVisit) {
          try {
            const token = await getValidToken(supabase, settings.user_id, settings);
            const calendarId = settings.calendar_id || 'primary';

            const startDateTime = `${visitDate}T${visitTime}:00`;
            const endDate = new Date(`${visitDate}T${visitTime}:00`);
            endDate.setHours(endDate.getHours() + 1);
            const endTime = `${endDate.getHours().toString().padStart(2, '0')}:${endDate.getMinutes().toString().padStart(2, '0')}:00`;
            const endDateTime = `${visitDate}T${endTime}`;

            const visitDesc = [
              `👤 Cliente: ${clientName}`,
              `📞 Telefone: ${clientPhone}`,
              eventTypeDesired ? `🎉 Tipo de evento: ${eventTypeDesired}` : '',
              `📅 Data de interesse: ${interestEventDate ? interestEventDate.split('-').reverse().join('/') : '—'}`,
              `👥 Quantidade de pessoas: ${guestCount || '—'}`,
              notes ? `📝 Observações: ${notes}` : '',
              `🌐 Origem: ${leadSource}${utm_source ? ` (${utm_source})` : ''}`,
              '',
              '— Criado automaticamente pelo CRM Lamoniê',
            ].filter(Boolean).join('\n');

            const eventBody = {
              id: `lamoniev${visit.id.toLowerCase().replace(/[^0-9a-v]/g, '')}`,
              summary: `Visita - ${clientName}`,
              description: visitDesc,
              location: 'Espaço Lamoniê',
              start: { dateTime: startDateTime, timeZone: 'America/Sao_Paulo' },
              end: { dateTime: endDateTime, timeZone: 'America/Sao_Paulo' },
              colorId: '7',
              extendedProperties: { private: { visit_id: visit.id, crm: 'lamonie' } },
            };

            const googleRes = await fetch(
              `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
              { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(eventBody) }
            );
            const resBody = await googleRes.json();
            let googleEventId: string | null = null;
            let syncOk = googleRes.ok;
            if (googleRes.ok && resBody.id) {
              googleEventId = resBody.id;
              await supabase.from('visits').update({ google_event_id: googleEventId }).eq('id', visit.id);
            } else if (googleRes.status === 409) {
              // Simultaneous requests use the same deterministic event ID.
              googleEventId = eventBody.id;
              const updateRes = await fetch(
                `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${googleEventId}`,
                { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ...eventBody, id: undefined }) },
              );
              syncOk = updateRes.ok;
              if (syncOk) await supabase.from('visits').update({ google_event_id: googleEventId }).eq('id', visit.id);
            }

            await supabase.from('google_sync_logs').insert({
              user_id: userId,
              action: 'public-booking-sync',
              status: syncOk ? 'success' : 'error',
              message: syncOk ? `Public booking event: ${googleEventId}` : JSON.stringify(resBody),
              google_event_id: googleEventId,
            });
          } catch (e) {
            console.error('Google Calendar sync error:', e);
          }
        }

        // 🔔 A notificação de nova visita é enviada pelo gatilho de banco
        // (tg_push_visit_insert, no INSERT em visits) — fonte única, evita
        // o push duplicado que existia aqui.
      };

      // @ts-ignore - EdgeRuntime is available in Supabase Edge Functions
      if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime.waitUntil) {
        // @ts-ignore
        EdgeRuntime.waitUntil(backgroundTasks());
      } else {
        backgroundTasks().catch((e) => console.error('background error:', e));
      }

      return new Response(JSON.stringify({
        success: true,
        visit: {
          id: visit.id,
          clientName: visit.client_name,
          visitDate: visit.visit_date,
          visitTime: visitTime,
          confirmationSlug,
          confirmationToken: visit.confirmation_token,
        },
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ------------------------------------------------------------------
    // VISITA TÉCNICA
    // Cliente que já fechou contrato volta ao espaço com decorador, buffet ou
    // fotógrafo para tirar medidas. Identificação por nome + telefone: dois
    // dados que só quem fechou conosco tem juntos.
    // ------------------------------------------------------------------

    if (action === 'find-contract') {
      const { clientName, clientPhone } = body;
      if (!clientName || !clientPhone) {
        return new Response(JSON.stringify({ error: 'Informe o nome completo e o telefone' }), { status: 400, headers: corsHeaders });
      }

      const digits = String(clientPhone).replace(/\D/g, '');
      if (digits.length < 10) {
        return new Response(JSON.stringify({ error: 'Telefone inválido' }), { status: 400, headers: corsHeaders });
      }
      // Os 8 últimos dígitos ignoram DDD e o nono dígito, que a pessoa digita
      // de formas diferentes da que está cadastrada.
      const tail = digits.slice(-8);

      const normalizar = (t: string) => String(t || '')
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase().replace(/\s+/g, ' ').trim();

      const tokensInformados = normalizar(clientName).split(' ').filter((t: string) => t.length > 1);
      if (tokensInformados.length < 2) {
        return new Response(JSON.stringify({ error: 'Informe nome e sobrenome' }), { status: 400, headers: corsHeaders });
      }

      const hoje = new Date().toISOString().split('T')[0];

      const { data: contratos } = await supabase
        .from('contracts')
        .select('id, event_date, event_type, guest_count, status, client_id, clients!inner(id, name, phone)')
        .neq('status', 'cancelled')
        .gte('event_date', hoje)
        .order('event_date', { ascending: true });

      const bate = (contratos || []).filter((c: any) => {
        const cli = c.clients;
        if (!cli) return false;
        if (String(cli.phone || '').replace(/\D/g, '').slice(-8) !== tail) return false;
        const tokensCadastro = normalizar(cli.name).split(' ').filter(Boolean);
        // Nome e sobrenome informados precisam existir no nome cadastrado.
        return tokensInformados.every((t: string) => tokensCadastro.some((c2: string) => c2 === t));
      });

      if (bate.length === 0) {
        return new Response(JSON.stringify({ found: false }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Visitas técnicas já marcadas para esses contratos.
      const ids = bate.map((c: any) => c.id);
      const { data: tecnicas } = await supabase
        .from('visits')
        .select('id, contract_id, visit_date, visit_time, status, confirmation_slug')
        .eq('visit_kind', 'tecnica')
        .neq('status', 'Cancelada')
        .in('contract_id', ids);

      const porContrato = new Map<string, any>();
      (tecnicas || []).forEach((v: any) => porContrato.set(v.contract_id, v));

      // Devolve só o necessário para a pessoa se reconhecer. Nada de CPF,
      // endereço ou valores num endpoint público.
      const resposta = bate.map((c: any) => ({
        contractId: c.id,
        clientName: c.clients.name,
        eventDate: c.event_date,
        eventType: c.event_type,
        guestCount: c.guest_count,
        technicalVisit: porContrato.has(c.id)
          ? {
              id: porContrato.get(c.id).id,
              visitDate: porContrato.get(c.id).visit_date,
              visitTime: String(porContrato.get(c.id).visit_time || '').slice(0, 5),
              status: porContrato.get(c.id).status,
              slug: porContrato.get(c.id).confirmation_slug,
            }
          : null,
      }));

      return new Response(JSON.stringify({ found: true, contracts: resposta }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'book-technical-visit') {
      const makeSlug = (name: string) => name
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '')
        .replace(/-+/g, '-').replace(/^-|-$/g, '');

      const { contractId, clientPhone, visitDate, visitTime, notes } = body;
      if (!contractId || !clientPhone || !visitDate || !visitTime) {
        return new Response(JSON.stringify({ error: 'Campos obrigatórios não preenchidos' }), { status: 400, headers: corsHeaders });
      }

      // Nunca confiar no que veio do navegador: o contrato é relido aqui e o
      // telefone é conferido de novo antes de gravar qualquer coisa.
      const { data: contrato } = await supabase
        .from('contracts')
        .select('id, event_date, event_type, guest_count, status, user_id, client_id, clients!inner(id, name, phone)')
        .eq('id', contractId)
        .neq('status', 'cancelled')
        .maybeSingle();

      if (!contrato) {
        return new Response(JSON.stringify({ error: 'Contrato não encontrado' }), { status: 404, headers: corsHeaders });
      }

      const tail = String(clientPhone).replace(/\D/g, '').slice(-8);
      if (String((contrato as any).clients?.phone || '').replace(/\D/g, '').slice(-8) !== tail) {
        return new Response(JSON.stringify({ error: 'Não conseguimos confirmar seus dados' }), { status: 403, headers: corsHeaders });
      }

      const schedule = await getScheduleSettings(supabase);

      if (!isAllowedDay(visitDate, schedule.allowed_days)) {
        return new Response(JSON.stringify({ error: 'Este dia da semana não está disponível para visitas' }), { status: 400, headers: corsHeaders });
      }

      const hoje = new Date().toISOString().split('T')[0];
      if (visitDate < hoje) {
        return new Response(JSON.stringify({ error: 'Não é possível agendar em datas passadas' }), { status: 400, headers: corsHeaders });
      }
      if (await isVisitDateBlocked(supabase, visitDate)) {
        return new Response(JSON.stringify({ error: 'Não recebemos visitas nesta data. Escolha outro dia disponível.' }), { status: 409, headers: corsHeaders });
      }
      if (visitDate >= (contrato as any).event_date) {
        return new Response(JSON.stringify({ error: 'A visita técnica precisa ser antes do dia do seu evento' }), { status: 400, headers: corsHeaders });
      }

      const hora = parseInt(String(visitTime).split(':')[0], 10);
      if (hora < schedule.start_hour || hora > schedule.end_hour) {
        return new Response(JSON.stringify({ error: 'Horário fora do permitido' }), { status: 400, headers: corsHeaders });
      }
      if (schedule.blocked_hours.includes(hora)) {
        return new Response(JSON.stringify({ error: 'Este horário está bloqueado' }), { status: 400, headers: corsHeaders });
      }

      // Uma visita técnica ativa por contrato (o índice único no banco é a
      // trava real; isto aqui só devolve uma mensagem melhor).
      const { data: jaTem } = await supabase
        .from('visits')
        .select('id, visit_date, visit_time, confirmation_slug')
        .eq('contract_id', contractId)
        .eq('visit_kind', 'tecnica')
        .neq('status', 'Cancelada')
        .limit(1);

      if (jaTem && jaTem.length > 0) {
        return new Response(JSON.stringify({
          error: 'Você já tem uma visita técnica agendada.',
          existing: {
            id: jaTem[0].id,
            visitDate: jaTem[0].visit_date,
            visitTime: String(jaTem[0].visit_time || '').slice(0, 5),
            slug: jaTem[0].confirmation_slug,
          },
        }), { status: 409, headers: corsHeaders });
      }

      // O horário é compartilhado com as visitas comuns.
      const { data: ocupado } = await supabase
        .from('visits')
        .select('id')
        .eq('visit_date', visitDate)
        .eq('visit_time', visitTime + ':00')
        .neq('status', 'Cancelada')
        .limit(1);

      if (ocupado && ocupado.length > 0) {
        return new Response(JSON.stringify({ error: 'Este horário acabou de ficar indisponível. Por favor, escolha outro.' }), { status: 409, headers: corsHeaders });
      }

      const settings = await getOwnerSettings(supabase);
      const userId = (contrato as any).user_id || settings?.user_id;
      const cliente = (contrato as any).clients;

      const { data: visita, error: erroInsert } = await supabase.from('visits').insert({
        user_id: userId,
        client_name: cliente.name,
        client_phone: cliente.phone,
        client_id: cliente.id,
        contract_id: contractId,
        visit_kind: 'tecnica',
        interest_event_date: (contrato as any).event_date,
        guest_count: (contrato as any).guest_count || 0,
        event_type_desired: (contrato as any).event_type || '',
        visit_date: visitDate,
        visit_time: visitTime + ':00',
        notes: notes || '',
        lead_source: 'Orgânico',
        status: 'Agendada',
      }).select().single();

      if (erroInsert) {
        console.error('Insert technical visit error:', erroInsert);
        if (erroInsert.code === '23505') {
          return new Response(JSON.stringify({ error: 'Este horário acabou de ficar indisponível, ou você já tem uma visita técnica marcada.' }), { status: 409, headers: corsHeaders });
        }
        return new Response(JSON.stringify({ error: 'Erro ao agendar a visita técnica' }), { status: 500, headers: corsHeaders });
      }

      let slug = `tecnica-${makeSlug(cliente.name)}` || `tecnica-${visita.id.slice(0, 6)}`;
      try {
        const { data: colide } = await supabase
          .from('visits').select('id').eq('confirmation_slug', slug).neq('id', visita.id).limit(1);
        if (colide && colide.length > 0) slug = `${slug}-${visita.id.slice(0, 6)}`;
        await supabase.from('visits').update({ confirmation_slug: slug }).eq('id', visita.id);
      } catch (e) {
        console.error('slug generation error:', e);
      }

      // A sincronização central já sabe montar o evento de visita técnica com
      // título e cor próprios — não duplicamos a chamada ao Google aqui.
      const googleSync = await syncPublicVisitToGoogle(visita.id, visita.confirmation_token);
      if (!googleSync.success) console.error('Google sync (visita técnica):', googleSync);

      // O push sai do gatilho tg_push_visit_insert, que também diferencia o tipo.

      return new Response(JSON.stringify({
        success: true,
        visit: {
          id: visita.id,
          clientName: visita.client_name,
          visitDate: visita.visit_date,
          visitTime: String(visitTime),
          eventDate: (contrato as any).event_date,
          confirmationSlug: slug,
          confirmationToken: visita.confirmation_token,
        },
      }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (action === 'reschedule-visit') {
      const { visitId, confirmationToken, newDate, newTime } = body;

      if (!visitId || !confirmationToken || !newDate || !newTime) {
        return new Response(JSON.stringify({ error: 'Campos obrigatórios não preenchidos' }), { status: 400, headers: corsHeaders });
      }

      // Validate visit exists and token matches
      const { data: visit, error: visitErr } = await supabase
        .from('visits')
        .select('*')
        .eq('id', visitId)
        .eq('confirmation_token', confirmationToken)
        .single();

      if (visitErr || !visit) {
        return new Response(JSON.stringify({ error: 'Visita não encontrada ou token inválido' }), { status: 404, headers: corsHeaders });
      }

      const schedule = await getScheduleSettings(supabase);

      if (!isAllowedDay(newDate, schedule.allowed_days)) {
        return new Response(JSON.stringify({ error: 'Este dia da semana não está disponível para visitas' }), { status: 400, headers: corsHeaders });
      }

      const today = new Date().toISOString().split('T')[0];
      if (newDate < today) {
        return new Response(JSON.stringify({ error: 'Não é possível agendar em datas passadas' }), { status: 400, headers: corsHeaders });
      }

      if (await isVisitDateBlocked(supabase, newDate)) {
        return new Response(JSON.stringify({ error: 'Não recebemos visitas nesta data. Escolha outro dia disponível.' }), { status: 409, headers: corsHeaders });
      }

      const hour = parseInt(newTime.split(':')[0], 10);
      if (hour < schedule.start_hour || hour > schedule.end_hour || schedule.blocked_hours.includes(hour)) {
        return new Response(JSON.stringify({ error: 'Horário indisponível' }), { status: 400, headers: corsHeaders });
      }

      // Double-booking check (exclude current visit)
      const { data: existing } = await supabase
        .from('visits')
        .select('id')
        .eq('visit_date', newDate)
        .eq('visit_time', newTime + ':00')
        .neq('status', 'Cancelada')
        .neq('id', visitId)
        .limit(1);

      if (existing && existing.length > 0) {
        return new Response(JSON.stringify({ error: 'Este horário acabou de ficar indisponível.' }), { status: 409, headers: corsHeaders });
      }

      // Update visit
      const { data: updatedVisit, error: updateErr } = await supabase.from('visits').update({
        visit_date: newDate,
        visit_time: newTime + ':00',
        status: 'Agendada',
        confirmed_at: null,
      }).eq('id', visitId).select('*').single();

      if (updateErr || !updatedVisit) {
        return new Response(JSON.stringify({ error: 'Erro ao reagendar' }), { status: 500, headers: corsHeaders });
      }

      // Sync Google Calendar immediately, not in background. The central sync
      // updates the existing event or creates a new one if the old ID is gone.
      const googleSync = await syncPublicVisitToGoogle(updatedVisit.id, updatedVisit.confirmation_token);
      if (!googleSync.success) {
        console.error('Google Calendar reschedule sync error:', googleSync);
      }

      // Background: push notification only
      const rescheduleBackground = async () => {
        try {
          await fetch(`${SUPABASE_URL}/functions/v1/manage-push`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "Authorization": `Bearer ${SUPABASE_SERVICE_ROLE_KEY}` },
            body: JSON.stringify({
              action: 'send-notification',
              title: '🔄 Visita Reagendada!',
              body: `${visit.client_name} reagendou para ${newDate.split('-').reverse().join('/')} às ${newTime}h.`,
              url: '/visits',
              tag: `visit-rescheduled-${visitId}`
            })
          });
        } catch {}
      };

      // @ts-ignore - EdgeRuntime is available in Supabase Edge Functions
      if (typeof EdgeRuntime !== 'undefined' && (EdgeRuntime as any).waitUntil) {
        // @ts-ignore
        (EdgeRuntime as any).waitUntil(rescheduleBackground());
      } else {
        rescheduleBackground().catch((e) => console.error('reschedule bg error:', e));
      }

      return new Response(JSON.stringify({ success: true, google_sync: googleSync }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Ação desconhecida' }), { status: 400, headers: corsHeaders });
  } catch (err) {
    console.error('public-booking error:', err);
    return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: corsHeaders });
  }
});
