import { useMemo } from "react";
import { motion } from "framer-motion";
import {
  TrendingUp, Wallet, PiggyBank, Megaphone, Wrench,
  ShieldCheck, AlertTriangle, CheckCircle2, Info,
} from "lucide-react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis,
  Tooltip, CartesianGrid, Legend,
} from "recharts";
import type { FinancialData } from "./types";

const BRL = (v: number) =>
  v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const cardContainer = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.055, delayChildren: 0.05 } },
};
const cardItem = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 380, damping: 28 } },
};

const MONTH_NAMES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

interface AllocationRule {
  label: string;
  sublabel: string;
  pct: number;
  icon: React.ElementType;
  color: string;
  bg: string;
}

const ALLOCATION: AllocationRule[] = [
  { label: "Operacional", sublabel: "Contas fixas e variáveis do espaço", pct: 40, icon: Wrench, color: "#3B82F6", bg: "#EFF6FF" },
  { label: "Reserva de Emergência", sublabel: "Imprevistos e manutenção urgente", pct: 25, icon: ShieldCheck, color: "#16A34A", bg: "#ECFDF3" },
  { label: "Marketing", sublabel: "Anúncios, redes sociais, captação", pct: 20, icon: Megaphone, color: "#7C3AED", bg: "#F5F3FF" },
  { label: "Evolução do Espaço", sublabel: "Melhorias, decoração, equipamentos", pct: 15, icon: TrendingUp, color: "#D97706", bg: "#FFFAEB" },
];

function getMonthLabel(year: number, month: number) {
  const m = ((month - 1 + 12) % 12);
  const y = year + Math.floor((month - 1) / 12);
  return `${MONTH_NAMES[m]}/${String(y).slice(-2)}`;
}

