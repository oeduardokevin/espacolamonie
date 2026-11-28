import { useState, useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { CurrencyInput } from "@/components/CurrencyInput";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Wrench, Megaphone, PiggyBank, Landmark, Calculator,
  Plus, Target, RotateCcw, Sparkles, ChevronDown, ChevronUp,
} from "lucide-react";
import { toast } from "sonner";

const fmt = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

type ReserveType = "melhoria" | "marketing" | "investimento" | "manutencao";

interface Reserve { type: ReserveType; goal: number; saved: number; }

const RESERVE_CONFIG: Record<ReserveType, {
  label: string; description: string; icon: typeof Wrench;
  color: string; bg: string; border: string; pct: number;
}> = {
  melhoria: {
    label: "Melhorias & Reformas", description: "Reserva para reformas, mobília e equipamentos",
    icon: Wrench, color: "#d97706", bg: "#fffbeb", border: "#fde68a", pct: 15,
  },
  marketing: {
    label: "Marketing & Anúncios", description: "Tráfego pago, redes sociais e parcerias",
    icon: Megaphone, color: "#2563eb", bg: "#eff6ff", border: "#bfdbfe", pct: 10,
  },
  investimento: {
    label: "Investimento / Reserva", description: "Fundo de emergência e investimentos futuros",
    icon: Landmark, color: "#059669", bg: "#f0fdf4", border: "#bbf7d0", pct: 10,
  },
  manutencao: {
    label: "Manutenção Preventiva", description: "Elétrica, hidráulica, limpeza e conservação",
    icon: Wrench, color: "#7c3aed", bg: "rgba(124,58,237,0.06)", border: "rgba(124,58,237,0.2)", pct: 10,
  },
};

interface Props {
  selectedMonth: string;
  periodLabel?: string;
  lucroDoMes: number;
  recebidoNoMes: number;
}

