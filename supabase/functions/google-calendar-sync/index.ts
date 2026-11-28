import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const GOOGLE_CLIENT_ID = Deno.env.get('GOOGLE_CLIENT_ID')!;
const GOOGLE_CLIENT_SECRET = Deno.env.get('GOOGLE_CLIENT_SECRET')!;

const CONTRACT_STATUS_LABELS: Record<string, string> = {
  awaiting_documents: 'Aguardando Documentos',
  awaiting_signature: 'Aguardando Assinatura',
  signed: 'Assinado',
  confirmed: 'Confirmado',
  cancelled: 'Cancelado',
};

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  pending: 'Pendente',
  deposit_paid: 'Sinal Pago',
  paid_full: 'Pago Total',
};

// Google Calendar color IDs
const PAYMENT_COLOR_IDS: Record<string, string> = {
  pending: '5',      // banana (amarelo)
  deposit_paid: '2', // sage (verde claro)
  paid_full: '3',    // grape (uva) — evento pago integralmente
  cancelled: '8',    // graphite
};

/**
 * Visita técnica na agenda.
 *
 * Cor 6 (tangerine/laranja) é a única do Google que ainda não estava em uso —
 * contratos usam 2/3/5/8 e visitas comuns 5/7/10 — então ela identifica a
 * visita técnica de relance, sem confundir com nada.
 */
const VISITA_TECNICA_COLOR_ID = '6';

function ehVisitaTecnica(visit: Record<string, any>): boolean {
  return visit?.visit_kind === 'tecnica';
}

function tituloVisita(visit: Record<string, any>): string {
  return ehVisitaTecnica(visit)
    ? `[Visita técnica] ${visit.client_name}`
    : `[Visita Lamoniê] ${visit.client_name}`;
}

