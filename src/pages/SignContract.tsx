import { useEffect, useState, useRef, useCallback } from "react";
import { useSearchParams, useParams } from "react-router-dom";
import { Checkbox } from "@/components/ui/checkbox";
import {
  CheckCircle, FileText, Loader2, AlertTriangle, ShieldCheck,
  Users, Clock, Sparkles, Volume2, Car, PawPrint, Cigarette, Palette, Info, AlertCircle, CalendarClock
} from "lucide-react";
import { jsPDF } from "jspdf";
import { motion, AnimatePresence } from "framer-motion";
import SignBudget from "@/pages/SignBudget";
import SignContractPayment from "@/components/SignContractPayment";
import ReservationCountdown from "@/components/ReservationCountdown";
import { PL, serif, sans } from "@/components/PublicLayout";
import { DEFAULT_CONTRACT_RULES, normalizeContractRules, type ContractRule } from "@/lib/contractRules";
import { docLabel, docLine, formatDoc } from "@/lib/document";

const fmt = (v: number) => Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function formatDate(dateStr: string) {
  const d = new Date(dateStr + "T12:00:00");
  return d.toLocaleDateString("pt-BR");
}

function formatDateFull(dateStr: string) {
  const d = new Date(dateStr + "T12:00:00");
  const months = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
  return `${d.getDate()} de ${months[d.getMonth()]} de ${d.getFullYear()}`;
}

interface SignatureData {
  id: string;
  contract_id: string;
  token: string;
  client_name: string;
  client_cpf: string;
  client_phone: string;
  client_address: string;
  event_date: string;
  event_date_end: string | null;
  rental_type: string;
  event_type: string;
  event_time: string;
  extra_hours?: number | null;
  extra_hours_position?: string | null;
  gas_fee?: number | null;
  total_value: number;
  deposit_percent: number;
  status: string;
  signed_at: string | null;
  user_id: string;
  reserved_until?: string;
  payment_status?: string;
  total_paid?: number;
  has_existing_payment?: boolean;
  contract_rules?: ContractRule[];
}

/** Frase da hora extra nas cláusulas — mesmo texto do contrato gerado no CRM. */
function extraHoursText(d: SignatureData): string {
  const hours = Number(d.extra_hours || 0);
  if (hours <= 0) return "";
  return ` Foi contratada hora extra de ${hours} ${hours === 1 ? "hora" : "horas"} no ${d.extra_hours_position === "before" ? "início" : "final"} do evento.`;
}

/** Frase do gás do fogão na cláusula de valor (já somado ao total). */
function gasText(d: SignatureData): string {
  const fee = Number(d.gas_fee || 0);
  if (fee <= 0) return "";
  return ` Esse valor já inclui a taxa de gás do fogão industrial, de ${fee.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}.`;
}

/** Rótulo curto para o resumo da tela. */
function extraHoursLabel(d: SignatureData): string | null {
  const hours = Number(d.extra_hours || 0);
  if (hours <= 0) return null;
  return `${hours}h no ${d.extra_hours_position === "before" ? "início" : "final"} do evento`;
}

