import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const GOOGLE_CLIENT_ID = Deno.env.get('GOOGLE_CLIENT_ID')!;
const GOOGLE_CLIENT_SECRET = Deno.env.get('GOOGLE_CLIENT_SECRET')!;
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });

function addDays(d: string, n: number) {
  const [y, mo, da] = d.split('-').map(Number);
  const dt = new Date(Date.UTC(y, mo - 1, da));
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().split('T')[0];
}

// IMPORTANTE: esta funcao precisa ser identica a de google-calendar-sync.
// Ela roda DEPOIS do sync e sobrescreve start/end do evento — se ignorar a
// hora extra, desfaz o horario correto que o sync tinha acabado de gravar.
function contractEventTimes(contract: Record<string, any>): { start: any; end: any; timed: boolean } {
  const raw = String(contract.event_time || '').trim();
  const toks = raw.match(/(\d{1,2}):(\d{2})/g) || [];
  const startDate: string = contract.event_date;
  const endBase: string = contract.event_date_end || contract.event_date;
  if (toks.length === 0) {
    return { start: { date: startDate, dateTime: null }, end: { date: addDays(endBase, 1), dateTime: null }, timed: false };
  }
  const pad = (t: string) => { const [h, m] = t.split(':'); return `${String(Number(h)).padStart(2, '0')}:${m}`; };
  const shiftDateTime = (date: string, hm: string, deltaHours: number) => {
    const [y, mo, da] = date.split('-').map(Number);
    const [h, mi] = hm.split(':').map(Number);
    const dt = new Date(Date.UTC(y, mo - 1, da, h + deltaHours, mi, 0));
    return { date: dt.toISOString().slice(0, 10), hm: dt.toISOString().slice(11, 16) };
  };
  const startHM = pad(toks[0]);
  let endDate = endBase;
  let endHM: string;
  if (toks.length >= 2) {
    endHM = pad(toks[1]);
  } else {
    const sh = Number(startHM.slice(0, 2));
    const sm = startHM.slice(3, 5);
    let eh = sh + 12;
    if (eh >= 24) { eh -= 24; if (!contract.event_date_end) endDate = addDays(startDate, 1); }
    endHM = `${String(eh).padStart(2, '0')}:${sm}`;
  }
  if (endDate === startDate && endHM <= startHM) endDate = addDays(startDate, 1);

  // Hora extra: antes empurra o inicio para tras, depois estende o fim.
  const extraHours = Math.max(0, Math.min(3, Number(contract.extra_hours || 0)));
  const extraPosition = String(contract.extra_hours_position || 'after');
  let finalStartDate = startDate;
  let finalStartHM = startHM;
  let finalEndDate = endDate;
  let finalEndHM = endHM;
  if (extraHours > 0 && extraPosition === 'before') {
    const shifted = shiftDateTime(startDate, startHM, -extraHours);
    finalStartDate = shifted.date;
    finalStartHM = shifted.hm;
  } else if (extraHours > 0) {
    const shifted = shiftDateTime(endDate, endHM, extraHours);
    finalEndDate = shifted.date;
    finalEndHM = shifted.hm;
  }

  return {
    start: { dateTime: `${finalStartDate}T${finalStartHM}:00`, timeZone: 'America/Sao_Paulo', date: null },
    end: { dateTime: `${finalEndDate}T${finalEndHM}:00`, timeZone: 'America/Sao_Paulo', date: null },
    timed: true,
  };
}

async function getValidToken(supabase: any, userId: string, settings: Record<string, any>): Promise<string> {
  const expiresAt = settings.token_expires_at ? new Date(settings.token_expires_at) : null;
  const now = new Date();
  if (!expiresAt || expiresAt.getTime() - now.getTime() < 5 * 60 * 1000) {
    if (!settings.refresh_token) throw new Error('Token de atualizacao indisponivel');
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        refresh_token: settings.refresh_token,
        grant_type: 'refresh_token',
      }),
    });
    const tokens = await tokenRes.json();
    if (!tokenRes.ok || !tokens.access_token) throw new Error('Falha ao atualizar token do Google');
    const newExpiry = new Date(Date.now() + (tokens.expires_in || 3600) * 1000).toISOString();
    await supabase.from('google_settings').update({ access_token: tokens.access_token, token_expires_at: newExpiry }).eq('user_id', userId);
    return tokens.access_token;
  }
  return settings.access_token;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const admin = createClient(SUPABASE_URL, SERVICE_ROLE);

    // SEGURANCA: so o proprio dono da agenda pode reprocessar seus eventos.
    const authHeader = req.headers.get('Authorization') || '';
    const userClient = createClient(SUPABASE_URL, ANON, { global: { headers: { Authorization: authHeader } } });
    const { data: userData } = await userClient.auth.getUser();
    const caller = userData?.user;
    if (!caller) return json({ error: 'unauthenticated' }, 401);

    const body = await req.json().catch(() => ({}));
    const onlyContractId = body.contract_id || null;

    // Apenas a conta Google do proprio usuario autenticado.
    const { data: settingsList } = await admin.from('google_settings')
      .select('*').eq('is_connected', true).eq('user_id', caller.id);

    let patched = 0, skipped = 0, failed = 0;
    const errors: any[] = [];

    for (const settings of settingsList || []) {
      let token: string;
      try { token = await getValidToken(admin, settings.user_id, settings); } catch (e) { errors.push({ token_error: String((e as Error)?.message || e) }); continue; }
      const calendarId = settings.calendar_id || 'primary';

      let query = admin.from('contracts')
        .select('id, event_date, event_date_end, event_time, extra_hours, extra_hours_position, google_event_id, status')
        .eq('user_id', settings.user_id)
        .not('google_event_id', 'is', null);
      if (onlyContractId) query = query.eq('id', onlyContractId);
      const { data: contracts } = await query;

      for (const c of contracts || []) {
        if (!c.google_event_id) { skipped++; continue; }
        if (['cancelled', 'expired'].includes(c.status)) { skipped++; continue; }
        const evt = contractEventTimes(c);
        if (!evt.timed) { skipped++; continue; }
        const res = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${c.google_event_id}`,
          { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ start: evt.start, end: evt.end }) },
        );
        if (res.ok) { patched++; } else { failed++; if (errors.length < 4) errors.push({ id: c.id, status: res.status, body: (await res.text()).slice(0, 300) }); }
      }
    }
    return json({ ok: true, patched, skipped, failed, errors });
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
