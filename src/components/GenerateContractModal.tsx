import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { FileText, Send, CheckCircle, Phone, Download, Link, Sparkles } from "lucide-react";
import { jsPDF } from "jspdf";
import { addDocumentFromBlob, updateContract } from "@/data/store";
import { supabase } from "@/integrations/supabase/client";
import { formatFullAddress } from "@/types";
import { docLine, formatDoc } from "@/lib/document";
import type { Contract, Client } from "@/types";
import {
  applyTemplate,
  buildTemplateVars,
  fetchTemplate,
  generatePDFFromText,
  type TemplateKind,
} from "@/lib/contractTemplate";
import { getAuthUser } from "@/lib/authUser";

interface Props {
  contract: Contract;
  client: Client;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onGenerated: () => void;
  autoGenerate?: boolean;
}

const fmt = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function formatDate(dateStr: string) {
  const d = new Date(dateStr + "T12:00:00");
  return d.toLocaleDateString("pt-BR");
}

function formatDateFull(dateStr: string) {
  const d = new Date(dateStr + "T12:00:00");
  const months = [
    "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
  ];
  return `${d.getDate()} de ${months[d.getMonth()]} de ${d.getFullYear()}`;
}

/** Frase do gás do fogão na cláusula de valor (já somado ao total). */
function gasText(contract: Contract) {
  const fee = Number(contract.gasFee || 0);
  if (fee <= 0) return "";
  return ` Esse valor já inclui a taxa de gás do fogão industrial, de ${fee.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}.`;
}

function extraHoursText(contract: Contract) {
  const hours = contract.extraHours || 0;
  if (!hours) return "";
  return ` Foi contratada hora extra de ${hours} ${hours === 1 ? "hora" : "horas"} no ${contract.extraHoursPosition === "before" ? "início" : "final"} do evento.`;
}

