import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { addNotification } from "@/hooks/useNotifications";

// A inscrição de push (aparelho) mora em usePushSubscription; reexportada
// aqui para manter os imports existentes funcionando.
export { useNotificationPermission } from "@/hooks/usePushSubscription";

const fmtDate = (d: string) => d ? d.split('-').reverse().join('/') : '';

export function useContractNotifications() {
  useEffect(() => {
    // IMPORTANTE: as notificações do SISTEMA (push do SO) são enviadas apenas pelo
    // servidor (gatilhos SQL -> notify_push), que já são deduplicadas por tag e
    // funcionam com o app fechado. Aqui só alimentamos o sino interno do app para
    // evitar notificações duplicadas (dois sistemas notificando o mesmo evento).
    const showNotif = (title: string, body: string, tag: string, url: string, icon: string) => {
      addNotification({ title, body, tag, url, icon });
    };

    const channel = supabase
      .channel("crm-notifications-v2")
      // Contract signed
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "contract_signatures" },
        (payload) => {
          const row = payload.new as any;
          if (row.status !== "signed") return;
          showNotif(
            "Contrato Assinado!",
            `${row.client_name} assinou o contrato para ${fmtDate(row.event_date)}.`,
            `contract-signed-${row.contract_id}`,
            "/contracts",
            "✅"
          );
        }
      )
      // New visit booked
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "visits" },
        (payload) => {
          const row = payload.new as any;
          const time = row.visit_time ? row.visit_time.slice(0, 5) : "";
          showNotif(
            "Nova Visita Agendada!",
            `${row.client_name} agendou visita para ${fmtDate(row.visit_date)} às ${time}h.`,
            `visit-booked-${row.id}`,
            `/visits?visit=${row.id}`,
            "📅"
          );
        }
      )
      // Payment received
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "payments" },
        (payload) => {
          const row = payload.new as any;
          const amount = Number(row.amount).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
          showNotif(
            "Pagamento Recebido!",
            `Pagamento de ${amount} registrado. ${row.description || ""}`,
            `payment-${row.id}`,
            "/contracts",
            "💰"
          );
        }
      )
      // Contract status update
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "contracts" },
        (payload) => {
          const oldRow = payload.old as any;
          const newRow = payload.new as any;

          // Payment status changed
          if (oldRow.payment_status !== newRow.payment_status) {
            if (newRow.payment_status === "paid_full") {
              showNotif(
                "Pagamento Completo!",
                `Contrato totalmente pago.`,
                `contract-paid-${newRow.id}`,
                "/contracts",
                "🎉"
              );
            } else if (newRow.payment_status === "deposit_paid" && oldRow.payment_status === "pending") {
              showNotif(
                "Sinal Pago!",
                `O sinal do contrato foi confirmado.`,
                `contract-deposit-${newRow.id}`,
                "/contracts",
                "✨"
              );
            }
          }

        }
      )
      // Key delivery signed
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "key_delivery_terms" },
        (payload) => {
          const row = payload.new as any;
          if (row.status !== "signed") return;
          showNotif(
            "Chaves Entregues!",
            `${row.client_name} assinou o termo de entrega de chaves.`,
            `keys-${row.id}`,
            "/contracts",
            "🔑"
          );
        }
      )
      // Visit confirmed or rescheduled
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "visits" },
        (payload) => {
          const oldRow = payload.old as any;
          const newRow = payload.new as any;

          // Visit confirmed
          if (newRow.status === "Confirmada" && oldRow.status !== "Confirmada" && newRow.confirmed_at) {
            const time = newRow.visit_time ? newRow.visit_time.slice(0, 5) : "";
            showNotif(
              "Visita Confirmada!",
              `${newRow.client_name} confirmou a visita para ${fmtDate(newRow.visit_date)} às ${time}h.`,
              `visit-confirmed-${newRow.id}`,
              `/visits?visit=${newRow.id}`,
              "✅"
            );
          }

          // Visit rescheduled (date or time changed)
          if (
            (oldRow.visit_date && oldRow.visit_date !== newRow.visit_date) ||
            (oldRow.visit_time && oldRow.visit_time !== newRow.visit_time)
          ) {
            // Only if not a confirmation (status going back to Agendada means reschedule)
            if (newRow.status === "Agendada" && oldRow.status !== "Agendada") {
              const time = newRow.visit_time ? newRow.visit_time.slice(0, 5) : "";
              showNotif(
                "Visita Reagendada!",
                `${newRow.client_name} reagendou para ${fmtDate(newRow.visit_date)} às ${time}h.`,
                `visit-rescheduled-${newRow.id}-${newRow.visit_date}`,
                `/visits?visit=${newRow.id}`,
                "🔄"
              );
            }
          }
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, []);
}
