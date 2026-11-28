import { Check } from "lucide-react";
import type { Contract, Document, Payment } from "@/types";

interface Props {
  contract: Contract;
  docs: Document[];
  payments: Payment[];
}

const STEPS = [
  { key: "created", label: "Criado" },
  { key: "contract_generated", label: "Gerado" },
  { key: "sent", label: "Enviado" },
  { key: "signed", label: "Assinado" },
  { key: "deposit_paid", label: "Sinal" },
  { key: "paid_full", label: "Quitado" },
] as const;

function getCompletedSteps(contract: Contract, docs: Document[], _payments: Payment[]) {
  const completed = new Set<string>();
  completed.add("created");
  if (docs.some((d) => d.type === "contrato")) completed.add("contract_generated");
  if (["signed", "confirmed"].includes(contract.status)) {
    completed.add("signed");
    completed.add("contract_generated");
    completed.add("sent");
  }
  if (contract.status === "awaiting_signature") completed.add("sent");
  if (contract.paymentStatus === "deposit_paid") completed.add("deposit_paid");
  if (contract.paymentStatus === "paid_full") {
    completed.add("deposit_paid");
    completed.add("paid_full");
  }
  return completed;
}

export default function ContractTimeline({ contract, docs, payments }: Props) {
  const completed = getCompletedSteps(contract, docs, payments);
  const isCancelled = contract.status === "cancelled";

  // último passo concluído (para o rótulo de etapa atual)
  let lastDone = 0;
  STEPS.forEach((s, i) => { if (completed.has(s.key)) lastDone = Math.max(lastDone, i); });
  const currentLabel = isCancelled ? "Cancelado" : STEPS[lastDone].label;

  const fill = (on: boolean) => (on && !isCancelled ? "var(--fc-primary)" : "var(--fc-border)");

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: "var(--fc-text-400)" }}>Etapa do contrato</p>
        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full"
          style={{ background: isCancelled ? "var(--fc-pink-bg)" : "var(--fc-primary-lt)", color: isCancelled ? "var(--fc-pink-dk)" : "var(--fc-primary)" }}>
          {currentLabel}
        </span>
      </div>

      <div className="flex w-full">
        {STEPS.map((step, i) => {
          const done = completed.has(step.key);
          const nextDone = i < STEPS.length - 1 && completed.has(STEPS[i + 1].key);
          return (
            <div key={step.key} className="flex-1 flex flex-col items-center min-w-0">
              <div className="flex items-center w-full">
                <div className="h-1 flex-1 rounded-full" style={{ background: i === 0 ? "transparent" : fill(done) }} />
                <div
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition-colors"
                  style={{
                    background: done && !isCancelled ? "var(--fc-primary)" : "var(--fc-surface)",
                    borderColor: done && !isCancelled ? "var(--fc-primary)" : "var(--fc-border)",
                    color: done && !isCancelled ? "#fff" : "var(--fc-text-300)",
                  }}
                >
                  {done ? <Check size={13} /> : <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--fc-text-300)" }} />}
                </div>
                <div className="h-1 flex-1 rounded-full" style={{ background: i === STEPS.length - 1 ? "transparent" : fill(nextDone) }} />
              </div>
              <span
                className="text-[9px] font-semibold text-center leading-tight mt-1 truncate w-full px-0.5"
                style={{ color: done && !isCancelled ? "var(--fc-primary)" : "var(--fc-text-400)" }}
              >
                {step.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