function buildContractText(contract: Contract, client: Client, kind: TemplateKind = "normal"): string {
  const clientAddress = client.addressStreet ? formatFullAddress(client).replace(/\n/g, ", ") : client.address || "Não informado";
  const depositValue = (contract.totalValue * contract.depositPercent) / 100;
  const remainingPercent = 100 - contract.depositPercent;
  const remainingValue = contract.totalValue - depositValue;
  const today = new Date();
  const months = [
    "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
  ];
  const sigDate = `${today.getDate()} de ${months[today.getMonth()]} de ${today.getFullYear()}`;

  const header = `${kind === "day_use" ? "CONTRATO DE LOCAÇÃO DE ESPAÇO PARA DAY USE" : "CONTRATO DE LOCAÇÃO DE ESPAÇO PARA EVENTO"}

Pelo presente instrumento particular, as partes abaixo identificadas:

LOCADOR:
Nome: Espaço Lamoniê
CNPJ: 69.576.538/0001-45
Endereço: Rua Cascadura, nº 380, Botafogo (Justinópolis), Ribeirão das Neves – MG
Telefone: (31) 99711-1502

LOCATÁRIO:
Nome: ${client.name}
${docLine(client.cpf)}
Endereço: ${clientAddress}
Telefone: ${client.phone || "Não informado"}

Têm entre si justo e contratado o seguinte:`;

  const footer = `Ribeirão das Neves – MG, ${sigDate}.


__________________________________
LOCATÁRIO


__________________________________
LOCADOR – Espaço Lamoniê (Assinado digitalmente)`;

  if (kind === "day_use") {
    return `${header}

CLÁUSULA 1 – DO OBJETO
1.1. O presente contrato tem por objeto a locação do espaço físico do Espaço Lamoniê, exclusivamente para realização de Day Use/evento privado, sem fins lucrativos, na data ${formatDate(contract.eventDate)}, pelo período de 12 (doze) horas diurnas, com devolução das chaves dentro do horário escolhido e acordado entre as partes.

CLÁUSULA 1.1 – DO HORÁRIO
1.1.1. O Day Use terá duração total de 12 (doze) horas e deverá ocorrer em uma das opções de horário abaixo, conforme escolha do LOCATÁRIO e disponibilidade do LOCADOR:
( ) 08h às 20h
( ) 09h às 21h
( ) 10h às 22h
( ) 11h às 23h
1.1.2. Horário escolhido: ${contract.eventTime || "a definir"}.${extraHoursText(contract)}
1.1.3. A entrada e a saída deverão respeitar rigorosamente o horário contratado, incluindo organização, retirada de pertences e devolução das chaves.

CLÁUSULA 2 – DO VALOR E FORMA DE PAGAMENTO
2.1. O valor total e fixo da locação para o Day Use é de ${fmt(contract.totalValue)}, válido para até 40 (quarenta) pessoas.
2.2. O pagamento será realizado em parcela única, no valor integral de ${fmt(contract.totalValue)}, no ato da assinatura deste contrato ou até a data acordada entre as partes.
2.3. O pagamento será realizado via Pix ou depósito bancário.
2.4. Após a confirmação do pagamento, a data e o horário escolhidos ficarão reservados para o LOCATÁRIO, conforme disponibilidade do LOCADOR.
2.5. Em caso de desistência ou cancelamento pelo LOCATÁRIO, os valores pagos seguirão as regras previstas na Cláusula 3 deste contrato.
2.6. O valor informado é fixo para a modalidade Day Use e não será reduzido caso o número de convidados seja inferior ao limite contratado.

CLÁUSULA 3 – DO CANCELAMENTO
3.1. Em caso de cancelamento pelo LOCATÁRIO:
• Com até 15 dias de antecedência, será permitido remarcar o Day Use, sujeito à disponibilidade;
• Com prazo inferior a 15 dias, não haverá devolução de valores.
3.2. Em caso de cancelamento pelo LOCADOR por motivo de força maior, todos os valores pagos serão integralmente devolvidos.

CLÁUSULA 4 – DO USO DO ESPAÇO
4.1. O espaço destina-se exclusivamente a eventos privados e Day Use, sendo vedada qualquer atividade comercial, cobrança de ingressos ou divulgação pública.
4.2. A capacidade máxima para esta modalidade de Day Use é de 40 (quarenta) pessoas, sendo o controle de público de responsabilidade do LOCATÁRIO.
4.3. O uso de som será restrito ao som ambiente já instalado em todo o espaço, sendo proibida a utilização de caixas de som externas, DJs, equipamentos profissionais e bandas, exceto apresentações em formato solo ou dueto, sempre respeitando os limites legais de ruído.
4.4. É proibida a permanência no espaço após o horário contratado, salvo autorização expressa do LOCADOR.

CLÁUSULA 5 – DA RESPONSABILIDADE
5.1. O LOCATÁRIO se responsabiliza integralmente por:
• Danos causados ao espaço, mobiliário ou equipamentos;
• Conduta de convidados;
• Cumprimento das normas de segurança.
5.2. Fica expressamente proibido:
• Uso de garrafas de vidro;
• Drogas ilícitas;
• Brigas, excessos ou comportamento ofensivo;
• Fogos, narguilé, cigarro comum ou eletrônico em área interna.

CLÁUSULA 6 – DA LIMPEZA
6.1. O espaço será entregue limpo e deverá ser devolvido nas mesmas condições.
6.2. A não realização da limpeza implicará cobrança de R$ 250,00.

CLÁUSULA 7 – DAS PENALIDADES
7.1. O descumprimento de qualquer cláusula autoriza:
• Encerramento imediato do Day Use/evento;
• Aplicação de multa equivalente a 20% do valor total do contrato;
• Cobrança integral de danos apurados.

CLÁUSULA 8 – CASO FORTUITO E FORÇA MAIOR
8.1. Nenhuma das partes será responsabilizada por eventos imprevisíveis ou inevitáveis, como queda de energia, fenômenos naturais ou atos de autoridade pública.

CLÁUSULA 9 – DO FORO
9.1. Fica eleito o foro da Comarca de Ribeirão das Neves – MG, renunciando a qualquer outro, por mais privilegiado que seja.

CLÁUSULA 10 – DISPOSIÇÕES FINAIS
10.1. Este contrato é celebrado em caráter irrevogável e irretratável.
10.2. As partes declaram ter lido, compreendido e aceito todas as cláusulas.

${footer}`;
  }

  return `${header}

CLÁUSULA 1 – DO OBJETO
1.1. O presente contrato tem por objeto a locação do espaço físico do Espaço Lamoniê, exclusivamente para realização de evento privado, sem fins lucrativos, ${contract.rentalType === "Locação (2 dias)" && contract.eventDateEnd ? `na modalidade de Locação de 2 (dois) dias, compreendendo os dias ${formatDate(contract.eventDate)} e ${formatDate(contract.eventDateEnd)}` : `na data ${formatDate(contract.eventDate)}`}, no horário acordado, com devolução das chaves dentro do horário acordado.

CLÁUSULA 1.1 – DO HORÁRIO
O evento ocorrerá no horário de ${contract.eventTime || "dia inteiro"}, conforme acordado entre as partes.${extraHoursText(contract)}

CLÁUSULA 2 – DO VALOR, SINAL E FORMA DE PAGAMENTO
2.1. O valor total da locação será de ${fmt(contract.totalValue)}.${gasText(contract)}
2.2. Para confirmação da reserva da data, o LOCATÁRIO pagará, no ato da assinatura deste contrato, o valor de ${fmt(depositValue)}, correspondente a ${contract.depositPercent}% do valor total da locação, a título de sinal, princípio de pagamento e garantia de reserva da data.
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
4.1. A locação do espaço será realizada na data ${formatDate(contract.eventDate)}, no horário de ${contract.eventTime || "a definir"}, devendo o LOCATÁRIO devolver o espaço, as chaves e encerrar todas as atividades dentro do horário contratado.${extraHoursText(contract)}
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
10.10. O LOCATÁRIO autoriza o LOCADOR a registrar e utilizar imagens gerais do espaço durante o evento para fins de divulgação institucional, preservando a privacidade e não expondo pessoas identificáveis sem o devido consentimento.

${footer}`;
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

async function generatePDF(contract: Contract, client: Client, kind: TemplateKind = "normal"): Promise<Blob> {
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
    const size = opts?.size || 10;
    const style = opts?.bold ? "bold" : "normal";
    doc.setFontSize(size);
    doc.setFont("helvetica", style);
    const x = margin + (opts?.indent || 0);
    const maxWidth = usableWidth - (opts?.indent || 0);
    if (opts?.center) {
      const lines = doc.splitTextToSize(text, maxWidth);
      for (const line of lines) {
        if (y > 280) { doc.addPage(); addWatermark(); y = 20; }
        const lineWidth = doc.getTextWidth(line);
        doc.text(line, (pageWidth - lineWidth) / 2, y);
        y += size * 0.42;
      }
    } else {
      const lines = doc.splitTextToSize(text, maxWidth);
      for (const line of lines) {
        if (y > 280) { doc.addPage(); addWatermark(); y = 20; }
        doc.text(line, x, y);
        y += size * 0.42;
      }
    }
  };

  const addSpace = (h = 3) => { y += h; };
  const checkPage = () => { if (y > 275) { doc.addPage(); addWatermark(); y = 20; } };

  const depositValue = (contract.totalValue * contract.depositPercent) / 100;
  const remainingPercent = 100 - contract.depositPercent;
  const remainingValue = contract.totalValue - depositValue;
  const today = new Date();
  const months = [
    "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
  ];
  const sigDate = `${today.getDate()} de ${months[today.getMonth()]} de ${today.getFullYear()}`;

  addText(kind === "day_use" ? "CONTRATO DE LOCAÇÃO DE ESPAÇO PARA DAY USE" : "CONTRATO DE LOCAÇÃO DE ESPAÇO PARA EVENTO", { bold: true, size: 13, center: true });
  addSpace(4);
  addText("Pelo presente instrumento particular, as partes abaixo identificadas:");
  addSpace(3);

  addText("LOCADOR:", { bold: true, size: 11 });
  addSpace(1);
  addText("Nome: Espaço Lamoniê");
  addText("CNPJ: 69.576.538/0001-45");
  addText("Endereço: Rua Cascadura, nº 380, Botafogo (Justinópolis), Ribeirão das Neves – MG");
  addText("Telefone: (31) 99711-1502");
  addSpace(3);

  addText("LOCATÁRIO:", { bold: true, size: 11 });
  addSpace(1);
  addText(`Nome: ${client.name}`);
  addText(docLine(client.cpf));
  const clientAddressPdf = client.addressStreet ? formatFullAddress(client).replace(/\n/g, ", ") : client.address || "Não informado";
  addText(`Endereço: ${clientAddressPdf}`);
  addText(`Telefone: ${client.phone || "Não informado"}`);
  addSpace(3);

  addText("Têm entre si justo e contratado o seguinte:");
  addSpace(3);

  if (kind === "day_use") {
    checkPage();
    addText("CLÁUSULA 1 – DO OBJETO", { bold: true, size: 11 });
    addSpace(1);
    addText(`1.1. O presente contrato tem por objeto a locação do espaço físico do Espaço Lamoniê, exclusivamente para realização de Day Use/evento privado, sem fins lucrativos, na data ${formatDate(contract.eventDate)}, pelo período de 12 (doze) horas diurnas, com devolução das chaves dentro do horário escolhido e acordado entre as partes.`);
    addSpace(3);

    checkPage();
    addText("CLÁUSULA 1.1 – DO HORÁRIO", { bold: true, size: 11 });
    addSpace(1);
    addText("1.1.1. O Day Use terá duração total de 12 (doze) horas e deverá ocorrer em uma das opções de horário abaixo, conforme escolha do LOCATÁRIO e disponibilidade do LOCADOR:");
    addText("( ) 08h às 20h", { indent: 5 });
    addText("( ) 09h às 21h", { indent: 5 });
    addText("( ) 10h às 22h", { indent: 5 });
    addText("( ) 11h às 23h", { indent: 5 });
    addText(`1.1.2. Horário escolhido: ${contract.eventTime || "a definir"}.`);
    addText("1.1.3. A entrada e a saída deverão respeitar rigorosamente o horário contratado, incluindo organização, retirada de pertences e devolução das chaves.");
    addSpace(3);

    checkPage();
    addText("CLÁUSULA 2 – DO VALOR E FORMA DE PAGAMENTO", { bold: true, size: 11 });
    addSpace(1);
    addText(`2.1. O valor total e fixo da locação para o Day Use é de ${fmt(contract.totalValue)}, válido para até 40 (quarenta) pessoas.`);
    addText(`2.2. O pagamento será realizado em parcela única, no valor integral de ${fmt(contract.totalValue)}, no ato da assinatura deste contrato ou até a data acordada entre as partes.`);
    addText("2.3. O pagamento será realizado via Pix ou depósito bancário.");
    addText("2.4. Após a confirmação do pagamento, a data e o horário escolhidos ficarão reservados para o LOCATÁRIO, conforme disponibilidade do LOCADOR.");
    addText("2.5. Em caso de desistência ou cancelamento pelo LOCATÁRIO, os valores pagos seguirão as regras previstas na Cláusula 3 deste contrato.");
    addText("2.6. O valor informado é fixo para a modalidade Day Use e não será reduzido caso o número de convidados seja inferior ao limite contratado.");
    addSpace(3);

    checkPage();
    addText("CLÁUSULA 3 – DO CANCELAMENTO", { bold: true, size: 11 });
    addSpace(1);
    addText("3.1. Em caso de cancelamento pelo LOCATÁRIO:");
    addText("• Com até 15 dias de antecedência, será permitido remarcar o Day Use, sujeito à disponibilidade;", { indent: 5 });
    addText("• Com prazo inferior a 15 dias, não haverá devolução de valores.", { indent: 5 });
    addText("3.2. Em caso de cancelamento pelo LOCADOR por motivo de força maior, todos os valores pagos serão integralmente devolvidos.");
    addSpace(3);

    checkPage();
    addText("CLÁUSULA 4 – DO USO DO ESPAÇO", { bold: true, size: 11 });
    addSpace(1);
    addText("4.1. O espaço destina-se exclusivamente a eventos privados e Day Use, sendo vedada qualquer atividade comercial, cobrança de ingressos ou divulgação pública.");
    addText("4.2. A capacidade máxima para esta modalidade de Day Use é de 40 (quarenta) pessoas, sendo o controle de público de responsabilidade do LOCATÁRIO.");
    addText("4.3. O uso de som será restrito ao som ambiente já instalado em todo o espaço, sendo proibida a utilização de caixas de som externas, DJs, equipamentos profissionais e bandas, exceto apresentações em formato solo ou dueto, sempre respeitando os limites legais de ruído.");
    addText("4.4. É proibida a permanência no espaço após o horário contratado, salvo autorização expressa do LOCADOR.");
    addSpace(3);

    checkPage();
    addText("CLÁUSULA 5 – DA RESPONSABILIDADE", { bold: true, size: 11 });
    addSpace(1);
    addText("5.1. O LOCATÁRIO se responsabiliza integralmente por:");
    addText("• Danos causados ao espaço, mobiliário ou equipamentos;", { indent: 5 });
    addText("• Conduta de convidados;", { indent: 5 });
    addText("• Cumprimento das normas de segurança.", { indent: 5 });
    addText("5.2. Fica expressamente proibido:");
    addText("• Uso de garrafas de vidro;", { indent: 5 });
    addText("• Drogas ilícitas;", { indent: 5 });
    addText("• Brigas, excessos ou comportamento ofensivo;", { indent: 5 });
    addText("• Fogos, narguilé, cigarro comum ou eletrônico em área interna.", { indent: 5 });
    addSpace(3);

    checkPage();
    addText("CLÁUSULA 6 – DA LIMPEZA", { bold: true, size: 11 });
    addSpace(1);
    addText("6.1. O espaço será entregue limpo e deverá ser devolvido nas mesmas condições.");
    addText("6.2. A não realização da limpeza implicará cobrança de R$ 250,00.");
    addSpace(3);

    checkPage();
    addText("CLÁUSULA 7 – DAS PENALIDADES", { bold: true, size: 11 });
    addSpace(1);
    addText("7.1. O descumprimento de qualquer cláusula autoriza:");
    addText("• Encerramento imediato do Day Use/evento;", { indent: 5 });
    addText("• Aplicação de multa equivalente a 20% do valor total do contrato;", { indent: 5 });
    addText("• Cobrança integral de danos apurados.", { indent: 5 });
    addSpace(3);

    checkPage();
    addText("CLÁUSULA 8 – CASO FORTUITO E FORÇA MAIOR", { bold: true, size: 11 });
    addSpace(1);
    addText("8.1. Nenhuma das partes será responsabilizada por eventos imprevisíveis ou inevitáveis, como queda de energia, fenômenos naturais ou atos de autoridade pública.");
    addSpace(3);
  } else {
    checkPage();
    addText("CLÁUSULA 1 – DO OBJETO", { bold: true, size: 11 });
    addSpace(1);
    const dateClause = contract.rentalType === "Locação (2 dias)" && contract.eventDateEnd
      ? `na modalidade de Locação de 2 (dois) dias, compreendendo os dias ${formatDate(contract.eventDate)} e ${formatDate(contract.eventDateEnd)}`
      : `na data ${formatDate(contract.eventDate)}`;
    addText(`1.1. O presente contrato tem por objeto a locação do espaço físico do Espaço Lamoniê, exclusivamente para realização de evento privado, sem fins lucrativos, ${dateClause}, no horário acordado, com devolução das chaves dentro do horário acordado.`);
    addSpace(3);

    checkPage();
    addText("CLÁUSULA 1.1 – DO HORÁRIO", { bold: true, size: 11 });
    addSpace(1);
    addText(`O evento ocorrerá no horário de ${contract.eventTime || "dia inteiro"}, conforme acordado entre as partes.`);
    addSpace(3);

    checkPage();
    addText("CLÁUSULA 2 – DO VALOR, SINAL E FORMA DE PAGAMENTO", { bold: true, size: 11 });
    addSpace(1);
    addText(`2.1. O valor total da locação será de ${fmt(contract.totalValue)}.${gasText(contract)}`);
    addText(`2.2. Para confirmação da reserva da data, o LOCATÁRIO pagará, no ato da assinatura deste contrato, o valor de ${fmt(depositValue)}, correspondente a ${contract.depositPercent}% do valor total da locação, a título de sinal, princípio de pagamento e garantia de reserva da data.`);
    addText(`2.3. O valor restante, correspondente a ${fmt(remainingValue)}, deverá ser pago até 7 dias antes da data do evento.`);
    addText("2.4. O pagamento poderá ser realizado via Pix, depósito bancário ou outro meio previamente acordado entre as partes.");
    addText("2.5. O sinal pago para reserva da data não será devolvido em nenhuma hipótese de cancelamento, desistência, arrependimento ou impossibilidade do LOCATÁRIO, independentemente da antecedência do cancelamento.");
    addText("2.6. O sinal tem como finalidade garantir a reserva exclusiva da data contratada, impedindo o LOCADOR de disponibilizar o espaço a terceiros para o mesmo período.");
    addText("2.7. Em caso de cancelamento pelo LOCATÁRIO, o valor pago a título de sinal poderá ser utilizado exclusivamente como crédito para remarcação da data, conforme as regras previstas na Cláusula 3 deste contrato.");
    addText("2.8. O não pagamento do valor restante no prazo previsto na cláusula 2.3 caracteriza desistência do LOCATÁRIO, autorizando o cancelamento automático da reserva, com retenção do sinal e liberação da data para terceiros, independentemente de notificação prévia.");
    addSpace(3);

    checkPage();
    addText("CLÁUSULA 3 – DO CANCELAMENTO, DESISTÊNCIA E REMARCAÇÃO", { bold: true, size: 11 });
    addSpace(1);
    addText("3.1. Em caso de cancelamento, desistência ou arrependimento por parte do LOCATÁRIO, o valor pago a título de sinal não será devolvido, servindo exclusivamente como crédito para uma única remarcação do evento, desde que respeitadas as condições deste contrato.");
    addText("3.2. O LOCATÁRIO poderá solicitar a remarcação ou o cancelamento do evento com antecedência mínima de 3 (três) meses da data originalmente contratada. Solicitações feitas com prazo inferior não darão direito à devolução do sinal nem à remarcação.");
    addText("3.3. A remarcação estará sujeita à disponibilidade da agenda do LOCADOR e deverá ocorrer dentro do prazo máximo de 6 meses a contar da data originalmente contratada.");
    addText("3.4. A nova data deverá respeitar a mesma categoria de contratação originalmente acordada. Caso o LOCATÁRIO escolha uma data, horário, pacote ou modalidade com valor superior ao contratado inicialmente, deverá pagar a diferença correspondente.");
    addText("3.5. Será permitida apenas uma remarcação por contrato. Após a remarcação, em caso de nova desistência, ausência, cancelamento ou impossibilidade do LOCATÁRIO, os valores pagos serão retidos pelo LOCADOR, sem direito a nova remarcação ou restituição.");
    addText("3.6. Caso o cancelamento ou a alteração de data seja solicitado com prazo inferior a 3 (três) meses da data do evento, não haverá devolução de quaisquer valores pagos, incluindo o sinal, nem obrigação de remarcação por parte do LOCADOR.");
    addText("3.7. Valores pagos além do sinal poderão ser analisados para crédito em remarcação, abatimento em nova data ou negociação entre as partes, não havendo, contudo, obrigação de devolução do sinal em nenhuma hipótese de cancelamento pelo LOCATÁRIO.");
    addText("3.8. Somente haverá devolução integral dos valores pagos caso o cancelamento seja realizado pelo LOCADOR, sem culpa do LOCATÁRIO, e sem possibilidade de remarcação em comum acordo entre as partes.");
    addText("3.9. Em caso de força maior, caso fortuito, fenômenos naturais, determinações de autoridade pública ou situações imprevisíveis que impeçam a realização do evento, as partes deverão buscar, prioritariamente, a remarcação da data, não havendo devolução automática do sinal.");
    addSpace(3);

    checkPage();
    addText("CLÁUSULA 4 – DO HORÁRIO DE USO, MONTAGEM E RETIRADA DE ITENS", { bold: true, size: 11 });
    addSpace(1);
    addText(`4.1. A locação do espaço será realizada na data ${formatDate(contract.eventDate)}, no horário de ${contract.eventTime || "a definir"}, devendo o LOCATÁRIO devolver o espaço, as chaves e encerrar todas as atividades dentro do horário contratado.`);
    addText("4.2. O horário contratado inclui entrada, organização, decoração, montagem, realização do evento, desmontagem, retirada de pertences, retirada de mobiliários, fornecedores e saída total dos convidados.");
    addText("4.3. A contratação de mobiliários, decoração, buffet, brinquedos, equipamentos ou qualquer outro fornecedor externo é de responsabilidade exclusiva do LOCATÁRIO.");
    addText("4.4. O LOCATÁRIO declara estar ciente de que todos os fornecedores contratados por ele deverão realizar a retirada dos itens dentro do horário contratado, salvo autorização expressa e prévia do LOCADOR.");
    addText("4.5. Caso o LOCATÁRIO ou seus fornecedores não consigam retirar os itens dentro do horário contratado, deverá solicitar autorização prévia ao LOCADOR para retirada em outro horário, estando essa autorização sujeita à disponibilidade do espaço e à cobrança de taxa adicional, se aplicável.");
    addText("4.6. O LOCADOR não se responsabiliza por impossibilidade de retirada de itens por parte de fornecedores contratados pelo LOCATÁRIO, incluindo ausência de carreto, indisponibilidade de equipe, restrição de horário de terceiros ou qualquer outro fator externo à administração do espaço.");
    addText("4.7. A permanência de itens, mobiliários ou pertences após o horário contratado sem autorização prévia poderá gerar cobrança adicional de R$ 500,00 ou multa equivalente a 20% do valor total do contrato, sem prejuízo da responsabilidade por eventuais danos ou prejuízos causados ao LOCADOR.");
    addText("4.8. O uso de som será restrito ao som ambiente já instalado em todo o espaço, sendo proibida a utilização de caixas de som externas, DJs, equipamentos profissionais e bandas, exceto apresentações em formato solo ou dueto, sempre respeitando os limites legais de ruído.");
    addText("4.9. O LOCATÁRIO é responsável por qualquer multa, notificação ou penalidade aplicada por autoridade pública em razão de ruído, perturbação do sossego ou descumprimento de normas municipais, autorizando o LOCADOR a determinar a redução do som ou o encerramento imediato do evento em caso de intervenção das autoridades, sem direito a reembolso.");
    addSpace(3);

    checkPage();
    addText("CLÁUSULA 5 – DA RESPONSABILIDADE", { bold: true, size: 11 });
    addSpace(1);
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
    addSpace(3);

    checkPage();
    addText("CLÁUSULA 6 – DA LIMPEZA", { bold: true, size: 11 });
    addSpace(1);
    addText("6.1. O espaço será entregue limpo e deverá ser devolvido nas mesmas condições.");
    addText("6.2. A não realização da limpeza implicará cobrança de R$ 250,00.");
    addSpace(3);

    checkPage();
    addText("CLÁUSULA 7 – DAS PENALIDADES", { bold: true, size: 11 });
    addSpace(1);
    addText("7.1. O descumprimento de qualquer cláusula autoriza:");
    addText("• Encerramento imediato do evento;", { indent: 5 });
    addText("• Aplicação de multa equivalente a 20% do valor total do contrato;", { indent: 5 });
    addText("• Cobrança integral de danos apurados.", { indent: 5 });
    addSpace(3);

    checkPage();
    addText("CLÁUSULA 8 – CASO FORTUITO E FORÇA MAIOR", { bold: true, size: 11 });
    addSpace(1);
    addText("8.1. Nenhuma das partes será responsabilizada por eventos imprevisíveis ou inevitáveis, como queda de energia, fenômenos naturais ou atos de autoridade pública.");
    addSpace(3);
  }


  checkPage();
  addText("CLÁUSULA 9 – DO FORO", { bold: true, size: 11 });
  addSpace(1);
  addText("9.1. Fica eleito o foro da Comarca de Ribeirão das Neves – MG, renunciando a qualquer outro, por mais privilegiado que seja.");
  addSpace(3);

  checkPage();
  addText("CLÁUSULA 10 – DISPOSIÇÕES FINAIS", { bold: true, size: 11 });
  addSpace(1);
  if (kind === "day_use") {
    addText("10.1. Este contrato é celebrado em caráter irrevogável e irretratável.");
    addText("10.2. As partes declaram ter lido, compreendido e aceito todas as cláusulas.");
  } else {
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
  }
  addSpace(4);

  // === SIGNATURE BLOCK — keep together, avoid page break inside ===
  const signatureBlockHeight = 50; // approximate height needed for date + 2 signatures
  if (y + signatureBlockHeight > pageHeight - 15) {
    doc.addPage(); addWatermark(); y = 20;
  }

  addText(`Ribeirão das Neves – MG, ${sigDate}.`);
  addSpace(8);

  doc.setDrawColor(0);
  doc.line(margin, y, margin + 70, y);
  y += 4;
  addText("LOCATÁRIO");
  addSpace(8);

  doc.line(margin, y, margin + 70, y);
  y += 4;
  addText("LOCADOR – Espaço Lamoniê", { bold: true });

  // Auto-signature for Locador
  doc.setFontSize(9);
  doc.setFont("helvetica", "italic");
  doc.setTextColor(100, 100, 100);
  doc.text(`Assinado digitalmente em ${sigDate} às ${today.getHours().toString().padStart(2, "0")}:${today.getMinutes().toString().padStart(2, "0")}`, margin, y);
  doc.setTextColor(0, 0, 0);

  return doc.output("blob");
}