function buildContractText(d: SignatureData): string {
  const depositValue = (d.total_value * d.deposit_percent) / 100;
  const remainingPercent = 100 - d.deposit_percent;
  const remainingValue = d.total_value - depositValue;

  return `CONTRATO DE LOCAÇÃO DE ESPAÇO PARA EVENTO

Pelo presente instrumento particular, as partes abaixo identificadas:

LOCADOR:
Nome: Espaço Lamoniê
CNPJ: 69.576.538/0001-45
Endereço: Rua Cascadura, nº 380, Botafogo (Justinópolis), Ribeirão das Neves – MG
Telefone: (31) 99711-1502

LOCATÁRIO:
Nome: ${d.client_name}
${docLine(d.client_cpf)}
Endereço: ${d.client_address || "Não informado"}
Telefone: ${d.client_phone || "Não informado"}

Têm entre si justo e contratado o seguinte:

CLÁUSULA 1 – DO OBJETO
1.1. O presente contrato tem por objeto a locação do espaço físico do Espaço Lamoniê, exclusivamente para realização de evento privado, sem fins lucrativos, ${d.rental_type === "Locação (2 dias)" && d.event_date_end ? `na modalidade de Locação de 2 (dois) dias, compreendendo os dias ${formatDate(d.event_date)} e ${formatDate(d.event_date_end)}` : `na data ${formatDate(d.event_date)}`}, no horário acordado, com devolução das chaves dentro do horário acordado.

CLÁUSULA 1.1 – DO HORÁRIO
O evento ocorrerá no horário de ${(d as any).event_time || "dia inteiro"}, conforme acordado entre as partes.${extraHoursText(d)}

CLÁUSULA 2 – DO VALOR, SINAL E FORMA DE PAGAMENTO
2.1. O valor total da locação será de ${fmt(d.total_value)}.${gasText(d)}
2.2. Para confirmação da reserva da data, o LOCATÁRIO pagará, no ato da assinatura deste contrato, o valor de ${fmt(depositValue)}, correspondente a ${d.deposit_percent}% do valor total da locação, a título de sinal, princípio de pagamento e garantia de reserva da data.
2.3. O valor restante, correspondente a ${fmt(remainingValue)}, deverá ser pago até 7 dias antes da data do evento.
2.4. O pagamento poderá ser realizado via Pix, depósito bancário ou outro meio previamente acordado entre as partes.
2.5. O sinal pago para reserva da data não será devolvido em nenhuma hipótese de cancelamento, desistência, arrependimento ou impossibilidade do LOCATÁRIO, independentemente da antecedência do cancelamento.
2.6. O sinal tem como finalidade garantir a reserva exclusiva da data contratada, impedindo o LOCADOR de disponibilizar o espaço a terceiros para o mesmo período.
2.7. Em caso de cancelamento pelo LOCATÁRIO, o valor pago a título de sinal poderá ser utilizado exclusivamente como crédito para remarcação da data, conforme as regras previstas na Cláusula 3 deste contrato.
2.8. O não pagamento do valor restante no prazo previsto na cláusula 2.3 caracteriza desistência do LOCATÁRIO, autorizando o cancelamento automático da reserva, com retenção do sinal e liberação da data para terceiros, independentemente de notificação prévia.

CLÁUSULA 3 – DO CANCELAMENTO, DESISTÊNCIA E REMARCAÇÃO
3.1. Em caso de cancelamento, desistência ou arrependimento por parte do LOCATÁRIO, o valor pago a título de sinal não será devolvido, servindo exclusivamente como crédito para uma única remarcação do evento, desde que respeitadas as condições deste contrato.
3.2. O LOCATÁRIO poderá solicitar a remarcação ou o cancelamento do evento com antecedência mínima de 3 (três) meses da data originalmente contratada. Solicitações feitas com prazo inferior não darão direito à devolução do sinal nem à remarcação.
3.3. A remarcação estará sujeita à disponibilidade da agenda do LOCADOR e deverá ocorrer dentro do prazo máximo de 6 meses a contar da data originalmente contratada.
3.4. A nova data deverá respeitar a mesma categoria de contratação originalmente acordada. Caso o LOCATÁRIO escolha uma data, horário, pacote ou modalidade com valor superior ao contratado inicialmente, deverá pagar a diferença correspondente.
3.5. Será permitida apenas uma remarcação por contrato. Após a remarcação, em caso de nova desistência, ausência, cancelamento ou impossibilidade do LOCATÁRIO, os valores pagos serão retidos pelo LOCADOR, sem direito a nova remarcação ou restituição.
3.6. Caso o cancelamento ou a alteração de data seja solicitado com prazo inferior a 3 (três) meses da data do evento, não haverá devolução de quaisquer valores pagos, incluindo o sinal, nem obrigação de remarcação por parte do LOCADOR.
3.7. Valores pagos além do sinal poderão ser analisados para crédito em remarcação, abatimento em nova data ou negociação entre as partes, não havendo, contudo, obrigação de devolução do sinal em nenhuma hipótese de cancelamento pelo LOCATÁRIO.
3.8. Somente haverá devolução integral dos valores pagos caso o cancelamento seja realizado pelo LOCADOR, sem culpa do LOCATÁRIO, e sem possibilidade de remarcação em comum acordo entre as partes.
3.9. Em caso de força maior, caso fortuito, fenômenos naturais, determinações de autoridade pública ou situações imprevisíveis que impeçam a realização do evento, as partes deverão buscar, prioritariamente, a remarcação da data, não havendo devolução automática do sinal.

CLÁUSULA 4 – DO HORÁRIO DE USO, MONTAGEM E RETIRADA DE ITENS
4.1. A locação do espaço será realizada na data ${formatDate(d.event_date)}, no horário de ${(d as any).event_time || "a definir"}, devendo o LOCATÁRIO devolver o espaço, as chaves e encerrar todas as atividades dentro do horário contratado.${extraHoursText(d)}
4.2. O horário contratado inclui entrada, organização, decoração, montagem, realização do evento, desmontagem, retirada de pertences, retirada de mobiliários, fornecedores e saída total dos convidados.
4.3. A contratação de mobiliários, decoração, buffet, brinquedos, equipamentos ou qualquer outro fornecedor externo é de responsabilidade exclusiva do LOCATÁRIO.
4.4. O LOCATÁRIO declara estar ciente de que todos os fornecedores contratados por ele deverão realizar a retirada dos itens dentro do horário contratado, salvo autorização expressa e prévia do LOCADOR.
4.5. Caso o LOCATÁRIO ou seus fornecedores não consigam retirar os itens dentro do horário contratado, deverá solicitar autorização prévia ao LOCADOR para retirada em outro horário, estando essa autorização sujeita à disponibilidade do espaço e à cobrança de taxa adicional, se aplicável.
4.6. O LOCADOR não se responsabiliza por impossibilidade de retirada de itens por parte de fornecedores contratados pelo LOCATÁRIO, incluindo ausência de carreto, indisponibilidade de equipe, restrição de horário de terceiros ou qualquer outro fator externo à administração do espaço.
4.7. A permanência de itens, mobiliários ou pertences após o horário contratado sem autorização prévia poderá gerar cobrança adicional de R$ 500,00 ou multa equivalente a 20% do valor total do contrato, sem prejuízo da responsabilidade por eventuais danos ou prejuízos causados ao LOCADOR.
4.8. O uso de som será restrito ao som ambiente já instalado em todo o espaço, sendo proibida a utilização de caixas de som externas, DJs, equipamentos profissionais e bandas, exceto apresentações em formato solo ou dueto, sempre respeitando os limites legais de ruído.
4.9. O LOCATÁRIO é responsável por qualquer multa, notificação ou penalidade aplicada por autoridade pública em razão de ruído, perturbação do sossego ou descumprimento de normas municipais, autorizando o LOCADOR a determinar a redução do som ou o encerramento imediato do evento em caso de intervenção das autoridades, sem direito a reembolso.

CLÁUSULA 5 – DA RESPONSABILIDADE
5.1. O LOCATÁRIO se responsabiliza integralmente por:
• Danos causados ao espaço, mobiliário ou equipamentos;
• Conduta de convidados;
• Cumprimento das normas de segurança.
5.2. Fica expressamente proibido:
• Uso de garrafas de vidro;
• Drogas ilícitas;
• Brigas, excessos ou comportamento ofensivo;
• Fogos, narguilé, cigarro comum ou eletrônico em área interna;
• Prática de esportes ou atividades que ofereçam risco a pessoas ou ao patrimônio;
• Entrada de veículos, motos ou carros de som na área do evento.
5.3. O espaço dispõe de piscina de uso recreativo, SEM serviço de salva-vidas. O LOCATÁRIO é integralmente responsável pela segurança de seus convidados, especialmente crianças e adolescentes, que deverão permanecer sob supervisão constante de um adulto responsável. O LOCADOR não se responsabiliza por acidentes, afogamentos, quedas ou lesões decorrentes do uso da piscina, churrasqueira, área gramada ou demais dependências durante o evento.
5.4. O LOCADOR não se responsabiliza por furtos, perdas, extravios ou danos a objetos, valores, veículos e pertences do LOCATÁRIO, de seus convidados ou de fornecedores, cabendo ao LOCATÁRIO providenciar a segurança do seu próprio evento.
5.5. A superação do número de convidados contratado autoriza o LOCADOR a interromper o evento e/ou cobrar taxa adicional por pessoa excedente, sem direito a reembolso, além da responsabilidade do LOCATÁRIO por danos e ocorrências decorrentes da superlotação.
5.6. O uso da churrasqueira, do fogão industrial e do gás é de responsabilidade do LOCATÁRIO, que deverá observar as normas de segurança, respondendo por danos decorrentes de uso inadequado ou manuseio de fogo.

CLÁUSULA 6 – DA LIMPEZA
6.1. O espaço será entregue limpo e deverá ser devolvido nas mesmas condições.
6.2. A não realização da limpeza implicará cobrança de R$ 250,00.

CLÁUSULA 7 – DAS PENALIDADES
7.1. O descumprimento de qualquer cláusula autoriza:
• Encerramento imediato do evento;
• Aplicação de multa equivalente a 20% do valor total do contrato;
• Cobrança integral de danos apurados.

CLÁUSULA 8 – CASO FORTUITO E FORÇA MAIOR
8.1. Nenhuma das partes será responsabilizada por eventos imprevisíveis ou inevitáveis, como queda de energia, fenômenos naturais ou atos de autoridade pública.

CLÁUSULA 9 – DO FORO
9.1. Fica eleito o foro da Comarca de Ribeirão das Neves – MG, renunciando a qualquer outro, por mais privilegiado que seja.

CLÁUSULA 10 – DISPOSIÇÕES FINAIS
10.1. Este contrato é celebrado em caráter irrevogável e irretratável, obrigando as partes ao cumprimento integral das condições aqui estabelecidas.
10.2. O LOCATÁRIO declara ter lido, compreendido e aceito todas as cláusulas deste contrato, especialmente as condições referentes ao sinal, cancelamento, remarcação, horários de uso e retirada de itens.
10.3. O LOCATÁRIO declara estar ciente de que o sinal pago para reserva da data não possui caráter reembolsável, podendo ser utilizado apenas como crédito para remarcação, conforme as condições previstas neste contrato.
10.4. Qualquer tolerância ou concessão feita pelo LOCADOR será considerada mera liberalidade, não alterando as condições deste contrato nem criando direito adquirido para eventos futuros.
10.5. O evento destina-se exclusivamente à finalidade e ao tipo declarados na contratação, sendo vedada a cobrança de ingressos, a realização de evento aberto ao público, bem como a cessão, sublocação ou transferência deste contrato a terceiros sem autorização expressa e prévia do LOCADOR.
10.6. O LOCATÁRIO declara ser maior de 18 anos, civilmente capaz, e que os dados e documentos apresentados são verdadeiros, responsabilizando-se civil e criminalmente por eventual falsidade.
10.7. Condições climáticas não configuram caso fortuito ou força maior e não geram direito a reembolso ou remarcação, dispondo o espaço de 150m² de área coberta.
10.8. Os dados e documentos fornecidos pelo LOCATÁRIO serão utilizados exclusivamente para a elaboração e execução deste contrato, armazenados com segurança e tratados conforme a Lei nº 13.709/2018 (LGPD), podendo o titular solicitar sua exclusão após o cumprimento das obrigações contratuais.
10.9. As partes reconhecem a validade da assinatura eletrônica deste contrato, nos termos da Medida Provisória nº 2.200-2/2001 e da Lei nº 14.063/2020, com registro de data, hora e endereço IP do signatário.
10.10. O LOCATÁRIO autoriza o LOCADOR a registrar e utilizar imagens gerais do espaço durante o evento para fins de divulgação institucional, preservando a privacidade e não expondo pessoas identificáveis sem o devido consentimento.`;
}

