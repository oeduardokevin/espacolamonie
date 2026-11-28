import { CalendarRange, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type FinancialPeriodPreset = "month" | "7d" | "30d" | "90d" | "year" | "custom" | "all";

interface Props {
  preset: FinancialPeriodPreset;
  startDate: string;
  endDate: string;
  label: string;
  onPresetChange: (preset: FinancialPeriodPreset) => void;
  onStartDateChange: (date: string) => void;
  onEndDateChange: (date: string) => void;
  onReset: () => void;
}

export default function FinancialPeriodFilter({
  preset, startDate, endDate, label,
  onPresetChange, onStartDateChange, onEndDateChange, onReset,
}: Props) {
  return (
    <div className="rounded-xl border bg-card p-3 flex flex-col lg:flex-row lg:items-center gap-3">
      <div className="flex items-center gap-2 min-w-0 lg:mr-auto">
        <CalendarRange size={16} className="text-primary shrink-0" />
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase text-muted-foreground">Período aplicado</p>
          <p className="text-sm font-semibold truncate">{label}</p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <Select value={preset} onValueChange={(value) => onPresetChange(value as FinancialPeriodPreset)}>
          <SelectTrigger className="h-9 w-full sm:w-40 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="month">Este mês</SelectItem>
            <SelectItem value="7d">Últimos 7 dias</SelectItem>
            <SelectItem value="30d">Últimos 30 dias</SelectItem>
            <SelectItem value="90d">Últimos 90 dias</SelectItem>
            <SelectItem value="year">Este ano</SelectItem>
            <SelectItem value="custom">Personalizado</SelectItem>
            <SelectItem value="all">Todo o período</SelectItem>
          </SelectContent>
        </Select>

        {preset !== "all" && (
          <div className="grid grid-cols-2 gap-2">
            <Input
              aria-label="Data inicial"
              type="date"
              value={startDate}
              onChange={(e) => onStartDateChange(e.target.value)}
              className="h-9 min-w-0 text-xs"
            />
            <Input
              aria-label="Data final"
              type="date"
              value={endDate}
              onChange={(e) => onEndDateChange(e.target.value)}
              className="h-9 min-w-0 text-xs"
            />
          </div>
        )}

        <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" onClick={onReset} title="Voltar para este mês">
          <RotateCcw size={14} />
        </Button>
      </div>
    </div>
  );
}