export default function GenerateContractModal({ contract, client, open, onOpenChange, onGenerated, autoGenerate = false }: Props) {
  const [step, setStep] = useState<"preview" | "generated">("preview");
  const [generating, setGenerating] = useState(false);
  const [phone, setPhone] = useState(client.phone || "");
  const [signingLink, setSigningLink] = useState("");
  const [linkCopied, setLinkCopied] = useState(false);
  const [templateText, setTemplateText] = useState<string | null>(null);
  const [kind, setKind] = useState<TemplateKind>("normal");
  const [templateLoaded, setTemplateLoaded] = useState(false);
  const autoStartedRef = useRef(false);

  const fileName = `Contrato Lamoniê – ${client.name}.pdf`;

  // Detect contract kind + load template on open
  useEffect(() => {
    if (!open) return;
    setTemplateLoaded(false);
    autoStartedRef.current = false;
    setStep("preview");
    setSigningLink("");
    setLinkCopied(false);
    setPhone(client.phone || "");
    (async () => {
      const { data: row } = await supabase
        .from("contracts")
        .select("is_day_use")
        .eq("id", contract.id)
        .maybeSingle();
      const k: TemplateKind = (row as any)?.is_day_use ? "day_use" : "normal";
      setKind(k);
      const t = await fetchTemplate(k);
      setTemplateText(t);
      setTemplateLoaded(true);
    })();
  }, [open, contract.id, client.phone]);

  const usingTemplate = !!templateText;
  const contractText = usingTemplate
    ? applyTemplate(templateText!, buildTemplateVars(contract, client))
    : buildContractText(contract, client, kind);

  const buildUniqueSlug = async () => {
    const baseSlug = client.name
      .toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9\s-]/g, "")
      .trim()
      .replace(/\s+/g, "-") || `contrato-${contract.id.slice(0, 8)}`;

    const { data: existing } = await supabase
      .from("contract_signatures")
      .select("id, contract_id")
      .eq("slug", baseSlug);

    const collides = (existing || []).some((row: any) => row.contract_id !== contract.id);
    return collides ? `${baseSlug}-${contract.id.slice(0, 8)}` : baseSlug;
  };

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const blob = usingTemplate
        ? await generatePDFFromText(contractText)
        : await generatePDF(contract, client, kind);
      const file = new File([blob], fileName, { type: "application/pdf" });

      await addDocumentFromBlob({
        contractId: contract.id,
        name: fileName,
        type: "contrato",
        file,
      });

      await updateContract(contract.id, { status: "awaiting_signature" });

      // Create signing token
      const { data: { user } } = await getAuthUser();
      if (user) {
        const { data: sigData } = await supabase.from("contract_signatures").insert({
          contract_id: contract.id,
          client_name: client.name,
          client_cpf: formatDoc(client.cpf) || null,
          client_phone: client.phone || null,
          client_address: client.addressStreet ? formatFullAddress(client).replace(/\n/g, ", ") : client.address || "",
          event_date: contract.eventDate,
          event_type: contract.eventType,
          total_value: contract.totalValue,
          deposit_percent: contract.depositPercent,
          rental_type: contract.rentalType || "Locação (1 dia)",
          event_date_end: contract.eventDateEnd || null,
          user_id: user.id,
        } as any).select().single();

        if (sigData) {
          const baseUrl = window.location.origin;
          const clientSlug = await buildUniqueSlug();
          
          // Save slug to signature record
          await supabase.from("contract_signatures")
            .update({ slug: clientSlug } as any)
            .eq("id", (sigData as any).id);
          
          setSigningLink(`${baseUrl}/assinar/${clientSlug}`);
        }
      }

      toast.success("Contrato gerado e assinado pelo locador!");
      setStep("generated");
      onGenerated();
    } catch (err: any) {
      toast.error(err.message || "Erro ao gerar contrato");
    } finally {
      setGenerating(false);
    }
  };

  useEffect(() => {
    if (!open || !autoGenerate || !templateLoaded || step !== "preview" || generating || autoStartedRef.current) return;
    autoStartedRef.current = true;
    handleGenerate();
  }, [open, autoGenerate, templateLoaded, step, generating]);

  const handleSendWhatsApp = async () => {
    const cleanPhone = phone.replace(/\D/g, "");
    if (cleanPhone.length < 10) {
      toast.error("Informe um número de telefone válido com DDD");
      return;
    }

    const phoneWithCountry = cleanPhone.startsWith("55") ? cleanPhone : `55${cleanPhone}`;

    // Update sent_at and sent_to_phone
    if (signingLink) {
      const token = new URL(signingLink).searchParams.get("token");
      if (token) {
        await supabase.from("contract_signatures")
          .update({ sent_at: new Date().toISOString(), sent_to_phone: phoneWithCountry } as any)
          .eq("token", token);
      }
    }

    const message = encodeURIComponent(
      `Olá ${client.name}! 😊\n\nSegue o contrato do seu evento no *Espaço Lamoniê* para a data *${formatDate(contract.eventDate)}*.\n\n📄 Assine o contrato em 1 clique:\n${signingLink}\n\nQualquer dúvida, estamos à disposição!`
    );
    window.open(`https://wa.me/${phoneWithCountry}?text=${message}`, "_blank");
    toast.success("WhatsApp aberto com link de assinatura!");
  };

  const handleDownload = async () => {
    try {
      const blob = usingTemplate
        ? await generatePDFFromText(contractText)
        : await generatePDF(contract, client, kind);
      const url = URL.createObjectURL(blob);
      const link = window.document.createElement("a");
      link.href = url;
      link.setAttribute("download", fileName);
      link.style.display = "none";
      window.document.body.appendChild(link);
      setTimeout(() => {
        link.click();
        setTimeout(() => {
          window.document.body.removeChild(link);
          URL.revokeObjectURL(url);
        }, 200);
      }, 0);
      toast.success("Download iniciado!");
    } catch {
      toast.error("Erro ao baixar o contrato");
    }
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(signingLink);
    setLinkCopied(true);
    toast.success("Link copiado!");
    setTimeout(() => setLinkCopied(false), 2000);
  };

  const handleClose = () => {
    setStep("preview");
    setSigningLink("");
    setLinkCopied(false);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-xl flex items-center gap-2">
            <FileText size={18} />
            {step === "preview" ? "Pré-visualização do Contrato" : "Contrato Gerado e Assinado"}
          </DialogTitle>
        </DialogHeader>

        {step === "preview" && autoGenerate && (
          <div className="space-y-4 py-8 text-center">
            <div className="mx-auto h-12 w-12 rounded-full border-2 border-primary border-t-transparent animate-spin" />
            <div>
              <p className="font-semibold">Gerando contrato automaticamente...</p>
              <p className="text-sm text-muted-foreground mt-1">Estou preparando o PDF e o link de assinatura do cliente.</p>
            </div>
          </div>
        )}

        {step === "preview" && !autoGenerate && (
          <div className="space-y-4">
            {usingTemplate && (
              <div className="flex items-center gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-primary">
                <Sparkles size={13} />
                Usando modelo personalizado importado ({kind === "day_use" ? "Day Use" : "Contrato normal"}).
              </div>
            )}
            <div className="rounded-md border border-border/60 bg-muted/10 p-5 max-h-[55vh] overflow-y-auto">
              <pre className="whitespace-pre-wrap text-sm font-sans leading-relaxed text-foreground">
                {contractText}
              </pre>
            </div>
            <div className="flex items-center gap-3 justify-end">
              <Button variant="outline" onClick={handleClose}>
                Cancelar
              </Button>
              <Button onClick={handleGenerate} disabled={generating} className="gap-2">
                <CheckCircle size={15} />
                {generating ? "Gerando..." : "Confirmar e gerar"}
              </Button>
            </div>
          </div>
        )}

        {step === "generated" && (
          <div className="space-y-5">
            <div className="rounded-md border border-success/30 bg-success/5 p-4 text-sm">
              <div className="flex items-center gap-2 text-success font-medium mb-1">
                <CheckCircle size={15} />
                Contrato gerado e assinado pelo Espaço Lamoniê!
              </div>
              <p className="text-muted-foreground text-xs">
                O PDF já está assinado pelo locador. O status foi alterado para <strong>Aguardando Assinatura</strong> do cliente.
              </p>
            </div>

            {/* Signing Link */}
            {signingLink && (
              <div className="rounded-md border border-primary/30 bg-primary/5 p-4 space-y-3">
                <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
                  <Link size={12} /> Link de assinatura do cliente
                </p>
                <div className="flex gap-2">
                  <Input value={signingLink} readOnly className="text-xs font-mono" />
                  <Button variant="outline" size="sm" onClick={handleCopyLink} className="shrink-0">
                    {linkCopied ? "Copiado!" : "Copiar"}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  O cliente pode assinar em 1 clique, sem cadastro ou app.
                </p>
              </div>
            )}

            {/* WhatsApp Send */}
            <div className="rounded-md border border-border/60 bg-muted/20 p-4 space-y-3">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
                <Send size={12} /> Enviar link de assinatura via WhatsApp
              </p>
              <div className="grid gap-2">
                <div>
                  <Label className="text-xs text-muted-foreground">Número de telefone (com DDD)</Label>
                  <div className="flex gap-2 mt-1">
                    <div className="relative flex-1">
                      <Phone size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="(31) 99999-9999"
                        className="pl-9"
                      />
                    </div>
                    <Button onClick={handleSendWhatsApp} className="gap-2" variant="outline">
                      <Send size={14} />
                      Enviar via WhatsApp
                    </Button>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button onClick={handleDownload} variant="outline" className="gap-2">
                <Download size={14} />
                Baixar PDF
              </Button>
              <Button onClick={handleClose}>Fechar</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