async function loadLogoBase64(): Promise<string> {
  const res = await fetch("/images/logo-lamonie.png");
  const blob = await res.blob();
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.readAsDataURL(blob);
  });
}

async function generateSignedPDF(d: SignatureData, signatureDataUrl: string): Promise<string> {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 20;
  const usableWidth = pageWidth - margin * 2;
  let y = 25;

  const logoBase64 = await loadLogoBase64();
  const addWatermark = () => {
    const logoSize = 100;
    const cx = (pageWidth - logoSize) / 2;
    const cy = (pageHeight - logoSize) / 2;
    doc.saveGraphicsState();
    // @ts-ignore
    doc.setGState(new doc.GState({ opacity: 0.06 }));
    doc.addImage(logoBase64, "PNG", cx, cy, logoSize, logoSize);
    doc.restoreGraphicsState();
  };
  addWatermark();

  const addText = (text: string, opts?: { bold?: boolean; size?: number; center?: boolean; indent?: number }) => {
    const size = opts?.size || 11;
    const style = opts?.bold ? "bold" : "normal";
    doc.setFontSize(size);
    doc.setFont("helvetica", style);
    const x = margin + (opts?.indent || 0);
    const maxWidth = usableWidth - (opts?.indent || 0);
    if (opts?.center) {
      const lines = doc.splitTextToSize(text, maxWidth);
      for (const line of lines) {
        if (y > 275) { doc.addPage(); addWatermark(); y = 20; }
        const lineWidth = doc.getTextWidth(line);
        doc.text(line, (pageWidth - lineWidth) / 2, y);
        y += size * 0.45;
      }
    } else {
      const lines = doc.splitTextToSize(text, maxWidth);
      for (const line of lines) {
        if (y > 275) { doc.addPage(); addWatermark(); y = 20; }
        doc.text(line, x, y);
        y += size * 0.45;
      }
    }
  };
  const addSpace = (h = 4) => { y += h; };
  const checkPage = () => { if (y > 270) { doc.addPage(); addWatermark(); y = 20; } };

  const depositValue = (d.total_value * d.deposit_percent) / 100;
  const remainingValue = d.total_value - depositValue;
  const now = new Date();
  const months = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
  const sigDate = `${now.getDate()} de ${months[now.getMonth()]} de ${now.getFullYear()}`;

  addText("CONTRATO DE LOCAÇÃO DE ESPAÇO PARA EVENTO", { bold: true, size: 14, center: true });
  addSpace(6);
  addText("Pelo presente instrumento particular, as partes abaixo identificadas:");
  addSpace(5);
  addText("LOCADOR:", { bold: true, size: 12 }); addSpace(2);
  addText("Nome: Espaço Lamoniê");
  addText("CNPJ: 69.576.538/0001-45");
  addText("Endereço: Rua Cascadura, nº 380, Botafogo (Justinópolis), Ribeirão das Neves – MG");
  addText("Telefone: (31) 99711-1502");
  addSpace(5);
  addText("LOCATÁRIO:", { bold: true, size: 12 }); addSpace(2);
  addText(`Nome: ${d.client_name}`);
  addText(docLine(d.client_cpf));
  addText(`Endereço: ${d.client_address || "Não informado"}`);
  addText(`Telefone: ${d.client_phone || "Não informado"}`);
  addSpace(5);
  addText("Têm entre si justo e contratado o seguinte:");
  addSpace(5);

  checkPage();
  addText("CLÁUSULA 1 – DO OBJETO", { bold: true, size: 12 }); addSpace(2);
  const dateClausePdf = d.rental_type === "Locação (2 dias)" && d.event_date_end
    ? `na modalidade de Locação de 2 (dois) dias, compreendendo os dias ${formatDate(d.event_date)} e ${formatDate(d.event_date_end)}`
    : `na data ${formatDate(d.event_date)}`;
  addText(`1.1. O presente contrato tem por objeto a locação do espaço físico do Espaço Lamoniê, exclusivamente para realização de evento privado, sem fins lucrativos, ${dateClausePdf}, no horário acordado, com devolução das chaves dentro do horário acordado.`);
  addSpace(5);

  checkPage();
  addText("CLÁUSULA 1.1 – DO HORÁRIO", { bold: true, size: 12 }); addSpace(2);
  addText(`O evento ocorrerá no horário de ${(d as any).event_time || "dia inteiro"}, conforme acordado entre as partes.${extraHoursText(d)}`);
  addSpace(5); addSpace(5);

  checkPage();
  addText("CLÁUSULA 2 – DO VALOR, SINAL E FORMA DE PAGAMENTO", { bold: true, size: 12 }); addSpace(2);
  addText(`2.1. O valor total da locação será de ${fmt(d.total_value)}.${gasText(d)}`);
  addText(`2.2. Para confirmação da reserva da data, o LOCATÁRIO pagará, no ato da assinatura deste contrato, o valor de ${fmt(depositValue)}, correspondente a ${d.deposit_percent}% do valor total da locação, a título de sinal, princípio de pagamento e garantia de reserva da data.`);
  addText(`2.3. O valor restante, correspondente a ${fmt(remainingValue)}, deverá ser pago até 7 dias antes da data do evento.`);
  addText("2.4. O pagamento poderá ser realizado via Pix, depósito bancário ou outro meio previamente acordado entre as partes.");
  addText("2.5. O sinal pago para reserva da data não será devolvido em nenhuma hipótese de cancelamento, desistência, arrependimento ou impossibilidade do LOCATÁRIO, independentemente da antecedência do cancelamento.");
  addText("2.6. O sinal tem como finalidade garantir a reserva exclusiva da data contratada, impedindo o LOCADOR de disponibilizar o espaço a terceiros para o mesmo período.");
  addText("2.7. Em caso de cancelamento pelo LOCATÁRIO, o valor pago a título de sinal poderá ser utilizado exclusivamente como crédito para remarcação da data, conforme as regras previstas na Cláusula 3 deste contrato.");
  addText("2.8. O não pagamento do valor restante no prazo previsto na cláusula 2.3 caracteriza desistência do LOCATÁRIO, autorizando o cancelamento automático da reserva, com retenção do sinal e liberação da data para terceiros, independentemente de notificação prévia.");
  addSpace(5);

  checkPage();
  addText("CLÁUSULA 3 – DO CANCELAMENTO, DESISTÊNCIA E REMARCAÇÃO", { bold: true, size: 12 }); addSpace(2);
  addText("3.1. Em caso de cancelamento, desistência ou arrependimento por parte do LOCATÁRIO, o valor pago a título de sinal não será devolvido, servindo exclusivamente como crédito para uma única remarcação do evento, desde que respeitadas as condições deste contrato.");
  addText("3.2. O LOCATÁRIO poderá solicitar a remarcação ou o cancelamento do evento com antecedência mínima de 3 (três) meses da data originalmente contratada. Solicitações feitas com prazo inferior não darão direito à devolução do sinal nem à remarcação.");
  addText("3.3. A remarcação estará sujeita à disponibilidade da agenda do LOCADOR e deverá ocorrer dentro do prazo máximo de 6 meses a contar da data originalmente contratada.");
  addText("3.4. A nova data deverá respeitar a mesma categoria de contratação originalmente acordada. Caso o LOCATÁRIO escolha uma data, horário, pacote ou modalidade com valor superior ao contratado inicialmente, deverá pagar a diferença correspondente.");
  addText("3.5. Será permitida apenas uma remarcação por contrato. Após a remarcação, em caso de nova desistência, ausência, cancelamento ou impossibilidade do LOCATÁRIO, os valores pagos serão retidos pelo LOCADOR, sem direito a nova remarcação ou restituição.");
  addText("3.6. Caso o cancelamento ou a alteração de data seja solicitado com prazo inferior a 3 (três) meses da data do evento, não haverá devolução de quaisquer valores pagos, incluindo o sinal, nem obrigação de remarcação por parte do LOCADOR.");
  addText("3.7. Valores pagos além do sinal poderão ser analisados para crédito em remarcação, abatimento em nova data ou negociação entre as partes, não havendo, contudo, obrigação de devolução do sinal em nenhuma hipótese de cancelamento pelo LOCATÁRIO.");
  addText("3.8. Somente haverá devolução integral dos valores pagos caso o cancelamento seja realizado pelo LOCADOR, sem culpa do LOCATÁRIO, e sem possibilidade de remarcação em comum acordo entre as partes.");
  addText("3.9. Em caso de força maior, caso fortuito, fenômenos naturais, determinações de autoridade pública ou situações imprevisíveis que impeçam a realização do evento, as partes deverão buscar, prioritariamente, a remarcação da data, não havendo devolução automática do sinal.");
  addSpace(5);

  checkPage();
  addText("CLÁUSULA 4 – DO HORÁRIO DE USO, MONTAGEM E RETIRADA DE ITENS", { bold: true, size: 12 }); addSpace(2);
  addText(`4.1. A locação do espaço será realizada na data ${formatDate(d.event_date)}, no horário de ${(d as any).event_time || "a definir"}, devendo o LOCATÁRIO devolver o espaço, as chaves e encerrar todas as atividades dentro do horário contratado.${extraHoursText(d)}`);
  addText("4.2. O horário contratado inclui entrada, organização, decoração, montagem, realização do evento, desmontagem, retirada de pertences, retirada de mobiliários, fornecedores e saída total dos convidados.");
  addText("4.3. A contratação de mobiliários, decoração, buffet, brinquedos, equipamentos ou qualquer outro fornecedor externo é de responsabilidade exclusiva do LOCATÁRIO.");
  addText("4.4. O LOCATÁRIO declara estar ciente de que todos os fornecedores contratados por ele deverão realizar a retirada dos itens dentro do horário contratado, salvo autorização expressa e prévia do LOCADOR.");
  addText("4.5. Caso o LOCATÁRIO ou seus fornecedores não consigam retirar os itens dentro do horário contratado, deverá solicitar autorização prévia ao LOCADOR para retirada em outro horário, estando essa autorização sujeita à disponibilidade do espaço e à cobrança de taxa adicional, se aplicável.");
  addText("4.6. O LOCADOR não se responsabiliza por impossibilidade de retirada de itens por parte de fornecedores contratados pelo LOCATÁRIO, incluindo ausência de carreto, indisponibilidade de equipe, restrição de horário de terceiros ou qualquer outro fator externo à administração do espaço.");
  addText("4.7. A permanência de itens, mobiliários ou pertences após o horário contratado sem autorização prévia poderá gerar cobrança adicional de R$ 500,00 ou multa equivalente a 20% do valor total do contrato, sem prejuízo da responsabilidade por eventuais danos ou prejuízos causados ao LOCADOR.");
  addText("4.8. O uso de som será restrito ao som ambiente já instalado em todo o espaço, sendo proibida a utilização de caixas de som externas, DJs, equipamentos profissionais e bandas, exceto apresentações em formato solo ou dueto, sempre respeitando os limites legais de ruído.");
  addText("4.9. O LOCATÁRIO é responsável por qualquer multa, notificação ou penalidade aplicada por autoridade pública em razão de ruído, perturbação do sossego ou descumprimento de normas municipais, autorizando o LOCADOR a determinar a redução do som ou o encerramento imediato do evento em caso de intervenção das autoridades, sem direito a reembolso.");
  addSpace(5);

  checkPage();
  addText("CLÁUSULA 5 – DA RESPONSABILIDADE", { bold: true, size: 12 }); addSpace(2);
  addText("5.1. O LOCATÁRIO se responsabiliza integralmente por:");
  addText("• Danos causados ao espaço, mobiliário ou equipamentos;", { indent: 5 });
  addText("• Conduta de convidados;", { indent: 5 });
  addText("• Cumprimento das normas de segurança.", { indent: 5 });
  addText("5.2. Fica expressamente proibido:");
  addText("• Uso de garrafas de vidro;", { indent: 5 });
  addText("• Drogas ilícitas;", { indent: 5 });
  addText("• Brigas, excessos ou comportamento ofensivo;", { indent: 5 });
  addText("• Fogos, narguilé, cigarro comum ou eletrônico em área interna;", { indent: 5 });
  addText("• Prática de esportes ou atividades que ofereçam risco a pessoas ou ao patrimônio;", { indent: 5 });
  addText("• Entrada de veículos, motos ou carros de som na área do evento.", { indent: 5 });
  addText("5.3. O espaço dispõe de piscina de uso recreativo, SEM serviço de salva-vidas. O LOCATÁRIO é integralmente responsável pela segurança de seus convidados, especialmente crianças e adolescentes, que deverão permanecer sob supervisão constante de um adulto responsável. O LOCADOR não se responsabiliza por acidentes, afogamentos, quedas ou lesões decorrentes do uso da piscina, churrasqueira, área gramada ou demais dependências durante o evento.");
  addText("5.4. O LOCADOR não se responsabiliza por furtos, perdas, extravios ou danos a objetos, valores, veículos e pertences do LOCATÁRIO, de seus convidados ou de fornecedores, cabendo ao LOCATÁRIO providenciar a segurança do seu próprio evento.");
  addText("5.5. A superação do número de convidados contratado autoriza o LOCADOR a interromper o evento e/ou cobrar taxa adicional por pessoa excedente, sem direito a reembolso, além da responsabilidade do LOCATÁRIO por danos e ocorrências decorrentes da superlotação.");
  addText("5.6. O uso da churrasqueira, do fogão industrial e do gás é de responsabilidade do LOCATÁRIO, que deverá observar as normas de segurança, respondendo por danos decorrentes de uso inadequado ou manuseio de fogo.");
  addSpace(5);

  checkPage();
  addText("CLÁUSULA 6 – DA LIMPEZA", { bold: true, size: 12 }); addSpace(2);
  addText("6.1. O espaço será entregue limpo e deverá ser devolvido nas mesmas condições.");
  addText("6.2. A não realização da limpeza implicará cobrança de R$ 250,00.");
  addSpace(5);

  checkPage();
  addText("CLÁUSULA 7 – DAS PENALIDADES", { bold: true, size: 12 }); addSpace(2);
  addText("7.1. O descumprimento de qualquer cláusula autoriza:");
  addText("• Encerramento imediato do evento;", { indent: 5 });
  addText("• Aplicação de multa equivalente a 20% do valor total do contrato;", { indent: 5 });
  addText("• Cobrança integral de danos apurados.", { indent: 5 });
  addSpace(5);

  checkPage();
  addText("CLÁUSULA 8 – CASO FORTUITO E FORÇA MAIOR", { bold: true, size: 12 }); addSpace(2);
  addText("8.1. Nenhuma das partes será responsabilizada por eventos imprevisíveis ou inevitáveis, como queda de energia, fenômenos naturais ou atos de autoridade pública.");
  addSpace(5);

  checkPage();
  addText("CLÁUSULA 9 – DO FORO", { bold: true, size: 12 }); addSpace(2);
  addText("9.1. Fica eleito o foro da Comarca de Ribeirão das Neves – MG, renunciando a qualquer outro, por mais privilegiado que seja.");
  addSpace(5);

  checkPage();
  addText("CLÁUSULA 10 – DISPOSIÇÕES FINAIS", { bold: true, size: 12 }); addSpace(2);
  addText("10.1. Este contrato é celebrado em caráter irrevogável e irretratável, obrigando as partes ao cumprimento integral das condições aqui estabelecidas.");
  addText("10.2. O LOCATÁRIO declara ter lido, compreendido e aceito todas as cláusulas deste contrato, especialmente as condições referentes ao sinal, cancelamento, remarcação, horários de uso e retirada de itens.");
  addText("10.3. O LOCATÁRIO declara estar ciente de que o sinal pago para reserva da data não possui caráter reembolsável, podendo ser utilizado apenas como crédito para remarcação, conforme as condições previstas neste contrato.");
  addText("10.4. Qualquer tolerância ou concessão feita pelo LOCADOR será considerada mera liberalidade, não alterando as condições deste contrato nem criando direito adquirido para eventos futuros.");
  addText("10.5. O evento destina-se exclusivamente à finalidade e ao tipo declarados na contratação, sendo vedada a cobrança de ingressos, a realização de evento aberto ao público, bem como a cessão, sublocação ou transferência deste contrato a terceiros sem autorização expressa e prévia do LOCADOR.");
  addText("10.6. O LOCATÁRIO declara ser maior de 18 anos, civilmente capaz, e que os dados e documentos apresentados são verdadeiros, responsabilizando-se civil e criminalmente por eventual falsidade.");
  addText("10.7. Condições climáticas não configuram caso fortuito ou força maior e não geram direito a reembolso ou remarcação, dispondo o espaço de 150m² de área coberta.");
  addText("10.8. Os dados e documentos fornecidos pelo LOCATÁRIO serão utilizados exclusivamente para a elaboração e execução deste contrato, armazenados com segurança e tratados conforme a Lei nº 13.709/2018 (LGPD), podendo o titular solicitar sua exclusão após o cumprimento das obrigações contratuais.");
  addText("10.9. As partes reconhecem a validade da assinatura eletrônica deste contrato, nos termos da Medida Provisória nº 2.200-2/2001 e da Lei nº 14.063/2020, com registro de data, hora e endereço IP do signatário.");
  addText("10.10. O LOCATÁRIO autoriza o LOCADOR a registrar e utilizar imagens gerais do espaço durante o evento para fins de divulgação institucional, preservando a privacidade e não expondo pessoas identificáveis sem o devido consentimento.");
  addSpace(8);

  addText(`Ribeirão das Neves – MG, ${sigDate}.`);
  addSpace(15);

  const sigBlockHeight = 70;
  if (y + sigBlockHeight > pageHeight - margin) { doc.addPage(); addWatermark(); y = 20; }

  try { doc.addImage(signatureDataUrl, "PNG", margin, y, 60, 25); } catch {}
  y += 28;
  doc.setDrawColor(0);
  doc.line(margin, y, margin + 70, y);
  y += 5;
  addText("LOCATÁRIO");
  doc.setFontSize(9);
  doc.setFont("helvetica", "italic");
  doc.setTextColor(100, 100, 100);
  doc.text(`Assinado digitalmente em ${sigDate} às ${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`, margin, y);
  doc.setTextColor(0, 0, 0);
  y += 12;

  doc.line(margin, y, margin + 70, y);
  y += 5;
  addText("LOCADOR – Espaço Lamoniê", { bold: true });
  y += 1;
  doc.setFontSize(9);
  doc.setFont("helvetica", "italic");
  doc.setTextColor(100, 100, 100);
  doc.text(`Assinado digitalmente em ${sigDate}`, margin, y);
  doc.setTextColor(0, 0, 0);

  return doc.output("datauristring");
}

