import { jsPDF } from "jspdf";
import { supabase } from "@/integrations/supabase/client";
import { formatFullAddress } from "@/types";
import { docLabel, docLine, formatDoc } from "@/lib/document";
import type { Contract, Client } from "@/types";

export type TemplateKind = "normal" | "day_use";

export const ALL_PLACEHOLDERS = [
  "NOME_CLIENTE", "CPF_CLIENTE", "DOCUMENTO_CLIENTE", "TIPO_DOCUMENTO_CLIENTE", "DOCUMENTO_CLIENTE_COMPLETO",
  "ENDERECO_CLIENTE", "TELEFONE_CLIENTE", "EMAIL_CLIENTE",
  "DATA_EVENTO", "DATA_EVENTO_FIM", "HORARIO_EVENTO", "HORA_EXTRA", "TIPO_EVENTO", "CONVIDADOS",
  "VALOR_TOTAL", "VALOR_SINAL", "PERCENTUAL_SINAL", "VALOR_RESTANTE", "PERCENTUAL_RESTANTE",
  "DATA_ASSINATURA", "CIDADE_ASSINATURA",
] as const;

const fmtBRL = (v: number) =>
  (v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function formatDateBR(dateStr?: string | null) {
  if (!dateStr) return "—";
  const d = new Date(dateStr + "T12:00:00");
  return d.toLocaleDateString("pt-BR");
}

function formatDateFull(d = new Date()) {
  const months = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
  return `${d.getDate()} de ${months[d.getMonth()]} de ${d.getFullYear()}`;
}

export function buildTemplateVars(contract: Contract, client: Client): Record<string, string> {
  const deposit = (contract.totalValue * contract.depositPercent) / 100;
  const remPct = 100 - contract.depositPercent;
  const remVal = contract.totalValue - deposit;
  const addr = client.addressStreet
    ? formatFullAddress(client).replace(/\n/g, ", ")
    : client.address || "Não informado";

  return {
    NOME_CLIENTE: client.name || "",
    // Mantido por compatibilidade com modelos antigos — devolve CPF ou CNPJ formatado.
    CPF_CLIENTE: formatDoc(client.cpf) || "Não informado",
    // Preferir estes nos modelos novos:
    DOCUMENTO_CLIENTE: formatDoc(client.cpf) || "Não informado",
    TIPO_DOCUMENTO_CLIENTE: docLabel(client.cpf),
    DOCUMENTO_CLIENTE_COMPLETO: docLine(client.cpf),
    ENDERECO_CLIENTE: addr,
    TELEFONE_CLIENTE: client.phone || "Não informado",
    EMAIL_CLIENTE: client.email || "",
    DATA_EVENTO: formatDateBR(contract.eventDate),
    DATA_EVENTO_FIM: contract.eventDateEnd ? formatDateBR(contract.eventDateEnd) : "",
    HORARIO_EVENTO: contract.eventTime || "dia inteiro",
    HORA_EXTRA: contract.extraHours
      ? `${contract.extraHours}h no ${contract.extraHoursPosition === "before" ? "início" : "final"} do evento`
      : "Sem hora extra",
    TIPO_EVENTO: contract.eventType || "",
    CONVIDADOS: String(contract.guestCount ?? ""),
    VALOR_TOTAL: fmtBRL(contract.totalValue),
    VALOR_SINAL: fmtBRL(deposit),
    PERCENTUAL_SINAL: `${contract.depositPercent}%`,
    VALOR_RESTANTE: fmtBRL(remVal),
    PERCENTUAL_RESTANTE: `${remPct}%`,
    DATA_ASSINATURA: formatDateFull(new Date()),
    CIDADE_ASSINATURA: "Ribeirão das Neves – MG",
  };
}

export function applyTemplate(template: string, vars: Record<string, string>): string {
  // Modelos antigos escrevem o rótulo na mão ("CPF: {{CPF_CLIENTE}}"). Se o cliente
  // for pessoa jurídica, corrige o rótulo automaticamente para "CNPJ".
  const label = vars.TIPO_DOCUMENTO_CLIENTE;
  const normalized =
    label === "CNPJ"
      ? template.replace(
          /\bCPF(\s*\/\s*CNPJ)?\s*:\s*(?=\{\{\s*(?:CPF_CLIENTE|DOCUMENTO_CLIENTE)\s*\}\})/g,
          `${label}: `,
        )
      : template;

  return normalized.replace(/\{\{\s*([A-Z_]+)\s*\}\}/g, (_, k) => vars[k] ?? `{{${k}}}`);
}

export async function fetchTemplate(kind: TemplateKind): Promise<string | null> {
  const { data } = await supabase
    .from("contract_templates")
    .select("template_text")
    .eq("kind", kind)
    .maybeSingle();
  return (data?.template_text as string | undefined)?.trim() || null;
}

async function loadLogoBase64(): Promise<string | null> {
  try {
    const res = await fetch("/images/logo-lamonie.png");
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const r = new FileReader();
      r.onloadend = () => resolve(r.result as string);
      r.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/** Renders plain template text to a paginated A4 PDF with watermark. */
export async function generatePDFFromText(text: string): Promise<Blob> {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 20;
  const usable = pageWidth - margin * 2;
  let y = 25;

  const logo = await loadLogoBase64();
  const addWatermark = () => {
    if (!logo) return;
    const size = 100;
    const cx = (pageWidth - size) / 2;
    const cy = (pageHeight - size) / 2;
    doc.saveGraphicsState();
    // @ts-ignore
    doc.setGState(new doc.GState({ opacity: 0.06 }));
    doc.addImage(logo, "PNG", cx, cy, size, size);
    doc.restoreGraphicsState();
  };
  addWatermark();

  const lines = text.replace(/\r\n/g, "\n").split("\n");
  doc.setFont("helvetica", "normal");

  for (const raw of lines) {
    const line = raw.trimEnd();
    // Empty line → spacing
    if (!line) { y += 3; continue; }

    // Heuristic: heading if ALL CAPS or starts with "CLÁUSULA" / "CONTRATO"
    const isHeading =
      /^CL[ÁA]USULA\b/i.test(line) ||
      /^CONTRATO\b/i.test(line) ||
      (line.length < 90 && line === line.toUpperCase() && /[A-ZÀ-Ý]/.test(line));

    const size = isHeading ? 11 : 10;
    const style = isHeading ? "bold" : "normal";
    doc.setFontSize(size);
    doc.setFont("helvetica", style);

    const wrapped = doc.splitTextToSize(line, usable);
    for (const w of wrapped) {
      if (y > pageHeight - 20) { doc.addPage(); addWatermark(); y = 20; }
      // Center headings that look like a title
      if (isHeading && /^CONTRATO\b/i.test(line)) {
        const tw = doc.getTextWidth(w);
        doc.text(w, (pageWidth - tw) / 2, y);
      } else {
        doc.text(w, margin, y);
      }
      y += size * 0.45;
    }
    y += isHeading ? 1.5 : 0.5;
  }

  return doc.output("blob");
}