export default function FinancialReserves({ selectedMonth, periodLabel, lucroDoMes, recebidoNoMes }: Props) {
  const getReserves = (): Record<ReserveType, Reserve> => {
    const saved = localStorage.getItem(`reserves_v2_${selectedMonth}`);
    if (saved) return JSON.parse(saved);
    return {
      melhoria:    { type: "melhoria",    goal: 0, saved: 0 },
      marketing:   { type: "marketing",   goal: 0, saved: 0 },
      investimento:{ type: "investimento",goal: 0, saved: 0 },
      manutencao:  { type: "manutencao",  goal: 0, saved: 0 },
    };
  };

  const [reserves, setReserves] = useState<Record<ReserveType, Reserve>>(getReserves);
  const [addAmounts, setAddAmounts] = useState<Record<ReserveType, number>>({ melhoria: 0, marketing: 0, investimento: 0, manutencao: 0 });
  const [goalEdits, setGoalEdits] = useState<Record<ReserveType, number>>({ melhoria: 0, marketing: 0, investimento: 0, manutencao: 0 });
  const [openGoal, setOpenGoal] = useState<ReserveType | null>(null);

  // Allocation calculator
  const [calcAmount, setCalcAmount] = useState(0);
  const [calcExpanded, setCalcExpanded] = useState(true);

  useEffect(() => { setReserves(getReserves()); }, [selectedMonth]);

  const saveReserves = (r: Record<ReserveType, Reserve>) => {
    setReserves(r);
    localStorage.setItem(`reserves_v2_${selectedMonth}`, JSON.stringify(r));
  };

  const handleAdd = (type: ReserveType) => {
    if (addAmounts[type] <= 0) { toast.error("Informe um valor"); return; }
    saveReserves({ ...reserves, [type]: { ...reserves[type], saved: reserves[type].saved + addAmounts[type] } });
    setAddAmounts(a => ({ ...a, [type]: 0 }));
    toast.success(`${fmt(addAmounts[type])} adicionado à reserva`);
  };

  const handleSetGoal = (type: ReserveType) => {
    saveReserves({ ...reserves, [type]: { ...reserves[type], goal: goalEdits[type] } });
    setOpenGoal(null);
    toast.success("Meta atualizada");
  };

  const handleReset = (type: ReserveType) => {
    saveReserves({ ...reserves, [type]: { ...reserves[type], saved: 0 } });
    toast.success("Reserva zerada");
  };

  const totalReservas = Object.values(reserves).reduce((s, r) => s + r.saved, 0);

  // Calculated allocation from calcAmount or recebidoNoMes
  const baseAmount = calcAmount > 0 ? calcAmount : recebidoNoMes;

  const calcAlloc = useMemo(() => ({
    melhoria:    Math.round(baseAmount * RESERVE_CONFIG.melhoria.pct / 100),
    marketing:   Math.round(baseAmount * RESERVE_CONFIG.marketing.pct / 100),
    investimento:Math.round(baseAmount * RESERVE_CONFIG.investimento.pct / 100),
    manutencao:  Math.round(baseAmount * RESERVE_CONFIG.manutencao.pct / 100),
    funcionarios:Math.round(baseAmount * 30 / 100),
    livre:       Math.round(baseAmount * 25 / 100),
  }), [baseAmount]);

  const handleAllocAll = () => {
    if (baseAmount <= 0) { toast.error("Informe um valor para calcular"); return; }
    const newR = { ...reserves };
    (Object.keys(RESERVE_CONFIG) as ReserveType[]).forEach(type => {
      newR[type] = { ...newR[type], saved: newR[type].saved + calcAlloc[type as keyof typeof calcAlloc] };
    });
    saveReserves(newR);
    toast.success(`${fmt(baseAmount)} alocado automaticamente nos fundos!`);
  };

  const monthLabel = (() => {
    const [y, m] = selectedMonth.split("-").map(Number);
    return new Date(y, m - 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  })();

  return (
    <div className="space-y-5">

      {/* ── CALCULADORA DE ALOCAÇÃO ─────────────────────────────── */}
      <div className="rounded-2xl border overflow-hidden"
        style={{ background: "var(--fc-surface)", borderColor: "#fde68a", boxShadow: "0 2px 16px rgba(217,119,6,0.08)" }}>
        {/* Header (toggle) */}
        <button
          onClick={() => setCalcExpanded(e => !e)}
          className="w-full flex items-center justify-between px-5 py-4"
          style={{ background: "linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)", borderBottom: calcExpanded ? "1px solid #fde68a" : "none" }}>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: "#fbbf24" }}>
              <Calculator size={16} className="text-white" />
            </div>
            <div className="text-left">
              <h3 className="text-[14px] font-bold text-amber-900">Calculadora de Alocação</h3>
              <p className="text-[11px] text-amber-700">
                {calcAmount > 0
                  ? `Calculando para ${fmt(calcAmount)}`
                  : recebidoNoMes > 0
                    ? `Baseado em ${fmt(recebidoNoMes)} recebidos no período`
                    : "Informe um valor para ver como alocar"}
              </p>
            </div>
          </div>
          {calcExpanded ? <ChevronUp size={16} className="text-amber-600" /> : <ChevronDown size={16} className="text-amber-600" />}
        </button>

        {calcExpanded && (
          <div className="p-5 space-y-4">
            {/* Amount input */}
            <div className="flex gap-3 items-end">
              <div className="flex-1 space-y-1.5">
                <Label className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: "var(--fc-text-500)" }}>
                  Quanto você recebeu (ou vai receber)?
                </Label>
                <CurrencyInput value={calcAmount} onChange={setCalcAmount} placeholder={`Ex: ${fmt(recebidoNoMes || 2000)}`} />
              </div>
              {calcAmount > 0 && (
                <Button variant="ghost" size="sm" onClick={() => setCalcAmount(0)} className="text-xs mb-0.5">
                  Limpar
                </Button>
              )}
            </div>

            {/* Allocation grid */}
            {baseAmount > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wide" style={{ color: "var(--fc-text-400)" }}>
                  Como alocar {fmt(baseAmount)}:
                </p>

                {/* Funcionários reminder */}
                <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl border"
                  style={{ background: "rgba(124,58,237,0.06)", borderColor: "rgba(124,58,237,0.2)" }}>
                  <span className="text-[12px] font-bold flex-1" style={{ color: "#7c3aed" }}>👥 Funcionários</span>
                  <span className="text-[11px] font-medium w-8" style={{ color: "var(--fc-text-400)" }}>30%</span>
                  <span className="text-[14px] font-black tabular-nums" style={{ color: "#7c3aed" }}>{fmt(calcAlloc.funcionarios)}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-lg font-bold" style={{ background: "rgba(124,58,237,0.1)", color: "#7c3aed" }}>
                    Aba Funcionários
                  </span>
                </div>

                {/* Reserve funds */}
                {(Object.keys(RESERVE_CONFIG) as ReserveType[]).map(type => {
                  const cfg = RESERVE_CONFIG[type];
                  const val = calcAlloc[type];
                  return (
                    <div key={type} className="flex items-center gap-3 px-4 py-2.5 rounded-xl border"
                      style={{ background: cfg.bg, borderColor: cfg.border }}>
                      <span className="text-[12px] font-bold flex-1" style={{ color: cfg.color }}>{cfg.label}</span>
                      <span className="text-[11px] font-medium w-8" style={{ color: "var(--fc-text-400)" }}>{cfg.pct}%</span>
                      <span className="text-[14px] font-black tabular-nums" style={{ color: cfg.color }}>{fmt(val)}</span>
                      <button
                        onClick={() => {
                          saveReserves({ ...reserves, [type]: { ...reserves[type], saved: reserves[type].saved + val } });
                          toast.success(`${fmt(val)} adicionado a ${cfg.label}`);
                        }}
                        className="text-[10px] px-2 py-0.5 rounded-lg font-bold transition-opacity hover:opacity-80"
                        style={{ background: cfg.color, color: "white" }}>
                        + Guardar
                      </button>
                    </div>
                  );
                })}

                {/* Operational */}
                <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl border"
                  style={{ background: "var(--fc-bg)", borderColor: "var(--fc-border)", borderStyle: "dashed" }}>
                  <span className="text-[12px] font-bold flex-1" style={{ color: "var(--fc-text-700)" }}>✅ Operacional (livre)</span>
                  <span className="text-[11px] font-medium w-8" style={{ color: "var(--fc-text-400)" }}>25%</span>
                  <span className="text-[14px] font-black tabular-nums" style={{ color: "var(--fc-green-dk, #166534)" }}>{fmt(calcAlloc.livre)}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-lg font-bold" style={{ background: "#f0fdf4", color: "#166534" }}>
                    Pode usar
                  </span>
                </div>

                {/* Total check */}
                <div className="flex items-center justify-between px-4 py-2 rounded-xl"
                  style={{ background: "var(--fc-bg)", border: "1px solid var(--fc-border)" }}>
                  <span className="text-[11px] font-semibold" style={{ color: "var(--fc-text-500)" }}>Total alocado</span>
                  <span className="text-[12px] font-black tabular-nums" style={{ color: "var(--fc-text-900)" }}>
                    {fmt(calcAlloc.melhoria + calcAlloc.marketing + calcAlloc.investimento + calcAlloc.manutencao + calcAlloc.funcionarios + calcAlloc.livre)}
                  </span>
                </div>

                {/* Allocate all button */}
                <Button onClick={handleAllocAll} className="w-full gap-2 rounded-xl h-11">
                  <Sparkles size={14} /> Alocar tudo nos fundos automaticamente
                </Button>
                <p className="text-[10px] text-center" style={{ color: "var(--fc-text-300)" }}>
                  Alocar = adiciona o valor calculado a cada fundo de reserva abaixo
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── SUGESTÃO DO MÊS ─────────────────────────────────────── */}
      {recebidoNoMes > 0 && (
        <div className="rounded-2xl border p-4"
          style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)" }}>
          <h3 className="text-[11px] font-bold uppercase tracking-wider mb-3" style={{ color: "var(--fc-text-400)" }}>
            Meta de reserva — referência {monthLabel}
          </h3>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {(Object.keys(RESERVE_CONFIG) as ReserveType[]).map(type => {
              const cfg = RESERVE_CONFIG[type];
              const recommended = Math.round(recebidoNoMes * cfg.pct / 100);
              const current = reserves[type].saved;
              const progress = recommended > 0 ? Math.min(100, Math.round((current / recommended) * 100)) : 0;
              return (
                <div key={type} className="p-3 rounded-xl border text-center" style={{ background: cfg.bg, borderColor: cfg.border }}>
                  <p className="text-[9px] font-bold uppercase tracking-wide mb-1" style={{ color: cfg.color, opacity: 0.7 }}>{cfg.label}</p>
                  <p className="text-[11px] font-semibold" style={{ color: "var(--fc-text-400)" }}>Meta: {fmt(recommended)}</p>
                  <p className="text-base font-black tabular-nums" style={{ color: cfg.color }}>{fmt(current)}</p>
                  <div className="mt-2 h-1.5 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.6)" }}>
                    <div className="h-full rounded-full transition-all duration-700"
                      style={{ width: `${progress}%`, background: cfg.color }} />
                  </div>
                  <p className="text-[9px] mt-1 font-semibold" style={{ color: cfg.color }}>{progress}% da meta</p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── FUNDOS DE RESERVA ────────────────────────────────────── */}
      <div className="grid gap-4 lg:grid-cols-2">
        {(Object.keys(RESERVE_CONFIG) as ReserveType[]).map(type => {
          const cfg = RESERVE_CONFIG[type];
          const Icon = cfg.icon;
          const reserve = reserves[type];
          const progress = reserve.goal > 0 ? Math.min(100, Math.round((reserve.saved / reserve.goal) * 100)) : 0;
          const remaining = Math.max(0, reserve.goal - reserve.saved);

          return (
            <div key={type} className="rounded-2xl border overflow-hidden"
              style={{ background: cfg.bg, borderColor: cfg.border, boxShadow: "var(--fc-shadow-sm)" }}>
              {/* Card header */}
              <div className="flex items-center justify-between px-5 py-4"
                style={{ background: "rgba(255,255,255,0.5)", borderBottom: `1px solid ${cfg.border}` }}>
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: cfg.color }}>
                    <Icon size={18} className="text-white" />
                  </div>
                  <div>
                    <h3 className="text-[14px] font-bold" style={{ color: "var(--fc-text-900)" }}>{cfg.label}</h3>
                    <p className="text-[11px]" style={{ color: "var(--fc-text-400)" }}>{cfg.description}</p>
                  </div>
                </div>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <button className="p-1.5 rounded-lg transition-opacity hover:opacity-70" style={{ color: "var(--fc-text-300)" }}>
                      <RotateCcw size={14} />
                    </button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Zerar {cfg.label}?</AlertDialogTitle>
                      <AlertDialogDescription>O valor acumulado ({fmt(reserve.saved)}) será removido.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancelar</AlertDialogCancel>
                      <AlertDialogAction onClick={() => handleReset(type)} className="bg-destructive text-destructive-foreground">Zerar</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>

              {/* Values */}
              <div className="px-5 py-4 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl" style={{ background: "rgba(255,255,255,0.7)" }}>
                    <p className="text-[9px] font-bold uppercase tracking-wide mb-1" style={{ color: cfg.color, opacity: 0.7 }}>Acumulado</p>
                    <p className="text-2xl font-black tabular-nums" style={{ color: cfg.color, letterSpacing: "-0.5px" }}>{fmt(reserve.saved)}</p>
                  </div>
                  <div className="p-3 rounded-xl" style={{ background: "rgba(255,255,255,0.5)" }}>
                    <p className="text-[9px] font-bold uppercase tracking-wide mb-1" style={{ color: "var(--fc-text-400)" }}>Meta</p>
                    <p className="text-2xl font-black tabular-nums" style={{ color: "var(--fc-text-700)", letterSpacing: "-0.5px" }}>
                      {reserve.goal > 0 ? fmt(reserve.goal) : "—"}
                    </p>
                  </div>
                </div>

                {reserve.goal > 0 && (
                  <div>
                    <div className="flex justify-between text-[11px] mb-1.5">
                      <span style={{ color: "var(--fc-text-500)" }}>Progresso</span>
                      <span className="font-bold" style={{ color: cfg.color }}>
                        {progress}% · falta {fmt(remaining)}
                      </span>
                    </div>
                    <div className="h-2 rounded-full overflow-hidden" style={{ background: "rgba(255,255,255,0.6)" }}>
                      <div className="h-full rounded-full transition-all duration-700"
                        style={{ width: `${progress}%`, background: cfg.color }} />
                    </div>
                  </div>
                )}

                {/* Add amount */}
                <div className="flex gap-2">
                  <CurrencyInput
                    value={addAmounts[type]}
                    onChange={v => setAddAmounts(a => ({ ...a, [type]: v }))}
                    placeholder="Valor a adicionar"
                    className="flex-1 h-10 rounded-xl text-sm"
                  />
                  <Button size="sm" onClick={() => handleAdd(type)} className="h-10 px-4 rounded-xl gap-1.5">
                    <Plus size={13} /> Guardar
                  </Button>
                </div>

                {/* Goal setter */}
                {openGoal === type ? (
                  <div className="flex gap-2 items-end">
                    <div className="flex-1 space-y-1">
                      <Label className="text-xs" style={{ color: "var(--fc-text-500)" }}>Definir meta</Label>
                      <CurrencyInput value={goalEdits[type]} onChange={v => setGoalEdits(g => ({ ...g, [type]: v }))} />
                    </div>
                    <Button size="sm" onClick={() => handleSetGoal(type)} className="h-10 gap-1 rounded-xl" style={{ background: cfg.color }}>
                      <Target size={13} /> Salvar
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setOpenGoal(null)} className="h-10 rounded-xl">
                      Cancelar
                    </Button>
                  </div>
                ) : (
                  <button onClick={() => { setGoalEdits(g => ({ ...g, [type]: reserve.goal })); setOpenGoal(type); }}
                    className="text-[11px] font-medium transition-opacity hover:opacity-70"
                    style={{ color: cfg.color, opacity: 0.7 }}>
                    {reserve.goal > 0 ? `Meta: ${fmt(reserve.goal)} · Editar` : "+ Definir meta"}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* ── RESUMO GERAL ─────────────────────────────────────────── */}
      <div className="rounded-2xl border p-5"
        style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", boxShadow: "var(--fc-shadow-sm)" }}>
        <h3 className="text-[13px] font-bold mb-4 flex items-center gap-2" style={{ color: "var(--fc-text-900)" }}>
          <PiggyBank size={15} style={{ color: "var(--fc-primary)" }} /> Resumo das Reservas — {periodLabel || monthLabel}
        </h3>
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
          {(Object.keys(RESERVE_CONFIG) as ReserveType[]).map(type => {
            const cfg = RESERVE_CONFIG[type];
            return (
              <div key={type} className="p-3 rounded-xl border text-center" style={{ background: cfg.bg, borderColor: cfg.border }}>
                <p className="text-[9px] font-bold uppercase tracking-wide mb-1" style={{ color: cfg.color, opacity: 0.7 }}>{cfg.label}</p>
                <p className="text-lg font-black tabular-nums" style={{ color: cfg.color }}>{fmt(reserves[type].saved)}</p>
              </div>
            );
          })}
          <div className="p-3 rounded-xl border text-center"
            style={{ background: "var(--fc-primary-lt)", borderColor: "rgba(31,77,58,0.2)" }}>
            <p className="text-[9px] font-bold uppercase tracking-wide mb-1" style={{ color: "var(--fc-primary)", opacity: 0.75 }}>Total Reservado</p>
            <p className="text-lg font-black tabular-nums" style={{ color: "var(--fc-primary)" }}>{fmt(totalReservas)}</p>
          </div>
          <div className="p-3 rounded-xl border text-center"
            style={{
              background: lucroDoMes - totalReservas >= 0 ? "#f0fdf4" : "#fff0f3",
              borderColor: lucroDoMes - totalReservas >= 0 ? "#bbf7d0" : "#fecdd3",
            }}>
            <p className="text-[9px] font-bold uppercase tracking-wide mb-1" style={{
              color: lucroDoMes - totalReservas >= 0 ? "#166534" : "#be123c", opacity: 0.75
            }}>Lucro Livre</p>
            <p className="text-lg font-black tabular-nums" style={{
              color: lucroDoMes - totalReservas >= 0 ? "#166534" : "#be123c"
            }}>{fmt(lucroDoMes - totalReservas)}</p>
          </div>
        </div>
      </div>

    </div>
  );
}