const RULE_ICONS = {
  users: Users,
  clock: Clock,
  sparkles: Sparkles,
  volume: Volume2,
  car: Car,
  paw: PawPrint,
  cigarette: Cigarette,
  palette: Palette,
  calendar: CalendarClock,
};

const cardStyle = {
  background: PL.white,
  border: `1px solid ${PL.border}`,
  borderRadius: "20px",
  overflow: "hidden" as const,
};

export default function SignContract() {
  const [searchParams] = useSearchParams();
  const { slug } = useParams();
  const token = searchParams.get("token");
  const [data, setData] = useState<SignatureData | null>(null);
  const [budgetData, setBudgetData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [signing, setSigning] = useState(false);
  const [signed, setSigned] = useState(false);
  const [error, setError] = useState("");
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isDrawing = useRef(false);
  const lastPos = useRef({ x: 0, y: 0 });

  const visibleRules = normalizeContractRules(data?.contract_rules ?? DEFAULT_CONTRACT_RULES).filter((rule) => rule.active);
  const [checkedRules, setCheckedRules] = useState<boolean[]>(new Array(DEFAULT_CONTRACT_RULES.length).fill(false));
  const allRulesChecked = visibleRules.length > 0 && checkedRules.length === visibleRules.length && checkedRules.every(Boolean);
  const [countdown, setCountdown] = useState<number | null>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [showSignature, setShowSignature] = useState(false);
  const [showPayment, setShowPayment] = useState(false);

  useEffect(() => {
    if (allRulesChecked && countdown === null && !showSignature) {
      setCountdown(5);
      countdownRef.current = setInterval(() => {
        setCountdown(prev => {
          if (prev === null || prev <= 1) {
            if (countdownRef.current) clearInterval(countdownRef.current);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    if (!allRulesChecked) {
      if (countdownRef.current) clearInterval(countdownRef.current);
      setCountdown(null);
    }
    return () => { if (countdownRef.current) clearInterval(countdownRef.current); };
  }, [allRulesChecked, showSignature]);

  useEffect(() => {
    setCheckedRules(new Array(visibleRules.length).fill(false));
  }, [visibleRules.length]);

  const currentStep = signed ? 5 : showPayment ? 4 : showSignature ? 3 : allRulesChecked ? 2 : 1;
  const rulesProgress = visibleRules.length ? (checkedRules.filter(Boolean).length / visibleRules.length) * 20 : 0;
  const stepProgress = signed ? 100 : showPayment ? 80 : showSignature ? 60 : allRulesChecked ? 40 : rulesProgress;

  const FUNC_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/sign-contract`;

  useEffect(() => {
    const queryParam = slug ? `slug=${encodeURIComponent(slug)}` : token ? `token=${token}` : "";
    if (!queryParam) { setError("Link inválido"); setLoading(false); return; }
    fetch(`${FUNC_URL}?${queryParam}`, {
      headers: { Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}` },
    })
      .then((r) => r.json())
      .then(async (d) => {
        if (d.error) { setError(d.error); }
        else {
          if (d.budget_id && !d.contract_id) { setBudgetData(d); }
          else { setData(d); }
          if (d.status === "signed") setSigned(true);
        }
      })
      .catch(() => setError("Erro ao carregar contrato"))
      .finally(() => setLoading(false));
  }, [token, slug]);

  if (budgetData && !loading) return <SignBudget data={budgetData} />;

  const toggleRule = (index: number) => {
    setCheckedRules(prev => { const next = [...prev]; next[index] = !next[index]; return next; });
  };

  const getCanvasPos = (e: React.MouseEvent | React.TouchEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    if ("touches" in e) {
      const touch = e.touches[0];
      return { x: (touch.clientX - rect.left) * scaleX, y: (touch.clientY - rect.top) * scaleY };
    }
    return { x: (e.clientX - rect.left) * scaleX, y: (e.clientY - rect.top) * scaleY };
  };

  const startDrawing = (e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
    isDrawing.current = true;
    const pos = getCanvasPos(e);
    lastPos.current = pos;
    const ctx = canvasRef.current?.getContext("2d");
    if (ctx) { ctx.beginPath(); ctx.moveTo(pos.x, pos.y); }
  };

  const draw = (e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
    if (!isDrawing.current) return;
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const pos = getCanvasPos(e);
    ctx.strokeStyle = "#1F3D2B";
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(lastPos.current.x, lastPos.current.y);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
    lastPos.current = pos;
  };

  const stopDrawing = () => {
    if (isDrawing.current) {
      isDrawing.current = false;
      const canvas = canvasRef.current;
      if (canvas) setSignatureDataUrl(canvas.toDataURL("image/png"));
    }
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
      setSignatureDataUrl(null);
    }
  };

  const isCanvasEmpty = () => {
    const canvas = canvasRef.current;
    if (!canvas) return true;
    const ctx = canvas.getContext("2d");
    if (!ctx) return true;
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    return !imageData.data.some((channel, i) => i % 4 === 3 && channel !== 0);
  };

  const handleSign = async () => {
    if (!data) return;
    const sigToken = data.token;
    if (!sigToken) { setError("Token de assinatura não encontrado"); return; }
    if (isCanvasEmpty()) { setError("Desenhe sua assinatura/rubrica antes de assinar"); return; }
    setSigning(true);
    setError("");
    try {
      const sigDataUrl = canvasRef.current!.toDataURL("image/png");
      const pdfPromise = generateSignedPDF(data, sigDataUrl);
      setSigning(false);
      if (data.has_existing_payment) {
        setSigned(true);
      } else {
        setShowPayment(true);
      }
      import("@/lib/metaPixel").then(({ trackPixelEvent, generateEventId }) => {
        trackPixelEvent("CompleteRegistration", { content_name: data.event_type }, generateEventId());
      }).catch(() => {});
      pdfPromise.then(async (pdfDataUri) => {
        const rawBase64 = pdfDataUri.split(",")[1];
        try {
          await fetch(FUNC_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}` },
            body: JSON.stringify({ token: sigToken, pdf_base64: rawBase64, user_agent: navigator.userAgent }),
          });
        } catch (e) { console.error("Erro ao salvar assinatura:", e); }
      }).catch((e) => { console.error("Erro ao gerar PDF:", e); });
    } catch {
      setError("Erro ao assinar contrato");
      setSigning(false);
    }
  };

  const depositValue = data ? (Number(data.total_value) * Number(data.deposit_percent)) / 100 : 0;
  const canSign = showSignature && signatureDataUrl && !isCanvasEmpty();

  return (
    <div style={{ minHeight: "100dvh", background: PL.bg, fontFamily: sans }}>
      {/* Brand top bar */}
      <div style={{ height: "3px", background: `linear-gradient(90deg, ${PL.green} 0%, #3A9466 50%, ${PL.green} 100%)` }} />

      {/* Sticky header */}
      <header className="sticky top-0 z-30" style={{ background: "rgba(250,248,244,0.92)", backdropFilter: "blur(12px)", borderBottom: `1px solid ${PL.border}` }}>
        <div className="max-w-2xl mx-auto px-5 py-3.5 flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: "linear-gradient(135deg, #FFFFFF 0%, #EFEAE0 100%)", border: "1px solid rgba(31,77,58,0.12)", boxShadow: "0 2px 8px rgba(31,77,58,0.12)" }}>
            <img src="/images/logo-lamonie.png" alt="Lamoniê" className="h-7 w-7 object-contain" />
          </div>
          <div>
            <p style={{ fontFamily: sans, fontWeight: 600, fontSize: "14px", color: PL.green, lineHeight: 1.1 }}>Espaço Lamoniê</p>
            <p style={{ fontFamily: sans, fontSize: "10px", color: PL.textLight, letterSpacing: "0.06em" }}>Assinatura de Contrato</p>
          </div>
        </div>
      </header>

      <div className="max-w-2xl mx-auto px-5 py-8 pb-12">

        {/* Progress steps */}
        {data && !loading && !error && (
          <div className="mb-6">
            <div className="flex items-center gap-2 mb-3">
              {[
                { n: 1, label: "Leitura" }, { n: 2, label: "Aceite" }, { n: 3, label: "Assinatura" },
                { n: 4, label: "Pagamento" }, { n: 5, label: "Conclusão" },
              ].map((s, i) => (
                <div key={s.n} className="flex items-center flex-1 last:flex-none">
                  <div className="flex flex-col items-center">
                    <div className="h-7 w-7 rounded-full flex items-center justify-center text-xs font-bold transition-all"
                      style={{
                        background: currentStep >= s.n ? PL.green : PL.border,
                        color: currentStep >= s.n ? "white" : PL.textLight,
                        fontFamily: sans,
                      }}>
                      {currentStep > s.n ? "✓" : s.n}
                    </div>
                    <span style={{ fontFamily: sans, fontSize: "9px", color: currentStep >= s.n ? PL.green : PL.textLight, marginTop: "4px", fontWeight: currentStep >= s.n ? 600 : 400 }}
                      className="hidden sm:block">{s.label}</span>
                  </div>
                  {i < 4 && <div className="flex-1 h-px mx-2" style={{ background: currentStep > s.n ? PL.green : PL.border }} />}
                </div>
              ))}
            </div>
            <div className="h-1.5 rounded-full overflow-hidden" style={{ background: PL.border }}>
              <div className="h-full rounded-full transition-all duration-700" style={{ width: `${stepProgress}%`, background: `linear-gradient(90deg, ${PL.green} 0%, ${PL.greenLight} 100%)` }} />
            </div>
          </div>
        )}

        {/* Loading */}
        {loading && (
          <div className="flex flex-col items-center justify-center py-20 gap-4">
            <div className="h-10 w-10 rounded-full border-2 animate-spin" style={{ borderColor: PL.green, borderTopColor: "transparent" }} />
            <p style={{ fontFamily: sans, fontSize: "13px", color: PL.textMuted }}>Carregando contrato…</p>
          </div>
        )}

        {/* Error */}
        {error && !data && !loading && (
          <div className="rounded-3xl p-10 text-center" style={cardStyle}>
            <div className="h-16 w-16 rounded-full flex items-center justify-center mx-auto mb-4" style={{ background: "#FEF2F2" }}>
              <AlertCircle size={28} style={{ color: "#DC2626" }} />
            </div>
            <p style={{ fontFamily: serif, fontSize: "18px", fontWeight: 700, color: PL.text, marginBottom: "8px" }}>Contrato não encontrado</p>
            <p style={{ fontFamily: sans, fontSize: "13px", color: PL.textMuted }}>{error}</p>
          </div>
        )}

        {/* Payment step */}
        {showPayment && !signed && data && (
          <SignContractPayment
            clientName={data.client_name}
            totalValue={Number(data.total_value)}
            depositPercent={Number(data.deposit_percent)}
            contractId={data.contract_id}
            token={data.token}
            userId={data.user_id}
            onComplete={(paymentData) => {
              if (paymentData) {
                fetch(FUNC_URL, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json", Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}` },
                  body: JSON.stringify({ token: data.token, ...paymentData }),
                }).catch(() => {});
              }
              setSigned(true);
            }}
          />
        )}

        {/* Signed state */}
        {signed && data && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ type: "spring", stiffness: 300, damping: 25 }}
            className="rounded-3xl p-10 text-center"
            style={cardStyle}
          >
            <div className="h-20 w-20 rounded-full flex items-center justify-center mx-auto mb-5" style={{ background: "#ECFDF3" }}>
              <CheckCircle size={36} style={{ color: "#16A34A" }} />
            </div>
            <h2 style={{ fontFamily: serif, fontSize: "26px", fontWeight: 700, color: PL.text, marginBottom: "8px" }}>Tudo certo!</h2>
            <p style={{ fontFamily: sans, fontSize: "14px", color: PL.textMuted, marginBottom: "24px" }}>
              {data.has_existing_payment
                ? "Seu contrato foi assinado e o pagamento já consta registrado no CRM."
                : "Seu contrato foi assinado e o pagamento está sendo processado."}
            </p>
            <div className="rounded-2xl p-5 text-left space-y-3 mb-6" style={{ background: PL.bg, border: `1px solid ${PL.border}` }}>
              <DataRow label="Evento" value={data.event_type} />
              <DataRow label="Data" value={
                data.rental_type === "Locação (2 dias)" && data.event_date_end
                  ? `${formatDate(data.event_date)} – ${formatDate(data.event_date_end)}`
                  : formatDate(data.event_date)
              } />
            </div>
            <button
              onClick={() => {
                const s = data.client_name?.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
                window.location.href = s ? `/contrato/${s}` : `/contrato/acesso?token=${data.token}`;
              }}
              className="h-12 px-6 rounded-2xl font-semibold"
              style={{ background: `linear-gradient(135deg, ${PL.green} 0%, ${PL.greenLight} 100%)`, color: "white", fontFamily: sans, fontSize: "14px", border: "none", cursor: "pointer" }}
            >
              Acessar meu contrato
            </button>
          </motion.div>
        )}

        {/* Main flow */}
        {data && !signed && !showPayment && !loading && (
          <div className="space-y-5">
            <ReservationCountdown
              reservedUntil={data.reserved_until}
              isGuaranteed={data.status === "signed"}
              onExpired={() => setError("O prazo de 24 horas para assinatura expirou. A reserva foi liberada.")}
            />

            {(() => {
              const isExpired = data.reserved_until && new Date(data.reserved_until).getTime() < Date.now();
              if (isExpired) return (
                <div className="rounded-2xl p-8 text-center" style={{ background: "#FEF2F2", border: "1px solid #DC262622" }}>
                  <AlertTriangle size={28} style={{ color: "#DC2626", margin: "0 auto 12px" }} />
                  <p style={{ fontFamily: serif, fontSize: "18px", fontWeight: 700, color: "#DC2626" }}>Prazo expirado</p>
                  <p style={{ fontFamily: sans, fontSize: "13px", color: "#7F1D1D", marginTop: "6px" }}>O prazo de 24 horas para assinatura expirou. A data pode ter sido liberada. Entre em contato com o Espaço Lamoniê.</p>
                </div>
              );
              return null;
            })()}

            {!(data.reserved_until && new Date(data.reserved_until).getTime() < Date.now()) && (<>

              {/* Contract summary */}
              <div style={cardStyle}>
                <div className="flex items-center gap-2 px-5 py-3" style={{ background: `${PL.green}0a`, borderBottom: `1px solid ${PL.border}` }}>
                  <FileText size={15} style={{ color: PL.green }} />
                  <span style={{ fontFamily: sans, fontSize: "13px", fontWeight: 600, color: PL.green }}>Contrato de Locação — Espaço Lamoniê</span>
                </div>
                <div className="p-5 space-y-2.5">
                  <DataRow label="Cliente" value={data.client_name} />
                  {data.client_cpf && <DataRow label={docLabel(data.client_cpf)} value={formatDoc(data.client_cpf)} />}
                  <DataRow label="Evento" value={data.event_type} />
                  <DataRow label="Modalidade" value={data.rental_type || "Locação (1 dia)"} />
                  <DataRow label="Data" value={
                    data.rental_type === "Locação (2 dias)" && data.event_date_end
                      ? `${formatDate(data.event_date)} – ${formatDate(data.event_date_end)}`
                      : formatDate(data.event_date)
                  } />
                  {data.event_time && <DataRow label="Horário" value={data.event_time} />}
                  {extraHoursLabel(data) && (
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                      <span style={{ fontSize: 13, color: PL.textMuted, display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <Clock size={13} /> Hora extra
                      </span>
                      <span style={{
                        fontSize: 12.5, fontWeight: 700, color: "#7A5F17", background: "#FBF3D6",
                        border: "1px solid #E7D28C", borderRadius: 999, padding: "3px 10px", textAlign: "right",
                      }}>
                        {extraHoursLabel(data)}
                      </span>
                    </div>
                  )}
                  <div style={{ borderTop: `1px solid ${PL.border}`, paddingTop: "10px", marginTop: "4px" }} className="space-y-2.5">
                    {Number(data.gas_fee || 0) > 0 && (
                      <DataRow label="Gás do fogão industrial" value={`incluído · ${fmt(Number(data.gas_fee))}`} />
                    )}
                    <DataRow label="Valor total" value={fmt(data.total_value)} bold />
                    <DataRow label={`Sinal (${data.deposit_percent}%)`} value={fmt(depositValue)} />
                    <DataRow label="Restante" value={fmt(Number(data.total_value) - depositValue)} />
                  </div>
                </div>
              </div>

              {/* Rules */}
              <div>
                <h2 style={{ fontFamily: serif, fontSize: "20px", fontWeight: 700, color: PL.text, marginBottom: "16px" }}>Como funciona o Espaço Lamoniê</h2>
                {/* AVISO GRANDE — o que o cliente precisa retirar ao final */}
                <div className="rounded-2xl p-5 mb-4" style={{ background: `linear-gradient(135deg, ${PL.green} 0%, #17402F 100%)`, boxShadow: "0 10px 26px -12px rgba(31,77,58,0.5)" }}>
                  <div className="flex items-start gap-3">
                    <div className="h-11 w-11 rounded-2xl flex items-center justify-center shrink-0" style={{ background: "rgba(255,255,255,0.14)" }}>
                      <Sparkles size={22} style={{ color: PL.gold }} />
                    </div>
                    <div>
                      <h3 style={{ fontFamily: serif, fontSize: "17px", fontWeight: 800, color: "#FFFFFF", marginBottom: "6px", lineHeight: 1.2 }}>
                        Retire o grosso antes de ir embora
                      </h3>
                      <p style={{ fontFamily: sans, fontSize: "13px", color: "#DCEBE2", lineHeight: 1.6 }}>
                        Não precisa fazer faxina. Ao final do evento, retire o grosso: sacos de lixo, plásticos, embalagens, restos de comida e a sujeira visível. A limpeza fina fica por nossa conta.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl p-4 mb-4" style={{ background: "#FEF2F2", border: "1px solid #FCA5A544" }}>
                  <div className="flex items-start gap-3">
                    <div className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0" style={{ background: "#FEE2E2" }}>
                      <AlertTriangle size={17} style={{ color: "#DC2626" }} />
                    </div>
                    <div>
                      <h3 style={{ fontFamily: sans, fontSize: "13px", fontWeight: 800, color: "#991B1B", marginBottom: "4px" }}>Atenção aos itens alugados por terceiros</h3>
                      <p style={{ fontFamily: sans, fontSize: "12px", color: "#7F1D1D", lineHeight: 1.6 }}>
                        Todos os itens alugados por terceiros, como decoração, mobiliário, brinquedos, buffet, equipamentos ou qualquer material externo, devem ser entregues e retirados dentro do horário definido no contrato.
                      </p>
                    </div>
                  </div>
                </div>
                <div className="space-y-3">
                  {visibleRules.map((rule, i) => {
                    const Icon = RULE_ICONS[rule.icon] || Users;
                    return (
                      <div
                        key={i}
                        role="checkbox"
                        aria-checked={checkedRules[i]}
                        tabIndex={0}
                        onClick={() => toggleRule(i)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            toggleRule(i);
                          }
                        }}
                        className="rounded-2xl p-4 transition-all cursor-pointer"
                        style={{
                        background: PL.white,
                        border: `1px solid ${checkedRules[i] ? PL.green + "44" : PL.border}`,
                        boxShadow: checkedRules[i] ? `0 2px 12px rgba(31,77,58,0.08)` : "none",
                      }}>
                        <div className="flex items-start gap-3">
                          <div className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0" style={{ background: `${PL.green}12` }}>
                            <Icon size={17} style={{ color: PL.green }} />
                          </div>
                          <div className="flex-1">
                            <h3 style={{ fontFamily: sans, fontSize: "13px", fontWeight: 700, color: PL.text, marginBottom: "4px" }}>{rule.title}</h3>
                            <p style={{ fontFamily: sans, fontSize: "12px", color: PL.textMuted, lineHeight: 1.6 }}>{rule.description}</p>
                          </div>
                        </div>
                        <label className="flex items-center gap-2 mt-3 ml-12 cursor-pointer">
                          <Checkbox
                            checked={checkedRules[i]}
                            onCheckedChange={() => toggleRule(i)}
                            onClick={(event) => event.stopPropagation()}
                          />
                          <span style={{ fontFamily: sans, fontSize: "12px", color: PL.textMuted }}>Li e concordo com esta regra</span>
                        </label>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Important info */}
              <div className="rounded-2xl p-5" style={{ background: "#FFFAEB", border: "1px solid #FCD34D44" }}>
                <div className="flex items-center gap-2 mb-3">
                  <div className="h-8 w-8 rounded-lg flex items-center justify-center" style={{ background: "#FEF3C7" }}>
                    <Info size={15} style={{ color: "#B45309" }} />
                  </div>
                  <h3 style={{ fontFamily: sans, fontSize: "13px", fontWeight: 700, color: "#92400E" }}>Informações Importantes</h3>
                </div>
                <ul className="space-y-2">
                  {[
                    `O sinal (${data.deposit_percent}%) garante a reserva da data e não é reembolsável, salvo condições previstas em contrato`,
                    "Cancelamentos devem ser comunicados com no mínimo 3 meses de antecedência",
                    "O contratante é responsável por quaisquer danos causados ao espaço",
                    "Taxa de limpeza: R$ 250,00 se o local não for devolvido conforme entregue",
                  ].map((item, i) => (
                    <li key={i} className="flex items-start gap-2" style={{ fontFamily: sans, fontSize: "12px", color: "#78350F" }}>
                      <span style={{ color: "#B45309", marginTop: "2px" }}>•</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Continue / Signature */}
              {!showSignature ? (
                <div className="text-center">
                  {allRulesChecked && countdown !== null && countdown > 0 && (
                    <div className="mb-4 p-4 rounded-2xl" style={{ background: `${PL.green}09`, border: `1px solid ${PL.green}22` }}>
                      <p style={{ fontFamily: sans, fontSize: "13px", fontWeight: 600, color: PL.text, marginBottom: "6px" }}>Aguarde alguns segundos para prosseguir…</p>
                      <p style={{ fontFamily: serif, fontSize: "36px", fontWeight: 700, color: PL.green }}>{countdown}</p>
                    </div>
                  )}
                  <button
                    onClick={() => setShowSignature(true)}
                    disabled={!allRulesChecked || (countdown !== null && countdown > 0)}
                    className="w-full h-12 rounded-2xl font-semibold"
                    style={{
                      background: (!allRulesChecked || (countdown !== null && countdown > 0)) ? PL.border : `linear-gradient(135deg, ${PL.green} 0%, ${PL.greenLight} 100%)`,
                      color: (!allRulesChecked || (countdown !== null && countdown > 0)) ? PL.textLight : "white",
                      fontFamily: sans, fontSize: "14px", border: "none",
                      cursor: (!allRulesChecked || (countdown !== null && countdown > 0)) ? "not-allowed" : "pointer",
                    }}
                  >
                    Continuar para assinatura →
                  </button>
                  {!allRulesChecked && (
                    <p style={{ fontFamily: sans, fontSize: "12px", color: PL.textMuted, marginTop: "10px" }}>
                      Marque todas as regras para continuar ({checkedRules.filter(Boolean).length}/{visibleRules.length})
                    </p>
                  )}
                </div>
              ) : (
                <motion.div
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ type: "spring", stiffness: 300, damping: 28 }}
                  style={cardStyle}
                >
                  <div className="p-5">
                    <p style={{ fontFamily: sans, fontSize: "10px", fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: PL.textLight, marginBottom: "14px" }}>
                      Assine abaixo
                    </p>
                    <div className="relative rounded-2xl overflow-hidden" style={{ border: `2px dashed ${PL.green}55`, background: PL.bg }}>
                      <canvas
                        ref={canvasRef}
                        width={600}
                        height={200}
                        className="w-full cursor-crosshair touch-none"
                        style={{ height: "130px" }}
                        onMouseDown={startDrawing}
                        onMouseMove={draw}
                        onMouseUp={stopDrawing}
                        onMouseLeave={stopDrawing}
                        onTouchStart={startDrawing}
                        onTouchMove={draw}
                        onTouchEnd={stopDrawing}
                      />
                      {!signatureDataUrl && (
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none" style={{ color: PL.border, fontFamily: sans, fontSize: "13px" }}>
                          Desenhe sua rubrica aqui
                        </div>
                      )}
                    </div>
                    {signatureDataUrl && (
                      <button onClick={clearCanvas} style={{ fontFamily: sans, fontSize: "12px", color: PL.green, background: "none", border: "none", cursor: "pointer", marginTop: "8px", textDecoration: "underline" }}>
                        Limpar assinatura
                      </button>
                    )}
                  </div>

                  <div className="px-5 pb-5">
                    <div className="rounded-2xl p-4 flex items-start gap-3 mb-4" style={{ background: `${PL.green}09`, border: `1px solid ${PL.green}22` }}>
                      <ShieldCheck size={16} style={{ color: PL.green, flexShrink: 0, marginTop: "1px" }} />
                      <span style={{ fontFamily: sans, fontSize: "12px", color: PL.textMuted, lineHeight: 1.6 }}>
                        Ao assinar, você declara que leu, compreendeu e aceita todas as cláusulas do contrato de locação do Espaço Lamoniê.
                      </span>
                    </div>

                    {error && (
                      <p className="mb-3" style={{ fontFamily: sans, fontSize: "13px", color: "#DC2626", background: "#FEF2F2", padding: "10px 14px", borderRadius: "12px" }}>
                        {error}
                      </p>
                    )}

                    <button
                      onClick={handleSign}
                      disabled={signing || !canSign}
                      className="w-full h-12 rounded-2xl flex items-center justify-center gap-2 font-semibold"
                      style={{
                        background: (signing || !canSign) ? PL.border : `linear-gradient(135deg, ${PL.green} 0%, ${PL.greenLight} 100%)`,
                        color: (signing || !canSign) ? PL.textLight : "white",
                        fontFamily: sans, fontSize: "14px", border: "none",
                        cursor: (signing || !canSign) ? "not-allowed" : "pointer",
                      }}
                    >
                      {signing ? (
                        <><Loader2 size={16} className="animate-spin" /> Assinando…</>
                      ) : (
                        <><CheckCircle size={16} /> Assinar contrato</>
                      )}
                    </button>
                    {!canSign && !signing && (
                      <p style={{ fontFamily: sans, fontSize: "12px", color: PL.textLight, textAlign: "center", marginTop: "10px" }}>
                        Desenhe sua rubrica acima para continuar
                      </p>
                    )}
                  </div>
                </motion.div>
              )}
            </>)}
          </div>
        )}

        <p style={{ fontFamily: sans, fontSize: "11px", color: PL.textLight, textAlign: "center", marginTop: "32px", letterSpacing: "0.04em" }}>
          Espaço Lamoniê · Rua Cascadura, 380 · Ribeirão das Neves – MG
        </p>
      </div>
    </div>
  );
}

function DataRow({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className="flex justify-between" style={{ fontFamily: sans, fontSize: "13px" }}>
      <span style={{ color: PL.textMuted }}>{label}</span>
      <span style={{ fontWeight: bold ? 700 : 600, color: PL.text }}>{value}</span>
    </div>
  );
}