function corVisita(visit: Record<string, any>): string {
  if (ehVisitaTecnica(visit)) return VISITA_TECNICA_COLOR_ID;
  return visit.status === 'Confirmada' ? '10' : visit.status === 'Remarcada' ? '5' : '7';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  // Parse body early to check for cron action
  const body = await req.json().catch(() => ({}));
  const action = body.action as string;

  // Cron-based sync: no user auth needed, syncs all users
  if (action === 'sync-all-contracts-cron') {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    try {
      // Get all connected google_settings
      const { data: allSettings } = await supabase
        .from('google_settings')
        .select('*')
        .eq('is_connected', true);

      if (!allSettings || allSettings.length === 0) {
        return new Response(JSON.stringify({ success: true, message: 'No connected users' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      let totalSynced = 0;
      let totalCancelledDeleted = 0;
      let totalOrphanDeleted = 0;
      let totalDeletedFromCrm = 0;
      let totalVisitsSynced = 0;
      let totalVisitsActive = 0;
      let totalVisitsDeleted = 0;
      let totalVisitsDeletedCandidates = 0;
      const { data: allCrmContractsForCleanup } = await supabase
        .from('contracts')
        .select('id,status,google_event_id');
      const globalContractStatusById = new Map((allCrmContractsForCleanup || []).map((c: any) => [c.id, c.status]));
      const globalGoogleEventIdByContract = new Map((allCrmContractsForCleanup || []).map((c: any) => [c.id, c.google_event_id || null]));
      for (const settings of allSettings) {
        try {
          const { data: allContracts } = await supabase
            .from('contracts')
            .select('*')
            .eq('user_id', settings.user_id);
          const { data: allVisits } = await supabase
            .from('visits')
            .select('*')
            .eq('user_id', settings.user_id);

          const contracts = allContracts || [];
          const visits = allVisits || [];
          const activeContracts = contracts.filter((c: any) => c.status !== 'cancelled' && c.status !== 'expired');
          const cancelledWithEvent = contracts.filter((c: any) => (c.status === 'cancelled' || c.status === 'expired') && c.google_event_id);
          const activeVisits = visits.filter((v: any) => v.status !== 'Cancelada');
          const cancelledVisitsWithEvent = visits.filter((v: any) => v.status === 'Cancelada' && v.google_event_id);
          totalVisitsActive += activeVisits.length;
          totalVisitsDeletedCandidates += cancelledVisitsWithEvent.length;

          const token = await getValidToken(supabase, settings.user_id, settings);
          const calendarId = settings.calendar_id || 'primary';

          for (const contract of cancelledWithEvent) {
            try {
              const deleteRes = await deleteGoogleCalendarEvent(token, calendarId, contract.google_event_id);
              const isOk = deleteRes.status === 204 || deleteRes.status === 404;
              await supabase.from('contracts').update({ google_event_id: null }).eq('id', contract.id);
              if (isOk) totalCancelledDeleted++;
              await supabase.from('google_sync_logs').insert({
                user_id: settings.user_id,
                contract_id: contract.id,
                action: 'cron-delete-inactive-contract-event',
                status: isOk ? 'success' : 'error',
                message: isOk
                  ? `Inactive contract event ${contract.google_event_id} deleted by cron`
                  : `Failed to delete inactive contract event ${contract.google_event_id} by cron (status ${deleteRes.status})`,
                google_event_id: contract.google_event_id,
              });
            } catch (err) {
              console.error(`Cron: Failed to delete inactive contract ${contract.id}:`, err);
            }
          }

          for (const visit of cancelledVisitsWithEvent) {
            try {
              const deleteRes = await deleteGoogleCalendarEvent(token, calendarId, visit.google_event_id);
              const isOk = deleteRes.status === 204 || deleteRes.status === 404 || deleteRes.status === 410;
              await supabase.from('visits').update({ google_event_id: null }).eq('id', visit.id);
              if (isOk) totalVisitsDeleted++;
              await supabase.from('google_sync_logs').insert({
                user_id: settings.user_id,
                action: 'cron-delete-cancelled-visit-event',
                status: isOk ? 'success' : 'error',
                message: isOk
                  ? `Cancelled visit event ${visit.google_event_id} deleted by cron`
                  : `Failed to delete cancelled visit event ${visit.google_event_id} by cron (status ${deleteRes.status})`,
                google_event_id: visit.google_event_id,
              });
            } catch (err) {
              console.error(`Cron: Failed to delete cancelled visit ${visit.id}:`, err);
            }
          }

          const orphanCleanup = await cleanupOrphanContractEvents({
            supabase,
            userId: settings.user_id,
            token,
            calendarId,
            contractStatusById: globalContractStatusById,
            googleEventIdByContract: globalGoogleEventIdByContract,
          });
          totalOrphanDeleted += orphanCleanup.deleted;
          const orphanDeletedIdSet = new Set(orphanCleanup.deleted_event_ids);
          for (const contract of activeContracts) {
            if (contract.google_event_id && orphanDeletedIdSet.has(contract.google_event_id)) {
              contract.google_event_id = null;
            }
          }

          if (activeContracts.length === 0) continue;

          const clientIds = [...new Set(activeContracts.map((c: any) => c.client_id))];
          const { data: clients } = await supabase.from('clients').select('*').in('id', clientIds);
          const clientMap: Record<string, any> = {};
          (clients || []).forEach((c: any) => { clientMap[c.id] = c; });

          // Also fetch payments to update payment_status before syncing
          const contractIds = activeContracts.map((c: any) => c.id);
          const { data: allPayments } = await supabase
            .from('payments')
            .select('*')
            .in('contract_id', contractIds);

          const paymentsByContract: Record<string, number> = {};
          (allPayments || []).forEach((p: any) => {
            paymentsByContract[p.contract_id] = (paymentsByContract[p.contract_id] || 0) + Number(p.amount);
          });

          // Update payment_status based on actual payments
          for (const contract of activeContracts) {
            const totalPaid = paymentsByContract[contract.id] || 0;
            let newStatus = 'pending';
            if (totalPaid >= Number(contract.total_value)) newStatus = 'paid_full';
            else if (totalPaid > 0) newStatus = 'deposit_paid';

            if (newStatus !== contract.payment_status) {
              const remaining = Math.max(0, Number(contract.total_value) - totalPaid);
              await supabase.from('contracts').update({
                payment_status: newStatus,
                remaining_value: remaining,
              }).eq('id', contract.id);
              contract.payment_status = newStatus;
              contract.remaining_value = remaining;
            }
          }

          for (const contract of activeContracts) {
            try {
              const client = clientMap[contract.client_id];
              if (!client) continue;

              const title = `Lamoniê — ${client.name} — ${contract.event_type}`;
              const description = buildDescription(contract, client);
              const colorId = PAYMENT_COLOR_IDS[contract.payment_status] || '5';

              const evt = contractEventTimes(contract);

              const eventBody = {
                summary: title, description,
                location: 'Espaço Lamoniê — Endereço do espaço',
                start: evt.start,
                end: evt.end,
                colorId,
                extendedProperties: { private: { contract_id: contract.id, crm: 'lamonie' } },
              };

              let googleEventId = contract.google_event_id;
              let googleRes;

              if (googleEventId) {
                const existingGoogleEvent = await getGoogleCalendarEvent(token, calendarId, googleEventId);
                if (await shouldDeleteContractBecauseGoogleEventWasDeleted(existingGoogleEvent)) {
                  await deleteContractBecauseGoogleEventWasDeleted({
                    supabase,
                    userId: settings.user_id,
                    contractId: contract.id,
                    googleEventId,
                    reason: `Google event was deleted/cancelled (status ${existingGoogleEvent.status})`,
                  });
                  totalDeletedFromCrm++;
                  continue;
                }

                googleRes = await fetch(
                  `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${googleEventId}`,
                  { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(eventBody) }
                );
                if (!googleRes.ok && (googleRes.status === 404 || googleRes.status === 410)) {
                  await deleteContractBecauseGoogleEventWasDeleted({
                    supabase,
                    userId: settings.user_id,
                    contractId: contract.id,
                    googleEventId,
                    reason: `Google event disappeared during sync (status ${googleRes.status})`,
                  });
                  totalDeletedFromCrm++;
                  continue;
                }
              }

              if (!googleEventId) {
                const created = await createContractGoogleEvent(token, calendarId, contract.id, eventBody);
                googleRes = created.res;
                if (created.id) {
                  await supabase.from('contracts').update({ google_event_id: created.id }).eq('id', contract.id);
                }
              }

              if (googleRes?.ok) totalSynced++;
            } catch (err) {
              console.error(`Cron: Failed to sync contract ${contract.id}:`, err);
            }
          }

          for (const visit of activeVisits) {
            try {
              const eventBody = buildVisitEventBody(visit);
              let googleEventId = visit.google_event_id;
              let googleRes: Response | null = null;
              let resBody: any = null;

              if (googleEventId) {
                googleRes = await fetch(
                  `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${googleEventId}`,
                  {
                    method: 'PUT',
                    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify(eventBody),
                  }
                );
                resBody = await parseResponseBody(googleRes);
                if (!googleRes.ok && (googleRes.status === 404 || googleRes.status === 410)) {
                  googleEventId = null;
                }
              }

              if (!googleEventId) {
                googleRes = await fetch(
                  `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
                  {
                    method: 'POST',
                    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify(eventBody),
                  }
                );
                resBody = await parseResponseBody(googleRes);
                if (googleRes.ok && resBody?.id) {
                  googleEventId = resBody.id;
                  await supabase.from('visits').update({ google_event_id: googleEventId }).eq('id', visit.id);
                }
              }

              // Só registra falhas. A reconciliação reenvia todas as visitas a
              // cada rodada; gravar cada sucesso gerava ~55 mil linhas por dia
              // e fez o banco passar do limite do plano (23/11/2026).
              if (!googleRes?.ok) {
                await supabase.from('google_sync_logs').insert({
                  user_id: settings.user_id,
                  action: 'cron-sync-visit',
                  status: 'error',
                  message: JSON.stringify(resBody),
                  google_event_id: googleEventId,
                });
              }

              if (googleRes?.ok) totalVisitsSynced++;
            } catch (err) {
              console.error(`Cron: Failed to sync visit ${visit.id}:`, err);
            }
          }
        } catch (userErr) {
          console.error(`Cron: Failed for user ${settings.user_id}:`, userErr);
        }
      }

      return new Response(JSON.stringify({
        success: true,
        synced: totalSynced,
        inactive_deleted: totalCancelledDeleted,
        orphan_deleted: totalOrphanDeleted,
        crm_deleted_from_google: totalDeletedFromCrm,
        visits_synced: totalVisitsSynced,
        visits_total: totalVisitsActive,
        visits_deleted: totalVisitsDeleted,
        visits_deleted_total: totalVisitsDeletedCandidates,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    } catch (err) {
      console.error('sync-all-contracts-cron error:', err);
      return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: corsHeaders });
    }
  }

  // Checagem de hora em hora (pg_cron): testa a conexão de verdade — renova o
  // token e faz uma leitura mínima na agenda. Se o Google recusar, a conexão é
  // marcada como caída e o gatilho do banco manda o push de alerta.
  if (action === 'check-connection-cron') {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const { data: allSettings } = await supabase
      .from('google_settings')
      .select('*')
      .eq('is_connected', true);

    const results: Record<string, unknown>[] = [];
    for (const settings of allSettings || []) {
      try {
        // token_expires_at nulo força a renovação — é ela que revela token revogado.
        const token = await getValidToken(supabase, settings.user_id, { ...settings, token_expires_at: null });
        const calendarId = settings.calendar_id || 'primary';
        const res = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?maxResults=1`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        if (res.status === 401) {
          await supabase.from('google_settings').update({
            is_connected: false,
            disconnect_reason: 'Google recusou o acesso à agenda (401)',
            access_token: null,
            refresh_token: null,
            token_expires_at: null,
          }).eq('user_id', settings.user_id);
          results.push({ user_id: settings.user_id, ok: false, status: 401 });
          continue;
        }
        await supabase.from('google_settings').update({ last_check_at: new Date().toISOString() }).eq('user_id', settings.user_id);
        results.push({ user_id: settings.user_id, ok: res.ok, status: res.status });
      } catch (err) {
        // invalid_grant já foi tratado dentro de getValidToken; outros erros
        // (rede, Google fora do ar) não derrubam a conexão.
        console.error(`check-connection-cron: user ${settings.user_id}:`, err);
        results.push({ user_id: settings.user_id, ok: false, error: String(err) });
      }
    }

    return new Response(JSON.stringify({ success: true, checked: results.length, results }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  if (action === 'cleanup-orphan-contract-events-cron') {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    try {
      const { data: allSettings } = await supabase
        .from('google_settings')
        .select('*')
        .eq('is_connected', true);

      if (!allSettings || allSettings.length === 0) {
        return new Response(JSON.stringify({ success: true, message: 'No connected users' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: allCrmContractsForCleanup } = await supabase
        .from('contracts')
        .select('id,status,google_event_id');
      const globalContractStatusById = new Map((allCrmContractsForCleanup || []).map((c: any) => [c.id, c.status]));
      const globalGoogleEventIdByContract = new Map((allCrmContractsForCleanup || []).map((c: any) => [c.id, c.google_event_id || null]));

      let totalOrphanDeleted = 0;
      let totalOrphanScanned = 0;
      let totalErrors = 0;

      for (const settings of allSettings) {
        try {
          const token = await getValidToken(supabase, settings.user_id, settings);
          const calendarId = settings.calendar_id || 'primary';
          const orphanCleanup = await cleanupOrphanContractEvents({
            supabase,
            userId: settings.user_id,
            token,
            calendarId,
            contractStatusById: globalContractStatusById,
            googleEventIdByContract: globalGoogleEventIdByContract,
          });
          totalOrphanDeleted += orphanCleanup.deleted;
          totalOrphanScanned += orphanCleanup.total;
          totalErrors += orphanCleanup.errors;
        } catch (userErr) {
          totalErrors++;
          console.error(`Cleanup cron: Failed for user ${settings.user_id}:`, userErr);
        }
      }

      return new Response(JSON.stringify({
        success: true,
        orphan_deleted: totalOrphanDeleted,
        orphan_total: totalOrphanScanned,
        errors: totalErrors,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    } catch (err) {
      console.error('cleanup-orphan-contract-events-cron error:', err);
      return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: corsHeaders });
    }
  }

  if (action === 'confirm-visit-public') {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    try {
      const { visit_id, confirmation_token } = body;
      if (!visit_id || !confirmation_token) {
        return new Response(JSON.stringify({ ok: false, error: 'ID da visita e token de confirmação são obrigatórios' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const { data: visit } = await supabase
        .from('visits')
        .select('*')
        .eq('id', visit_id)
        .eq('confirmation_token', confirmation_token)
        .single();

      if (!visit) {
        return new Response(JSON.stringify({ ok: false, error: 'Visit not found or invalid token' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      let confirmedVisit = visit;
      const alreadyConfirmed = visit.status === 'Confirmada' && Boolean(visit.confirmed_at);

      if (!alreadyConfirmed) {
        const { data: updatedVisit, error: updateError } = await supabase
          .from('visits')
          .update({
            status: 'Confirmada',
            confirmed_at: new Date().toISOString(),
          })
          .eq('id', visit_id)
          .eq('confirmation_token', confirmation_token)
          .select('*')
          .single();

        if (updateError || !updatedVisit) {
          return new Response(JSON.stringify({
            ok: false,
            error: 'Failed to confirm visit',
            diagnostics: { stage: 'update-visit', message: updateError?.message ?? null },
          }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

        confirmedVisit = updatedVisit;
      }

      const [googleSync, push] = await Promise.all([
        syncPublicVisitEvent(supabase, confirmedVisit),
        // 🔔 A notificação de visita confirmada é enviada pelo gatilho de banco
        // (tg_push_visit_confirmed) — fonte única, evita push duplicado.
        Promise.resolve({ ok: true, skipped: true, reason: 'handled_by_db_trigger' }),
      ]);

      return new Response(JSON.stringify({
        ok: true,
        confirmed_at: confirmedVisit.confirmed_at,
        google_sync: googleSync,
        push,
        google_event_id: googleSync.google_event_id ?? confirmedVisit.google_event_id ?? null,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    } catch (err) {
      console.error('confirm-visit-public error:', err);
      return new Response(JSON.stringify({ ok: false, error: String(err) }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  }

  // Public action: sync visit after client confirms (no user auth needed)
  if (action === 'public-sync-visit') {
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    try {
      const { visit_id, confirmation_token } = body;
      if (!visit_id || !confirmation_token) {
        return new Response(JSON.stringify({ error: 'ID da visita e token de confirmação são obrigatórios' }), { status: 400, headers: corsHeaders });
      }

      // Validate the token matches the visit (security check)
      const { data: visit } = await supabase.from('visits').select('*').eq('id', visit_id).eq('confirmation_token', confirmation_token).single();
      if (!visit) {
        return new Response(JSON.stringify({ error: 'Visit not found or invalid token' }), { status: 404, headers: corsHeaders });
      }

      const syncResult = await syncPublicVisitEvent(supabase, visit);

      return new Response(JSON.stringify({
        success: syncResult.ok || syncResult.skipped,
        google_event_id: syncResult.google_event_id ?? null,
        skipped: syncResult.skipped ?? false,
        reason: syncResult.reason ?? null,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    } catch (err) {
      console.error('public-sync-visit error:', err);
      return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: corsHeaders });
    }
  }

  // Regular user-authenticated actions
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ error: 'Não autorizado' }), { status: 401, headers: corsHeaders });
  }

  const supabaseUser = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user }, error: authError } = await supabaseUser.auth.getUser();
  if (authError || !user) {
    return new Response(JSON.stringify({ error: 'Não autorizado' }), { status: 401, headers: corsHeaders });
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  try {
    // Get user's google settings
    const { data: settings } = await supabase
      .from('google_settings')
      .select('*')
      .eq('user_id', user.id)
      .single();

    if (action === 'get-auth-url') {
      const redirectUri = `${SUPABASE_URL}/functions/v1/google-oauth-callback`;
      const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      authUrl.searchParams.set('client_id', GOOGLE_CLIENT_ID);
      authUrl.searchParams.set('redirect_uri', redirectUri);
      authUrl.searchParams.set('response_type', 'code');
      authUrl.searchParams.set('scope', 'https://www.googleapis.com/auth/calendar https://www.googleapis.com/auth/userinfo.email');
      authUrl.searchParams.set('access_type', 'offline');
      authUrl.searchParams.set('prompt', 'consent');
      authUrl.searchParams.set('state', user.id);
      return new Response(JSON.stringify({ url: authUrl.toString() }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'disconnect') {
      await supabase.from('google_settings').update({ is_connected: false, disconnect_reason: 'manual', access_token: null, refresh_token: null }).eq('user_id', user.id);
      return new Response(JSON.stringify({ success: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (action === 'get-settings') {
      return new Response(JSON.stringify({ settings }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (action === 'get-calendars') {
      if (!settings?.is_connected) {
        return new Response(JSON.stringify({ error: 'Not connected' }), { status: 400, headers: corsHeaders });
      }
      const token = await getValidToken(supabase, user.id, settings);
      const res = await fetch('https://www.googleapis.com/calendar/v3/users/me/calendarList', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      return new Response(JSON.stringify({ calendars: data.items || [] }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (action === 'set-calendar') {
      await supabase.from('google_settings')
        .update({ calendar_id: body.calendar_id, calendar_name: body.calendar_name })
        .eq('user_id', user.id);
      return new Response(JSON.stringify({ success: true }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (action === 'delete-event') {
      // Delete a Google Calendar event when a contract is cancelled
      const { contract_id } = body;
      if (!contract_id) {
        return new Response(JSON.stringify({ error: 'ID do contrato é obrigatório' }), { status: 400, headers: corsHeaders });
      }

      const { data: contract } = await supabase.from('contracts').select('google_event_id').eq('id', contract_id).single();
      const googleEventId = contract?.google_event_id;

      if (!googleEventId) {
        // No event linked — nothing to delete on Google
        return new Response(JSON.stringify({ success: true, message: 'No Google event linked' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (!settings?.is_connected) {
        // Not connected — just clear the google_event_id from the contract
        await supabase.from('contracts').update({ google_event_id: null }).eq('id', contract_id);
        return new Response(JSON.stringify({ success: true, message: 'Not connected, cleared event id' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const token = await getValidToken(supabase, user.id, settings);
      const calendarId = settings.calendar_id || 'primary';

      const deleteRes = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId as string)}/events/${googleEventId}`,
        { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }
      );

      // 204 = success, 404 = already gone — both are fine
      const isOk = deleteRes.status === 204 || deleteRes.status === 404 || deleteRes.status === 410;

      // Clear google_event_id from contract regardless
      await supabase.from('contracts').update({ google_event_id: null }).eq('id', contract_id);

      // Log
      await supabase.from('google_sync_logs').insert({
        user_id: user.id,
        contract_id,
        action: 'delete-event',
        status: isOk ? 'success' : 'error',
        message: isOk
          ? `Event ${googleEventId} deleted from Google Calendar`
          : `Failed to delete event ${googleEventId} (status ${deleteRes.status})`,
        google_event_id: googleEventId,
      });

      return new Response(JSON.stringify({ success: isOk, google_event_id: googleEventId }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'delete-contract-permanently') {
      const { contract_id } = body;
      if (!contract_id) {
        return new Response(JSON.stringify({ error: 'ID do contrato é obrigatório' }), { status: 400, headers: corsHeaders });
      }

      const { data: contract, error: contractError } = await supabase
        .from('contracts')
        .select('id, user_id, google_event_id')
        .eq('id', contract_id)
        .eq('user_id', user.id)
        .maybeSingle();

      if (contractError) {
        return new Response(JSON.stringify({ error: contractError.message }), { status: 500, headers: corsHeaders });
      }
      if (!contract) {
        return new Response(JSON.stringify({ error: 'Contrato não encontrado ou já excluído' }), { status: 404, headers: corsHeaders });
      }

      let googleDeleted = 0;
      let googleDeleteErrors = 0;
      const deletedEventIds: string[] = [];

      if (settings?.is_connected) {
        const token = await getValidToken(supabase, user.id, settings);
        const calendarId = settings.calendar_id || 'primary';
        const eventIds = new Set<string>();
        if (contract.google_event_id) eventIds.add(contract.google_event_id);

        try {
          const crmEvents = await listCrmContractEvents(token, calendarId);
          for (const event of crmEvents) {
            const eventContractId = extractContractIdFromGoogleEvent(event);
            if (eventContractId === contract_id && event.id) eventIds.add(event.id);
            if (eventContractId === contract_id && event.recurringEventId) eventIds.add(event.recurringEventId);
          }
        } catch (err) {
          console.error(`Failed to scan Google events before deleting contract ${contract_id}:`, err);
        }

        try {
          const queryEvents = await listGoogleEventsByQuery(token, calendarId, contract_id);
          for (const event of queryEvents) {
            const eventContractId = extractContractIdFromGoogleEvent(event);
            if (eventContractId === contract_id && event.id) eventIds.add(event.id);
            if (eventContractId === contract_id && event.recurringEventId) eventIds.add(event.recurringEventId);
          }
        } catch (err) {
          console.error(`Failed to query Google events before deleting contract ${contract_id}:`, err);
        }

        for (const eventId of eventIds) {
          try {
            const deleteRes = await cancelThenDeleteGoogleCalendarEvent(token, calendarId, eventId);
            const isOk = deleteRes.status === 204 || deleteRes.status === 404 || deleteRes.status === 410;
            if (isOk) {
              googleDeleted++;
              deletedEventIds.push(eventId);
            } else {
              googleDeleteErrors++;
            }
            await supabase.from('google_sync_logs').insert({
              user_id: user.id,
              contract_id,
              action: 'delete-contract-permanently',
              status: isOk ? 'success' : 'error',
              message: isOk
                ? `Contract event ${eventId} deleted before permanent contract deletion`
                : `Failed to delete contract event ${eventId} before permanent deletion (status ${deleteRes.status})`,
              google_event_id: eventId,
            });
          } catch (err) {
            googleDeleteErrors++;
            console.error(`Failed to delete Google event ${eventId} for contract ${contract_id}:`, err);
          }
        }
      } else if (contract.google_event_id) {
        return new Response(JSON.stringify({
          error: 'Google Agenda não está conectado. Reconecte antes de excluir este contrato, para remover o evento da agenda.',
        }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      const { error: deleteError } = await supabase
        .from('contracts')
        .delete()
        .eq('id', contract_id)
        .eq('user_id', user.id);

      if (deleteError) {
        return new Response(JSON.stringify({ error: deleteError.message }), { status: 500, headers: corsHeaders });
      }

      await supabase.from('google_sync_logs').insert({
        user_id: user.id,
        contract_id,
        action: 'delete-contract-permanently',
        status: 'success',
        message: `Contract permanently deleted from CRM. Google events removed: ${googleDeleted}. Google delete errors: ${googleDeleteErrors}`,
        google_event_id: deletedEventIds[0] ?? null,
      });

      return new Response(JSON.stringify({
        success: true,
        deleted: true,
        google_deleted: googleDeleted,
        google_delete_errors: googleDeleteErrors,
        google_event_ids: deletedEventIds,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'sync-all-contracts') {
      // Sync all active contracts and remove linked events from cancelled contracts.
      if (!settings?.is_connected) {
        return new Response(JSON.stringify({ error: 'Not connected to Google Calendar' }), { status: 400, headers: corsHeaders });
      }

      const token = await getValidToken(supabase, user.id, settings);
      const calendarId = settings.calendar_id || 'primary';
      const [{ data: allContracts }, { data: allVisits }] = await Promise.all([
        supabase.from('contracts').select('*').eq('user_id', user.id),
        supabase.from('visits').select('*').eq('user_id', user.id),
      ]);
      const contracts = allContracts || [];
      const visits = allVisits || [];
      const activeContracts = contracts.filter((c: any) => c.status !== 'cancelled' && c.status !== 'expired');
      const cancelledWithEvent = contracts.filter((c: any) => (c.status === 'cancelled' || c.status === 'expired') && c.google_event_id);
      const activeVisits = visits.filter((v: any) => v.status !== 'Cancelada');
      const cancelledVisitsWithEvent = visits.filter((v: any) => v.status === 'Cancelada' && v.google_event_id);
      const { data: allCrmContractsForCleanup } = await supabase
        .from('contracts')
        .select('id,status,google_event_id');
      const globalContractStatusById = new Map((allCrmContractsForCleanup || []).map((c: any) => [c.id, c.status]));
      const globalGoogleEventIdByContract = new Map((allCrmContractsForCleanup || []).map((c: any) => [c.id, c.google_event_id || null]));

      let deleted = 0;
      let crmDeletedFromGoogle = 0;
      for (const contract of cancelledWithEvent) {
        try {
          const deleteRes = await fetch(
            `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${contract.google_event_id}`,
            { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }
          );
          const isOk = deleteRes.status === 204 || deleteRes.status === 404;
          await supabase.from('contracts').update({ google_event_id: null }).eq('id', contract.id);
          if (isOk) deleted++;
          await supabase.from('google_sync_logs').insert({
            user_id: user.id,
            contract_id: contract.id,
            action: 'delete-event',
            status: isOk ? 'success' : 'error',
            message: isOk
              ? `Cancelled contract event ${contract.google_event_id} deleted`
              : `Failed to delete cancelled contract event ${contract.google_event_id} (status ${deleteRes.status})`,
            google_event_id: contract.google_event_id,
          });
        } catch (err) {
          console.error(`Failed to delete cancelled contract ${contract.id}:`, err);
        }
      }

      const orphanCleanup = await cleanupOrphanContractEvents({
        supabase,
        userId: user.id,
        token,
        calendarId,
        contractStatusById: globalContractStatusById,
        googleEventIdByContract: globalGoogleEventIdByContract,
      });
      const orphanDeletedIdSet = new Set(orphanCleanup.deleted_event_ids);
      for (const contract of activeContracts) {
        if (contract.google_event_id && orphanDeletedIdSet.has(contract.google_event_id)) {
          contract.google_event_id = null;
        }
      }

      let visitsDeleted = 0;
      for (const visit of cancelledVisitsWithEvent) {
        try {
          const deleteRes = await fetch(
            `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${visit.google_event_id}`,
            { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }
          );
          const isOk = deleteRes.status === 204 || deleteRes.status === 404;
          await supabase.from('visits').update({ google_event_id: null }).eq('id', visit.id);
          if (isOk) visitsDeleted++;
          await supabase.from('google_sync_logs').insert({
            user_id: user.id,
            action: 'delete-visit-event',
            status: isOk ? 'success' : 'error',
            message: isOk
              ? `Cancelled visit event ${visit.google_event_id} deleted`
              : `Failed to delete cancelled visit event ${visit.google_event_id} (status ${deleteRes.status})`,
            google_event_id: visit.google_event_id,
          });
        } catch (err) {
          console.error(`Failed to delete cancelled visit ${visit.id}:`, err);
        }
      }

      if (activeContracts.length === 0 && activeVisits.length === 0) {
        await supabase.from('google_sync_logs').insert({
          user_id: user.id,
          action: 'sync-all-contracts',
          status: 'success',
          message: `Bulk synced 0/0 contracts and 0/0 visits; deleted ${deleted}/${cancelledWithEvent.length} cancelled contract events, ${orphanCleanup.deleted}/${orphanCleanup.total} orphan contract events and ${visitsDeleted}/${cancelledVisitsWithEvent.length} visit events`,
        });
        return new Response(JSON.stringify({
          success: true,
          synced: 0,
          total: 0,
          deleted,
          deleted_total: cancelledWithEvent.length,
          orphan_deleted: orphanCleanup.deleted,
          orphan_total: orphanCleanup.total,
          crm_deleted_from_google: crmDeletedFromGoogle,
          visits_synced: 0,
          visits_total: 0,
          visits_deleted: visitsDeleted,
          visits_deleted_total: cancelledVisitsWithEvent.length,
        }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const clientIds = [...new Set(activeContracts.map((c: any) => c.client_id))];
      const { data: allClients } = await supabase.from('clients').select('*').in('id', clientIds);
      const clientMap: Record<string, any> = {};
      (allClients || []).forEach((c: any) => { clientMap[c.id] = c; });

      let synced = 0;

      for (const contract of activeContracts) {
        try {
          const client = clientMap[contract.client_id];
          if (!client) continue;

          const title = `Lamoniê — ${client.name} — ${contract.event_type}`;
          const description = buildDescription(contract, client);
          const colorId = PAYMENT_COLOR_IDS[contract.payment_status] || '5';

          const evt = contractEventTimes(contract);

          const eventBody = {
            summary: title, description,
            location: 'Espaço Lamoniê — Endereço do espaço',
            start: evt.start,
            end: evt.end,
            colorId,
            extendedProperties: { private: { contract_id: contract.id, crm: 'lamonie' } },
          };

          let googleEventId = contract.google_event_id;
          let googleRes;
          let resBody;

          if (googleEventId) {
            const existingGoogleEvent = await getGoogleCalendarEvent(token, calendarId, googleEventId);
            if (await shouldDeleteContractBecauseGoogleEventWasDeleted(existingGoogleEvent)) {
              await deleteContractBecauseGoogleEventWasDeleted({
                supabase,
                userId: user.id,
                contractId: contract.id,
                googleEventId,
                reason: `Google event was deleted/cancelled (status ${existingGoogleEvent.status})`,
              });
              crmDeletedFromGoogle++;
              continue;
            }

            googleRes = await fetch(
              `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${googleEventId}`,
              { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(eventBody) }
            );
            resBody = await googleRes.json();
            if (!googleRes.ok && (googleRes.status === 404 || googleRes.status === 410)) {
              await deleteContractBecauseGoogleEventWasDeleted({
                supabase,
                userId: user.id,
                contractId: contract.id,
                googleEventId,
                reason: `Google event disappeared during sync (status ${googleRes.status})`,
              });
              crmDeletedFromGoogle++;
              continue;
            }
          }

          if (!googleEventId) {
            const created = await createContractGoogleEvent(token, calendarId, contract.id, eventBody);
            googleRes = created.res;
            resBody = created.body;
            if (created.id) {
              googleEventId = created.id;
              await supabase.from('contracts').update({ google_event_id: googleEventId }).eq('id', contract.id);
            }
          }

          if (googleRes?.ok) synced++;
        } catch (err) {
          console.error(`Failed to sync contract ${contract.id}:`, err);
        }
      }

      let visitsSynced = 0;
      for (const visit of activeVisits) {
        try {
          const eventBody = buildVisitEventBody(visit);
          let googleEventId = visit.google_event_id;
          let googleRes: Response | null = null;
          let resBody: any = null;

          if (googleEventId) {
            googleRes = await fetch(
              `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${googleEventId}`,
              {
                method: 'PUT',
                headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify(eventBody),
              }
            );
            resBody = await parseResponseBody(googleRes);
            if (!googleRes.ok && googleRes.status === 404) googleEventId = null;
          }

          if (!googleEventId) {
            googleRes = await fetch(
              `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
              {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify(eventBody),
              }
            );
            resBody = await parseResponseBody(googleRes);
            if (googleRes.ok && resBody?.id) {
              googleEventId = resBody.id;
              await supabase.from('visits').update({ google_event_id: googleEventId }).eq('id', visit.id);
            }
          }

          await supabase.from('google_sync_logs').insert({
            user_id: user.id,
            action: 'sync-visit',
            status: googleRes?.ok ? 'success' : 'error',
            message: googleRes?.ok ? `Visit event synced: ${googleEventId}` : JSON.stringify(resBody),
            google_event_id: googleEventId,
          });

          if (googleRes?.ok) visitsSynced++;
        } catch (err) {
          console.error(`Failed to sync visit ${visit.id}:`, err);
        }
      }

      await supabase.from('google_sync_logs').insert({
        user_id: user.id,
        action: 'sync-all-contracts',
        status: 'success',
        message: `Bulk synced ${synced}/${activeContracts.length} contracts and ${visitsSynced}/${activeVisits.length} visits; deleted ${deleted}/${cancelledWithEvent.length} cancelled contract events, ${orphanCleanup.deleted}/${orphanCleanup.total} orphan contract events and ${visitsDeleted}/${cancelledVisitsWithEvent.length} visit events`,
      });

      return new Response(JSON.stringify({
        success: true,
        synced,
        total: activeContracts.length,
        deleted,
        deleted_total: cancelledWithEvent.length,
        orphan_deleted: orphanCleanup.deleted,
        orphan_total: orphanCleanup.total,
        crm_deleted_from_google: crmDeletedFromGoogle,
        visits_synced: visitsSynced,
        visits_total: activeVisits.length,
        visits_deleted: visitsDeleted,
        visits_deleted_total: cancelledVisitsWithEvent.length,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'sync-contract') {
      // Create or update a Google Calendar event for a contract
      // Never sync cancelled contracts
      const { contract_id: syncContractId } = body;
      if (syncContractId) {
        const { data: checkContract } = await supabase.from('contracts').select('status').eq('id', syncContractId).single();
        if (checkContract?.status === 'cancelled' || checkContract?.status === 'expired') {
          return new Response(JSON.stringify({ skipped: true, reason: 'Contract is inactive' }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
      }

      if (!settings?.is_connected) {
        return new Response(JSON.stringify({ error: 'Not connected to Google Calendar' }), { status: 400, headers: corsHeaders });
      }

      const { contract_id } = body;
      if (!contract_id) {
        return new Response(JSON.stringify({ error: 'ID do contrato é obrigatório' }), { status: 400, headers: corsHeaders });
      }

      const { data: contract } = await supabase.from('contracts').select('*').eq('id', contract_id).single();
      const { data: client } = await supabase.from('clients').select('*').eq('id', contract.client_id).single();

      const token = await getValidToken(supabase, user.id, settings);
      const calendarId = settings.calendar_id || 'primary';

      const isCancelled = contract.status === 'cancelled';
      const title = isCancelled
        ? `[CANCELADO] Lamoniê — ${client.name} — ${contract.event_type}`
        : `Lamoniê — ${client.name} — ${contract.event_type}`;

      const description = buildDescription(contract, client);
      const colorId = isCancelled ? PAYMENT_COLOR_IDS.cancelled : (PAYMENT_COLOR_IDS[contract.payment_status] || '5');

      const evt = contractEventTimes(contract);

      const eventBody = {
        summary: title,
        description,
        location: 'Espaço Lamoniê — Endereço do espaço',
        start: evt.start,
        end: evt.end,
        colorId,
        extendedProperties: {
          private: {
            contract_id: contract.id,
            crm: 'lamonie',
          },
        },
      };

      let googleEventId = contract.google_event_id;
      let googleRes;
      let resBody;

      if (googleEventId) {
        const existingGoogleEvent = await getGoogleCalendarEvent(token, calendarId, googleEventId);
        if (await shouldDeleteContractBecauseGoogleEventWasDeleted(existingGoogleEvent)) {
          await deleteContractBecauseGoogleEventWasDeleted({
            supabase,
            userId: user.id,
            contractId: contract.id,
            googleEventId,
            reason: `Google event was deleted/cancelled (status ${existingGoogleEvent.status})`,
          });
          return new Response(JSON.stringify({
            success: true,
            deleted_from_crm: true,
            reason: 'Google event was deleted/cancelled',
          }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

        // Update existing event
        googleRes = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${googleEventId}`,
          { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(eventBody) }
        );
        resBody = await googleRes.json();
        if (!googleRes.ok) {
          if (googleRes.status === 404 || googleRes.status === 410) {
            await deleteContractBecauseGoogleEventWasDeleted({
              supabase,
              userId: user.id,
              contractId: contract.id,
              googleEventId,
              reason: `Google event disappeared during sync (status ${googleRes.status})`,
            });
            return new Response(JSON.stringify({
              success: true,
              deleted_from_crm: true,
              reason: 'Google event disappeared during sync',
            }), {
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
          }
        }
      }

      if (!googleEventId) {
        // Create new event
        const created = await createContractGoogleEvent(token, calendarId, contract.id, eventBody);
        googleRes = created.res;
        resBody = created.body;
        if (created.id) {
          googleEventId = created.id;
          // Save google_event_id to contract
          await supabase.from('contracts').update({ google_event_id: googleEventId }).eq('id', contract_id);
        }
      }

      // Log
      await supabase.from('google_sync_logs').insert({
        user_id: user.id,
        contract_id,
        action: 'sync-contract',
        status: googleRes?.ok ? 'success' : 'error',
        message: googleRes?.ok ? `Event synced: ${googleEventId}` : JSON.stringify(resBody),
        google_event_id: googleEventId,
      });

      return new Response(JSON.stringify({ success: googleRes?.ok, google_event_id: googleEventId }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'sync-visit') {
      // Create or update a Google Calendar event for a visit
      const { visit_id } = body;
      if (!visit_id) {
        return new Response(JSON.stringify({ error: 'ID da visita é obrigatório' }), { status: 400, headers: corsHeaders });
      }

      const { data: visit } = await supabase.from('visits').select('*').eq('id', visit_id).single();
      if (!visit) {
        return new Response(JSON.stringify({ error: 'Visit not found' }), { status: 404, headers: corsHeaders });
      }
      if (visit.status === 'Cancelada') {
        return new Response(JSON.stringify({ skipped: true, reason: 'Visit is cancelled' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (!settings?.is_connected) {
        return new Response(JSON.stringify({ error: 'Not connected to Google Calendar' }), { status: 400, headers: corsHeaders });
      }

      const token = await getValidToken(supabase, user.id, settings);
      const calendarId = settings.calendar_id || 'primary';

      const visitStatusLabels: Record<string, string> = {
        Agendada: 'Agendada', Confirmada: 'Confirmada', Remarcada: 'Remarcada', Cancelada: 'Cancelada',
      };

      const visitTitle = tituloVisita(visit);
      const formatDateBR = (d: string) => { const [y, m, day] = d.split('-'); return `${day}/${m}/${y}`; };
      const formatCurrency = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
      const createdAt = new Date(visit.created_at);
      const createdAtStr = `${createdAt.toLocaleDateString('pt-BR')} às ${createdAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;

      const visitDesc = [
        ehVisitaTecnica(visit) ? '🔧 VISITA TÉCNICA — cliente com contrato fechado' : '',
        `👤 Cliente: ${visit.client_name} | ${visit.client_phone}`,
        ehVisitaTecnica(visit)
          ? `🎪 Data do evento contratado: ${visit.interest_event_date ? formatDateBR(visit.interest_event_date) : '—'}`
          : `📅 Data de interesse do evento: ${visit.interest_event_date ? formatDateBR(visit.interest_event_date) : '—'}`,
        `🎉 Evento desejado: ${visit.event_type_desired || '—'}`,
        `💰 Valor do evento: ${visit.event_value ? formatCurrency(Number(visit.event_value)) : '—'}`,
        `👥 Qtd. de pessoas: ${visit.guest_count || '—'}`,
        `📆 Data da visita: ${formatDateBR(visit.visit_date)}`,
        `🕐 Horário: ${visit.visit_time?.slice(0, 5) || '—'}`,
        `📊 Status: ${visitStatusLabels[visit.status] || visit.status}`,
        `📣 Fonte do Lead: ${visit.lead_source || '—'}`,
        `🗓️ Data de cadastro: ${createdAtStr}`,
        visit.notes ? `📝 Observações: ${visit.notes}` : '',
        '', '— Criado automaticamente pelo CRM Lamoniê',
      ].filter(Boolean).join('\n');

      const visitColorId = corVisita(visit);

      // Build start/end with dateTime (not all-day)
      const startDateTime = `${visit.visit_date}T${visit.visit_time}`;
      const endDate = new Date(`${visit.visit_date}T${visit.visit_time}`);
      endDate.setHours(endDate.getHours() + 1);
      const endDateTime = endDate.toISOString().replace('Z', '');

      const eventBody = {
        summary: visitTitle,
        description: visitDesc,
        location: 'Espaço Lamoniê',
        start: { dateTime: startDateTime, timeZone: 'America/Sao_Paulo' },
        end: { dateTime: endDateTime.slice(0, 19), timeZone: 'America/Sao_Paulo' },
        colorId: visitColorId,
        extendedProperties: { private: { visit_id: visit.id, crm: 'lamonie' } },
      };

      let googleEventId = visit.google_event_id;
      let googleRes;
      let resBody;

      if (googleEventId) {
        googleRes = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${googleEventId}`,
          { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(eventBody) }
        );
        resBody = await googleRes.json();
        if (!googleRes.ok && googleRes.status === 404) googleEventId = null;
      }

      if (!googleEventId) {
        googleRes = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
          { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(eventBody) }
        );
        resBody = await googleRes.json();
        if (googleRes.ok && resBody.id) {
          googleEventId = resBody.id;
          await supabase.from('visits').update({ google_event_id: googleEventId }).eq('id', visit_id);
        }
      }

      await supabase.from('google_sync_logs').insert({
        user_id: user.id,
        action: 'sync-visit',
        status: googleRes?.ok ? 'success' : 'error',
        message: googleRes?.ok ? `Visit event synced: ${googleEventId}` : JSON.stringify(resBody),
        google_event_id: googleEventId,
      });

      return new Response(JSON.stringify({ success: googleRes?.ok, google_event_id: googleEventId }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'delete-visit-event') {
      const { visit_id } = body;
      if (!visit_id) {
        return new Response(JSON.stringify({ error: 'ID da visita é obrigatório' }), { status: 400, headers: corsHeaders });
      }

      const { data: visit } = await supabase.from('visits').select('google_event_id').eq('id', visit_id).maybeSingle();
      const eventIds = new Set<string>();
      if (visit?.google_event_id) eventIds.add(visit.google_event_id);

      if (!settings?.is_connected) {
        await supabase.from('visits').update({ google_event_id: null }).eq('id', visit_id);
        return new Response(JSON.stringify({ success: true, message: 'Not connected, cleared event id' }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const token = await getValidToken(supabase, user.id, settings);
      const calendarId = settings.calendar_id || 'primary';

      try {
        const visitEvents = await listCrmVisitEvents(token, calendarId);
        for (const event of visitEvents) {
          const eventVisitId = extractVisitIdFromGoogleEvent(event);
          if (eventVisitId === visit_id && event.id) eventIds.add(event.id);
          if (eventVisitId === visit_id && event.recurringEventId) eventIds.add(event.recurringEventId);
        }
      } catch (err) {
        console.error(`Failed to scan Google visit events before deleting visit ${visit_id}:`, err);
      }

      try {
        const queryEvents = await listGoogleEventsByQuery(token, calendarId, visit_id);
        for (const event of queryEvents) {
          const eventVisitId = extractVisitIdFromGoogleEvent(event);
          if (eventVisitId === visit_id && event.id) eventIds.add(event.id);
          if (eventVisitId === visit_id && event.recurringEventId) eventIds.add(event.recurringEventId);
        }
      } catch (err) {
        console.error(`Failed to query Google visit events before deleting visit ${visit_id}:`, err);
      }

      let deleted = 0;
      let errors = 0;
      const deletedEventIds: string[] = [];
      for (const eventId of eventIds) {
        const deleteRes = await deleteGoogleCalendarEvent(token, calendarId, eventId);
        const isOk = deleteRes.status === 204 || deleteRes.status === 404 || deleteRes.status === 410;
        if (isOk) {
          deleted++;
          deletedEventIds.push(eventId);
        } else {
          errors++;
        }

        await supabase.from('google_sync_logs').insert({
          user_id: user.id,
          action: 'delete-visit-event',
          status: isOk ? 'success' : 'error',
          message: isOk ? `Visit event ${eventId} deleted` : `Failed (status ${deleteRes.status})`,
          google_event_id: eventId,
        });
      }
      await supabase.from('visits').update({ google_event_id: null }).eq('id', visit_id);

      return new Response(JSON.stringify({
        success: errors === 0,
        google_deleted: deleted,
        google_delete_errors: errors,
        google_event_ids: deletedEventIds,
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'fetch-google-events') {
      if (!settings?.is_connected) {
        return new Response(JSON.stringify({ events: [] }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      const token = await getValidToken(supabase, user.id, settings);
      const calendarId = settings.calendar_id || 'primary';
      const timeMin = body.time_min || new Date(new Date().getFullYear(), 0, 1).toISOString();
      const timeMax = body.time_max || new Date(new Date().getFullYear() + 1, 11, 31).toISOString();

      const eventsRes = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?timeMin=${timeMin}&timeMax=${timeMax}&singleEvents=true&orderBy=startTime&maxResults=250`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const eventsData = await eventsRes.json();
      return new Response(JSON.stringify({ events: eventsData.items || [] }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'get-sync-logs') {
      const { data: logs } = await supabase
        .from('google_sync_logs')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(50);
      return new Response(JSON.stringify({ logs }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    return new Response(JSON.stringify({ error: 'Ação desconhecida' }), { status: 400, headers: corsHeaders });

  } catch (err) {
    console.error('google-calendar-sync error:', err);
    return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: corsHeaders });
  }
});

async function getValidToken(supabase: ReturnType<typeof createClient>, userId: string, settings: Record<string, unknown>): Promise<string> {
  const expiresAt = settings.token_expires_at ? new Date(settings.token_expires_at as string) : null;
  const now = new Date();
  // Refresh if expired or expiring in next 5 minutes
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
    if (!tokenRes.ok || !tokens.access_token) {
      const detail = tokens.error_description || tokens.error || JSON.stringify(tokens);
      if (tokens.error === 'invalid_grant' || String(detail).toLowerCase().includes('expired or revoked')) {
        // O gatilho google_connection_change avisa por push (ver migração
        // 20261103130000_google_disconnect_alert.sql).
        await supabase.from('google_settings').update({
          is_connected: false,
          disconnect_reason: `Google recusou o acesso (${String(detail).slice(0, 160)})`,
          access_token: null,
          refresh_token: null,
          token_expires_at: null,
          updated_at: new Date().toISOString(),
        }).eq('user_id', userId);
        throw new Error('Conexão com Google Agenda expirada ou revogada. Desconecte e conecte novamente.');
      }
      throw new Error(`Falha ao atualizar o token: ${detail}`);
    }
    const newExpiry = new Date(Date.now() + (tokens.expires_in || 3600) * 1000).toISOString();
    await supabase.from('google_settings').update({
      access_token: tokens.access_token,
      token_expires_at: newExpiry,
    }).eq('user_id', userId);
    return tokens.access_token;
  }
  return settings.access_token as string;
}

// Monta o horário do evento na agenda a partir de contract.event_time.
// Aceita "HH:MM" (fim = início + 12h, o uso do espaço) ou "HH:MM às HH:MM" (usa o fim informado).
// Sem horário, mantém como evento de dia inteiro.
function contractEventTimes(contract: Record<string, any>): { start: any; end: any } {
  const raw = String(contract.event_time || '').trim();
  const toks = raw.match(/(\d{1,2}):(\d{2})/g) || [];
  const startDate: string = contract.event_date;
  const endBase: string = contract.event_date_end || contract.event_date;
  const addDays = (d: string, n: number) => {
    const [y, mo, da] = d.split('-').map(Number);
    const dt = new Date(Date.UTC(y, mo - 1, da));
    dt.setUTCDate(dt.getUTCDate() + n);
    return dt.toISOString().split('T')[0];
  };
  if (toks.length === 0) {
    return { start: { date: startDate }, end: { date: addDays(endBase, 1) } };
  }
  const pad = (t: string) => { const [h, m] = t.split(':'); return `${String(Number(h)).padStart(2, '0')}:${m}`; };
  const shiftDateTime = (date: string, hm: string, deltaHours: number) => {
    const [y, mo, da] = date.split('-').map(Number);
    const [h, mi] = hm.split(':').map(Number);
    const dt = new Date(Date.UTC(y, mo - 1, da, h + deltaHours, mi, 0));
    const outDate = dt.toISOString().slice(0, 10);
    const outHM = dt.toISOString().slice(11, 16);
    return { date: outDate, hm: outHM };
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
    start: { dateTime: `${finalStartDate}T${finalStartHM}:00`, timeZone: 'America/Sao_Paulo' },
    end: { dateTime: `${finalEndDate}T${finalEndHM}:00`, timeZone: 'America/Sao_Paulo' },
  };
}

function buildDescription(contract: Record<string, unknown>, client: Record<string, unknown>): string {
  const fmtCurrency = (v: number) => `R$ ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;
  const contractStatusLabels: Record<string, string> = {
    awaiting_documents: 'Aguardando Documentos',
    awaiting_signature: 'Aguardando Assinatura',
    signed: 'Assinado',
    confirmed: 'Confirmado',
    cancelled: 'Cancelado',
  };
  const paymentStatusLabels: Record<string, string> = {
    pending: 'Pendente',
    deposit_paid: 'Sinal Pago',
    paid_full: 'Pago Total',
  };

  const rentalType = (contract.rental_type as string) || 'Locação (1 dia)';
  const dateInfo = contract.event_date_end
    ? `📅 Datas: ${contract.event_date} a ${contract.event_date_end}`
    : `📅 Data: ${contract.event_date}`;
  const extraHours = Number(contract.extra_hours || 0);
  const extraInfo = extraHours > 0
    ? `⏱️ Hora extra: ${extraHours}h no ${contract.extra_hours_position === 'before' ? 'início' : 'final'} do evento`
    : '';

  return [
    `🎉 ${contract.event_type}`,
    ``,
    `👤 Cliente: ${client.name}`,
    `📄 CPF: ${client.cpf || '—'}`,
    `📞 Telefone: ${client.phone || '—'}`,
    ``,
    `🏠 Modalidade: ${rentalType}`,
    dateInfo,
    contract.event_time ? `🕒 Horário: ${contract.event_time}` : '',
    extraInfo,
    ``,
    `💰 Valor Total: ${fmtCurrency(Number(contract.total_value))}`,
    `💵 Sinal (${contract.deposit_percent}%): ${fmtCurrency(Number(contract.deposit_value))}`,
    `📋 Restante: ${fmtCurrency(Number(contract.remaining_value))}`,
    ``,
    `📊 Status Contrato: ${contractStatusLabels[contract.status as string] || contract.status}`,
    `💳 Status Pagamento: ${paymentStatusLabels[contract.payment_status as string] || contract.payment_status}`,
    ``,
    `🆔 ID Contrato: ${contract.id}`,
    ``,
    `— Criado automaticamente pelo CRM Lamoniê`,
  ].join('\n');
}

function formatDateBR(dateValue: string): string {
  const [year, month, day] = dateValue.split('-');
  return `${day}/${month}/${year}`;
}

function formatCurrencyBR(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

async function getGoogleCalendarEvent(token: string, calendarId: string, eventId: string): Promise<{ status: number; body: any }> {
  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${eventId}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  return { status: response.status, body: await parseResponseBody(response) };
}

async function shouldDeleteContractBecauseGoogleEventWasDeleted(eventResult: { status: number; body: any }): Promise<boolean> {
  if (eventResult.status === 404 || eventResult.status === 410) return true;
  if (eventResult.status === 200 && eventResult.body?.status === 'cancelled') return true;
  return false;
}

async function deleteContractBecauseGoogleEventWasDeleted({
  supabase,
  userId,
  contractId,
  googleEventId,
  reason,
}: {
  supabase: ReturnType<typeof createClient>;
  userId: string;
  contractId: string;
  googleEventId: string;
  reason: string;
}) {
  const { error } = await supabase
    .from('contracts')
    .delete()
    .eq('id', contractId)
    .eq('user_id', userId);

  await supabase.from('google_sync_logs').insert({
    user_id: userId,
    contract_id: contractId,
    action: 'delete-contract-from-google-delete',
    status: error ? 'error' : 'success',
    message: error
      ? `Failed to delete CRM contract after Google event deletion: ${error.message}`
      : `CRM contract deleted because linked Google event was removed. ${reason}`,
    google_event_id: googleEventId,
  });

  if (error) throw error;
}

async function deleteGoogleCalendarEvent(token: string, calendarId: string, eventId: string): Promise<Response> {
  return fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${eventId}`,
    { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }
  );
}

async function cancelThenDeleteGoogleCalendarEvent(token: string, calendarId: string, eventId: string): Promise<Response> {
  await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${eventId}`,
    {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        summary: '[EXCLUIDO DO CRM] Evento removido',
        description: 'Evento arquivado automaticamente porque o contrato foi excluido do CRM.',
        start: { date: '2000-01-01' },
        end: { date: '2000-01-02' },
        extendedProperties: { private: { crm: 'lamonie_deleted', archived_by: 'crm_cleanup' } },
        status: 'confirmed',
      }),
    }
  ).catch(() => null);
  return deleteGoogleCalendarEvent(token, calendarId, eventId);
}

function getGoogleCleanupWindow(): { timeMin: string; timeMax: string } {
  const now = new Date();
  const min = new Date(now);
  min.setFullYear(min.getFullYear() - 1);
  min.setMonth(0, 1);
  min.setHours(0, 0, 0, 0);

  const max = new Date(now);
  max.setFullYear(max.getFullYear() + 3);
  max.setMonth(11, 31);
  max.setHours(23, 59, 59, 999);

  return { timeMin: min.toISOString(), timeMax: max.toISOString() };
}

async function listCrmContractEvents(token: string, calendarId: string): Promise<any[]> {
  const { timeMin, timeMax } = getGoogleCleanupWindow();
  const events: any[] = [];
  let pageToken = '';

  do {
    const url = new URL(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`);
    url.searchParams.set('privateExtendedProperty', 'crm=lamonie');
    url.searchParams.set('singleEvents', 'true');
    url.searchParams.set('showDeleted', 'false');
    url.searchParams.set('maxResults', '2500');
    url.searchParams.set('timeMin', timeMin);
    url.searchParams.set('timeMax', timeMax);
    if (pageToken) url.searchParams.set('pageToken', pageToken);

    const res = await fetch(url.toString(), { headers: { Authorization: `Bearer ${token}` } });
    const body = await parseResponseBody(res);
    if (!res.ok) {
      throw new Error(`Failed to list CRM Google events: ${res.status} ${JSON.stringify(body)}`);
    }

    for (const event of body?.items || []) {
      if (event.status === 'cancelled') continue;
      if (extractContractIdFromGoogleEvent(event)) events.push(event);
    }
    pageToken = body?.nextPageToken || '';
  } while (pageToken);

  return events;
}

async function listCrmVisitEvents(token: string, calendarId: string): Promise<any[]> {
  const { timeMin, timeMax } = getGoogleCleanupWindow();
  const events: any[] = [];
  let pageToken = '';

  do {
    const url = new URL(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`);
    url.searchParams.set('privateExtendedProperty', 'crm=lamonie');
    url.searchParams.set('singleEvents', 'true');
    url.searchParams.set('showDeleted', 'false');
    url.searchParams.set('maxResults', '2500');
    url.searchParams.set('timeMin', timeMin);
    url.searchParams.set('timeMax', timeMax);
    if (pageToken) url.searchParams.set('pageToken', pageToken);

    const res = await fetch(url.toString(), { headers: { Authorization: `Bearer ${token}` } });
    const body = await parseResponseBody(res);
    if (!res.ok) {
      throw new Error(`Failed to list CRM visit Google events: ${res.status} ${JSON.stringify(body)}`);
    }

    for (const event of body?.items || []) {
      if (event.status === 'cancelled') continue;
      if (extractVisitIdFromGoogleEvent(event)) events.push(event);
    }
    pageToken = body?.nextPageToken || '';
  } while (pageToken);

  return events;
}

async function listGoogleEventsByQuery(token: string, calendarId: string, query: string): Promise<any[]> {
  const { timeMin, timeMax } = getGoogleCleanupWindow();
  const events: any[] = [];
  let pageToken = '';

  do {
    const url = new URL(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`);
    url.searchParams.set('q', query);
    url.searchParams.set('singleEvents', 'true');
    url.searchParams.set('showDeleted', 'false');
    url.searchParams.set('maxResults', '2500');
    url.searchParams.set('timeMin', timeMin);
    url.searchParams.set('timeMax', timeMax);
    if (pageToken) url.searchParams.set('pageToken', pageToken);

    const res = await fetch(url.toString(), { headers: { Authorization: `Bearer ${token}` } });
    const body = await parseResponseBody(res);
    if (!res.ok) {
      throw new Error(`Failed to query Google events: ${res.status} ${JSON.stringify(body)}`);
    }

    for (const event of body?.items || []) {
      if (event.status !== 'cancelled') events.push(event);
    }
    pageToken = body?.nextPageToken || '';
  } while (pageToken);

  return events;
}

/**
 * ID fixo do evento do contrato no Google Agenda ("lamoniec" + uuid sem traços).
 *
 * Com ID fixo, duas sincronizações simultâneas do mesmo contrato não criam
 * dois eventos: a segunda recebe 409 do Google e passa a atualizar o evento
 * que já existe. Era a causa dos agendamentos duplicados.
 */
function contractGoogleEventId(contractId: string): string {
  return `lamoniec${String(contractId).replace(/-/g, '').toLowerCase()}`;
}

async function createContractGoogleEvent(
  token: string,
  calendarId: string,
  contractId: string,
  eventBody: Record<string, unknown>,
): Promise<{ res: Response; body: any; id: string | null }> {
  const fixedId = contractGoogleEventId(contractId);
  const base = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`;
  const res = await fetch(base, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...eventBody, id: fixedId }),
  });
  const body = await res.json().catch(() => ({}));
  if (res.ok && body?.id) return { res, body, id: body.id };
  if (res.status === 409) {
    // Já existe (outra chamada criou segundos antes): atualiza o mesmo evento.
    const upd = await fetch(`${base}/${fixedId}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...eventBody, status: 'confirmed' }),
    });
    const updBody = await upd.json().catch(() => ({}));
    return { res: upd, body: updBody, id: upd.ok ? fixedId : null };
  }
  return { res, body, id: null };
}

function extractContractIdFromGoogleEvent(event: any): string | null {
  const privateProps = event?.extendedProperties?.private || {};
  if (privateProps.contract_id) return String(privateProps.contract_id);

  const description = String(event?.description || '');
  const match = description.match(/ID Contrato:\s*([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  return match?.[1] || null;
}

function extractVisitIdFromGoogleEvent(event: any): string | null {
  const privateProps = event?.extendedProperties?.private || {};
  if (privateProps.visit_id) return String(privateProps.visit_id);

  const description = String(event?.description || '');
  const match = description.match(/ID Visita:\s*([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i)
    || description.match(/visit_id["':\s]+([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  return match?.[1] || null;
}

async function cleanupOrphanContractEvents({
  supabase,
  userId,
  token,
  calendarId,
  contractStatusById,
  googleEventIdByContract,
}: {
  supabase: ReturnType<typeof createClient>;
  userId: string;
  token: string;
  calendarId: string;
  contractStatusById: Map<string, string>;
  /** google_event_id salvo em cada contrato — usado para achar eventos duplicados. */
  googleEventIdByContract?: Map<string, string | null>;
}): Promise<{ deleted: number; total: number; errors: number; deleted_event_ids: string[] }> {
  let deleted = 0;
  let errors = 0;
  const deletedEventIds: string[] = [];
  const events = await listCrmContractEvents(token, calendarId);
  // Só consideramos duplicado quando o evento oficial do contrato está mesmo
  // na agenda — nunca apagar o único evento que sobrou.
  const listedIds = new Set<string>();
  for (const e of events) { if (e?.id) listedIds.add(e.id); if (e?.recurringEventId) listedIds.add(e.recurringEventId); }
  const orphanEvents = events.filter((event) => {
    const contractId = extractContractIdFromGoogleEvent(event);
    if (!contractId) return false;
    const status = contractStatusById.get(contractId);
    if (!status || status === 'cancelled' || status === 'expired') return true;
    // Duplicado: contrato ativo que já tem um evento oficial salvo, e este
    // evento não é ele. Acontecia quando duas sincronizações criavam o evento
    // ao mesmo tempo (ex.: assinatura do contrato + reconciliação do cron).
    const official = googleEventIdByContract?.get(contractId);
    if (official && listedIds.has(official) && event.id !== official && (event.recurringEventId || event.id) !== official) return true;
    return false;
  });

  for (const event of orphanEvents) {
    const contractId = extractContractIdFromGoogleEvent(event);
    const deleteTargetId = event.recurringEventId || event.id;
    try {
      const deleteRes = await cancelThenDeleteGoogleCalendarEvent(token, calendarId, deleteTargetId);
      const isOk = deleteRes.status === 204 || deleteRes.status === 404;
      if (isOk) {
        deleted++;
        deletedEventIds.push(event.id);
        if (deleteTargetId !== event.id) deletedEventIds.push(deleteTargetId);
        await supabase
          .from('contracts')
          .update({ google_event_id: null })
          .eq('user_id', userId)
          .eq('google_event_id', event.id);
        if (deleteTargetId !== event.id) {
          await supabase
            .from('contracts')
            .update({ google_event_id: null })
            .eq('user_id', userId)
            .eq('google_event_id', deleteTargetId);
        }
      } else {
        errors++;
      }

      await supabase.from('google_sync_logs').insert({
        user_id: userId,
        contract_id: contractId,
        action: 'delete-orphan-contract-event',
        status: isOk ? 'success' : 'error',
        message: isOk
          ? `Orphan/cancelled/duplicate contract event ${deleteTargetId} deleted from Google Calendar`
          : `Failed to delete orphan/cancelled contract event ${deleteTargetId} (status ${deleteRes.status})`,
        google_event_id: deleteTargetId,
      });
    } catch (err) {
      errors++;
      console.error(`Failed to delete orphan contract event ${deleteTargetId}:`, err);
    }
  }

  return { deleted, total: orphanEvents.length, errors, deleted_event_ids: deletedEventIds };
}

function buildVisitEventBody(visit: Record<string, any>) {
  const visitStatusLabels: Record<string, string> = {
    Agendada: 'Agendada',
    Confirmada: 'Confirmada',
    Remarcada: 'Remarcada',
    Cancelada: 'Cancelada',
  };

  const createdAt = new Date(visit.created_at);
  const createdAtStr = `${createdAt.toLocaleDateString('pt-BR')} às ${createdAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
  const endDate = new Date(`${visit.visit_date}T${visit.visit_time}`);
  endDate.setHours(endDate.getHours() + 1);

  return {
    summary: tituloVisita(visit),
    description: [
      ehVisitaTecnica(visit) ? '🔧 VISITA TÉCNICA — cliente com contrato fechado' : '',
      `👤 Cliente: ${visit.client_name} | ${visit.client_phone}`,
      ehVisitaTecnica(visit)
        ? `🎪 Data do evento contratado: ${visit.interest_event_date ? formatDateBR(visit.interest_event_date) : '—'}`
        : `📅 Data de interesse do evento: ${visit.interest_event_date ? formatDateBR(visit.interest_event_date) : '—'}`,
      `🎉 Evento desejado: ${visit.event_type_desired || '—'}`,
      `💰 Valor do evento: ${visit.event_value ? formatCurrencyBR(Number(visit.event_value)) : '—'}`,
      `👥 Qtd. de pessoas: ${visit.guest_count || '—'}`,
      `📆 Data da visita: ${formatDateBR(visit.visit_date)}`,
      `🕐 Horário: ${String(visit.visit_time || '').slice(0, 5) || '—'}`,
      `📊 Status: ${visitStatusLabels[visit.status] || visit.status}`,
      `📣 Fonte do Lead: ${visit.lead_source || '—'}`,
      `🆔 ID Visita: ${visit.id}`,
      `🗓️ Data de cadastro: ${createdAtStr}`,
      visit.notes ? `📝 Observações: ${visit.notes}` : '',
      '',
      '— Criado automaticamente pelo CRM Lamoniê',
    ].filter(Boolean).join('\n'),
    location: 'Espaço Lamoniê',
    start: { dateTime: `${visit.visit_date}T${visit.visit_time}`, timeZone: 'America/Sao_Paulo' },
    end: { dateTime: endDate.toISOString().replace('Z', '').slice(0, 19), timeZone: 'America/Sao_Paulo' },
    colorId: corVisita(visit),
    extendedProperties: { private: { visit_id: visit.id, crm: 'lamonie' } },
  };
}

async function parseResponseBody(response: Response): Promise<any> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function syncPublicVisitEvent(supabase: ReturnType<typeof createClient>, visit: Record<string, any>) {
  const { data: settings } = await supabase
    .from('google_settings')
    .select('*')
    .eq('user_id', visit.user_id)
    .single();

  if (!settings?.is_connected) {
    return {
      ok: true,
      skipped: true,
      reason: 'Google Calendar not connected',
      google_event_id: visit.google_event_id ?? null,
    };
  }

  const token = await getValidToken(supabase, visit.user_id, settings as Record<string, unknown>);
  const calendarId = settings.calendar_id || 'primary';
  const eventBody = buildVisitEventBody(visit);

  let googleEventId = visit.google_event_id;
  let googleRes: Response | null = null;
  let resBody: any = null;

  if (googleEventId) {
    googleRes = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${googleEventId}`,
      {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(eventBody),
      }
    );
    resBody = await parseResponseBody(googleRes);
    if (!googleRes.ok && googleRes.status === 404) {
      googleEventId = null;
    }
  }

  if (!googleEventId) {
    googleRes = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(eventBody),
      }
    );
    resBody = await parseResponseBody(googleRes);

    if (googleRes.ok && resBody?.id) {
      googleEventId = resBody.id;
      await supabase.from('visits').update({ google_event_id: googleEventId }).eq('id', visit.id);
    }
  }

  await supabase.from('google_sync_logs').insert({
    user_id: visit.user_id,
    action: 'public-sync-visit',
    status: googleRes?.ok ? 'success' : 'error',
    message: googleRes?.ok ? `Visit confirmed & synced: ${googleEventId}` : JSON.stringify(resBody),
    google_event_id: googleEventId,
  });

  return {
    ok: Boolean(googleRes?.ok),
    google_event_id: googleEventId ?? null,
    response: resBody,
  };
}

async function sendVisitConfirmationPush(visit: Record<string, any>) {
  try {
    const response = await fetch(`${SUPABASE_URL}/functions/v1/manage-push`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({
        action: 'send-notification',
        title: '✅ Visita Confirmada!',
        body: `${visit.client_name} confirmou a visita para ${formatDateBR(visit.visit_date)} às ${String(visit.visit_time || '').slice(0, 5)}h.`,
        url: `/visits?visit=${visit.id}`,
        tag: `visit-confirmed-${visit.id}`,
      }),
    });

    return {
      ok: response.ok,
      status: response.status,
      result: await parseResponseBody(response),
    };
  } catch (err) {
    return {
      ok: false,
      error: String(err),
    };
  }
}