export default function FinancialForecast({ data }: { data: FinancialData }) {
  const { activeContracts, expenses, recebidoNoMes, despesasDoMes, lucroDoMes,
    aReceberMesAtual, aReceberProximoMes, year, month, contractClientMap } = data;

  // Build 3-month forecast
  const forecast = useMemo(() => {
    const avgExpenses = despesasDoMes || 1;

    return [0, 1, 2].map((offset) => {
      const y = month + offset > 12 ? year + 1 : year;
      const m = ((month - 1 + offset) % 12) + 1;
      const mStart = new Date(y, m - 1, 1);
      const mEnd = new Date(y, m, 0, 23, 59, 59);

      const monthContracts = activeContracts.filter((c) => {
        const d = new Date(c.eventDate + "T12:00:00");
        return d >= mStart && d <= mEnd;
      });

      const receitaPrevista = offset === 0
        ? recebidoNoMes + aReceberMesAtual
        : monthContracts.reduce((s, c) => {
            if (c.paymentStatus === "paid_full") return s;
            if (c.paymentStatus === "deposit_paid") return s + c.remainingValue;
            return s + c.totalValue;
          }, 0);

      const despesasPrevistas = avgExpenses;
      const lucro = receitaPrevista - despesasPrevistas;

      return {
        label: getMonthLabel(y, m),
        receitaPrevista: Math.max(0, receitaPrevista),
        despesasPrevistas,
        lucro: Math.max(0, lucro),
        eventos: monthContracts.length,
        atual: offset === 0,
        monthContracts,
      };
    });
  }, [activeContracts, expenses, recebidoNoMes, despesasDoMes, aReceberMesAtual, year, month]);

  // KPIs
  const receitaTotal3m = forecast.reduce((s, f) => s + f.receitaPrevista, 0);
  const lucroTotal3m = forecast.reduce((s, f) => s + f.lucro, 0);
  const mediaLucro = lucroTotal3m / 3;
  const margemMedia = receitaTotal3m > 0 ? (lucroTotal3m / receitaTotal3m) * 100 : 0;
  const saudeStatus = margemMedia >= 30 ? "boa" : margemMedia >= 10 ? "alerta" : "critica";

  // "Quanto guardar" base = receita projetada do mês atual
  const baseSinal = recebidoNoMes + aReceberMesAtual;

  // Next month notable contracts (for list)
  const nextMonthList = useMemo(() => {
    return (forecast[1]?.monthContracts ?? [])
      .sort((a, b) => a.eventDate.localeCompare(b.eventDate))
      .slice(0, 5)
      .map((c) => ({
        ...c,
        clientName: contractClientMap[c.clientId] || "—",
      }));
  }, [forecast, contractClientMap]);

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload?.length) return null;
    return (
      <div className="rounded-xl border p-3 text-xs shadow-lg" style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)" }}>
        <p className="font-bold mb-2" style={{ color: "var(--fc-text-900)" }}>{label}</p>
        {payload.map((p: any) => (
          <p key={p.name} className="flex justify-between gap-4" style={{ color: p.color }}>
            <span>{p.name}</span>
            <span className="font-semibold">{BRL(p.value)}</span>
          </p>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Saúde Financeira Banner */}
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 300, damping: 24 }}
        className="rounded-2xl px-5 py-4 flex items-center gap-4 border"
        style={{
          background: saudeStatus === "boa" ? "#ECFDF3" : saudeStatus === "alerta" ? "#FFFAEB" : "#FEF2F2",
          borderColor: saudeStatus === "boa" ? "#BBF7D0" : saudeStatus === "alerta" ? "#FDE68A" : "#FECACA",
        }}
      >
        {saudeStatus === "boa" ? (
          <CheckCircle2 size={22} color="#16A34A" />
        ) : saudeStatus === "alerta" ? (
          <AlertTriangle size={22} color="#D97706" />
        ) : (
          <AlertTriangle size={22} color="#DC2626" />
        )}
        <div>
          <p className="text-sm font-bold" style={{ color: saudeStatus === "boa" ? "#15803D" : saudeStatus === "alerta" ? "#B45309" : "#B91C1C" }}>
            {saudeStatus === "boa" ? "Saúde financeira boa" : saudeStatus === "alerta" ? "Atenção ao fluxo de caixa" : "Caixa em risco — revise despesas"}
          </p>
          <p className="text-xs mt-0.5" style={{ color: saudeStatus === "boa" ? "#16A34A" : saudeStatus === "alerta" ? "#D97706" : "#DC2626" }}>
            Margem média projetada: {margemMedia.toFixed(0)}% · Lucro médio mensal estimado: {BRL(mediaLucro)}
          </p>
        </div>
      </motion.div>

      {/* KPI row */}
      <motion.div
        className="grid grid-cols-2 lg:grid-cols-4 gap-4"
        initial="hidden"
        animate="show"
        variants={cardContainer}
      >
        {[
          {
            label: "Receita Prevista (3 meses)",
            value: BRL(receitaTotal3m),
            icon: Wallet,
            color: "var(--fc-primary)",
            bg: "var(--fc-primary-lt)",
          },
          {
            label: "Lucro Estimado (3 meses)",
            value: BRL(lucroTotal3m),
            icon: TrendingUp,
            color: "#16A34A",
            bg: "#ECFDF3",
          },
          {
            label: "Mês Próximo (Contratos)",
            value: String(forecast[1]?.eventos ?? 0),
            suffix: " evento(s)",
            icon: CheckCircle2,
            color: "#7C3AED",
            bg: "#F5F3FF",
          },
          {
            label: "Margem Média",
            value: `${margemMedia.toFixed(0)}%`,
            icon: PiggyBank,
            color: "#D97706",
            bg: "#FFFAEB",
          },
        ].map((k) => (
          <motion.div
            key={k.label}
            variants={cardItem}
            className="rounded-2xl p-4 border"
            style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)" }}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-widest leading-tight" style={{ color: "var(--fc-text-400)" }}>
                  {k.label}
                </p>
                <p className="text-xl font-extrabold mt-1 tracking-tight" style={{ color: "var(--fc-text-900)" }}>
                  {k.value}
                  {k.suffix && <span className="text-sm font-semibold">{k.suffix}</span>}
                </p>
              </div>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ background: k.bg, color: k.color }}>
                <k.icon size={16} />
              </span>
            </div>
          </motion.div>
        ))}
      </motion.div>

      {/* Bar chart + next month list */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        {/* Chart */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1, type: "spring", stiffness: 280, damping: 24 }}
          className="lg:col-span-3 rounded-2xl border p-5"
          style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)" }}
        >
          <h3 className="text-sm font-bold mb-4" style={{ color: "var(--fc-text-900)" }}>
            Projeção dos Próximos 3 Meses
          </h3>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={forecast} barGap={4} barCategoryGap="30%">
              <CartesianGrid strokeDasharray="3 3" stroke="var(--fc-border)" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: "var(--fc-text-400)" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: "var(--fc-text-400)" }} axisLine={false} tickLine={false}
                tickFormatter={(v) => `R$${(v / 1000).toFixed(0)}k`} width={52} />
              <Tooltip content={<CustomTooltip />} />
              <Legend wrapperStyle={{ fontSize: 12, color: "var(--fc-text-500)" }} />
              <Bar dataKey="receitaPrevista" name="Receita prevista" fill="#5B50F0" radius={[6, 6, 0, 0]} />
              <Bar dataKey="despesasPrevistas" name="Despesas estimadas" fill="#F87171" radius={[6, 6, 0, 0]} />
              <Bar dataKey="lucro" name="Lucro projetado" fill="#34D399" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
          <p className="text-[11px] mt-3 flex items-center gap-1" style={{ color: "var(--fc-text-400)" }}>
            <Info size={11} /> Despesas estimadas baseadas no mês atual. Receita futura = contratos confirmados.
          </p>
        </motion.div>

        {/* Next month contracts */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15, type: "spring", stiffness: 280, damping: 24 }}
          className="lg:col-span-2 rounded-2xl border p-5"
          style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)" }}
        >
          <h3 className="text-sm font-bold mb-1" style={{ color: "var(--fc-text-900)" }}>
            Próximo Mês
          </h3>
          <p className="text-xs mb-4" style={{ color: "var(--fc-text-400)" }}>
            {forecast[1]?.label} · {forecast[1]?.eventos ?? 0} evento(s)
          </p>
          <div className="space-y-3">
            <div className="flex justify-between text-sm">
              <span style={{ color: "var(--fc-text-500)" }}>Receita prevista</span>
              <span className="font-bold" style={{ color: "var(--fc-text-900)" }}>
                {BRL(forecast[1]?.receitaPrevista ?? 0)}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span style={{ color: "var(--fc-text-500)" }}>Despesas estimadas</span>
              <span className="font-bold text-red-500">
                {BRL(forecast[1]?.despesasPrevistas ?? 0)}
              </span>
            </div>
            <div
              className="flex justify-between text-sm pt-2 border-t font-bold"
              style={{ borderColor: "var(--fc-border)", color: (forecast[1]?.lucro ?? 0) >= 0 ? "#16A34A" : "#DC2626" }}
            >
              <span>Lucro projetado</span>
              <span>{BRL(forecast[1]?.lucro ?? 0)}</span>
            </div>
          </div>

          {nextMonthList.length > 0 && (
            <div className="mt-4 pt-4 border-t space-y-2" style={{ borderColor: "var(--fc-border)" }}>
              <p className="text-[11px] font-semibold uppercase tracking-widest" style={{ color: "var(--fc-text-400)" }}>
                Eventos
              </p>
              {nextMonthList.map((c) => (
                <div key={c.id} className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate" style={{ color: "var(--fc-text-800)" }}>{c.clientName}</p>
                    <p className="text-[11px]" style={{ color: "var(--fc-text-400)" }}>
                      {new Date(c.eventDate + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })}
                    </p>
                  </div>
                  <span className="text-xs font-bold shrink-0" style={{ color: "var(--fc-primary)" }}>
                    {BRL(c.totalValue)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </motion.div>
      </div>

      {/* Quanto Guardar */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2, type: "spring", stiffness: 280, damping: 24 }}
        className="rounded-2xl border p-5"
        style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)" }}
      >
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h3 className="text-sm font-bold" style={{ color: "var(--fc-text-900)" }}>
              Quanto Guardar — Distribuição Recomendada
            </h3>
            <p className="text-xs mt-0.5" style={{ color: "var(--fc-text-400)" }}>
              Baseado na receita prevista do mês: <strong>{BRL(baseSinal)}</strong>
            </p>
          </div>
          <span className="text-[11px] px-2 py-1 rounded-full font-semibold" style={{ background: "var(--fc-primary-lt)", color: "var(--fc-primary)" }}>
            Recomendado
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {ALLOCATION.map((rule) => {
            const value = baseSinal * (rule.pct / 100);
            return (
              <div
                key={rule.label}
                className="rounded-xl p-4 border"
                style={{ background: rule.bg, borderColor: rule.color + "30" }}
              >
                <div className="flex items-center gap-2 mb-2">
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                    style={{ background: rule.color + "20", color: rule.color }}
                  >
                    <rule.icon size={15} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate" style={{ color: rule.color }}>
                      {rule.label}
                    </p>
                    <p className="text-[10px]" style={{ color: rule.color + "99" }}>
                      {rule.pct}% da receita
                    </p>
                  </div>
                </div>
                <p className="text-xl font-extrabold" style={{ color: rule.color }}>
                  {BRL(value)}
                </p>
                <p className="text-[11px] mt-1 leading-tight" style={{ color: rule.color + "bb" }}>
                  {rule.sublabel}
                </p>
              </div>
            );
          })}
        </div>

        <div
          className="mt-4 flex items-start gap-2 rounded-xl p-3 text-xs"
          style={{ background: "var(--fc-bg)", color: "var(--fc-text-500)" }}
        >
          <Info size={13} className="shrink-0 mt-0.5" />
          <span>
            Esta distribuição é uma sugestão baseada em boas práticas para espaços de eventos.
            Ajuste conforme a realidade do seu negócio. Priorize sempre o operacional para não ficar no vermelho.
          </span>
        </div>
      </motion.div>
    </div>
  );
}
