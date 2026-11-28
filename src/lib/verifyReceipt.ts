// Receipt verification utility — calls parse-receipt edge function and validates
// the extracted date/amount against the expected payment values.

export interface ParsedReceipt {
  amount: number | null;
  date: string | null; // YYYY-MM-DD
  time?: string | null;
  payer_name?: string | null;
  receiver_name?: string | null;
  bank?: string | null;
  transaction_type?: string | null;
  description?: string | null;
  transaction_id?: string | null;
}

export type VerifyOutcome =
  | { status: "ok"; receipt: ParsedReceipt; matchedAmount: number }
  | { status: "mismatch"; receipt: ParsedReceipt; reason: string }
  | { status: "fraud"; receipt: ParsedReceipt; reason: string }
  | { status: "unreadable"; reason: string };

const SP_TZ = "America/Sao_Paulo";

function todayInSaoPaulo(): string {
  // Returns YYYY-MM-DD for current date in São Paulo timezone
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: SP_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return fmt.format(new Date()); // en-CA -> YYYY-MM-DD
}

function diffDays(dateA: string, dateB: string): number {
  const a = new Date(`${dateA}T00:00:00Z`).getTime();
  const b = new Date(`${dateB}T00:00:00Z`).getTime();
  return Math.round((a - b) / (1000 * 60 * 60 * 24));
}

async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(",")[1]);
    reader.onerror = () => reject(new Error("Erro ao ler arquivo"));
    reader.readAsDataURL(file);
  });
}

export interface VerifyOptions {
  // Expected amounts: receipt must match ONE of these (within tolerance)
  expectedAmounts: number[];
  // Tolerance in BRL (default R$ 0.50)
  amountTolerance?: number;
}

export async function verifyReceipt(file: File, opts: VerifyOptions): Promise<VerifyOutcome> {
  const tolerance = opts.amountTolerance ?? 0.5;

  let base64: string;
  try {
    base64 = await fileToBase64(file);
  } catch {
    return { status: "unreadable", reason: "Não foi possível ler o arquivo enviado." };
  }

  const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/parse-receipt`;
  let parsed: ParsedReceipt | null = null;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
      },
      body: JSON.stringify({
        image_base64: base64,
        mime_type: file.type || "image/jpeg",
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      return {
        status: "unreadable",
        reason: json?.error || "Não foi possível ler o comprovante.",
      };
    }
    parsed = json.receipt as ParsedReceipt;
  } catch {
    return { status: "unreadable", reason: "Falha ao verificar o comprovante." };
  }

  if (!parsed) {
    return { status: "unreadable", reason: "Comprovante não reconhecido." };
  }

  const today = todayInSaoPaulo();
  const receiptDate = parsed.date || null;
  const receiptAmount = typeof parsed.amount === "number" ? parsed.amount : null;

  // Find matching expected amount
  const matched = opts.expectedAmounts.find(
    (exp) => receiptAmount !== null && Math.abs(receiptAmount - exp) <= tolerance
  );
  const dateOk = receiptDate === today;

  // Fraud detection: clearly stale receipt OR wildly wrong amount
  if (receiptDate) {
    const days = diffDays(today, receiptDate);
    if (days > 7) {
      return {
        status: "fraud",
        receipt: parsed,
        reason: `Comprovante datado de ${receiptDate} (mais de 7 dias atrás).`,
      };
    }
  }
  if (receiptAmount !== null && opts.expectedAmounts.length > 0) {
    const minExpected = Math.min(...opts.expectedAmounts);
    // If receipt amount is less than 50% of the smallest expected value -> fraud
    if (receiptAmount < minExpected * 0.5) {
      return {
        status: "fraud",
        receipt: parsed,
        reason: `Valor do comprovante (R$ ${receiptAmount.toFixed(
          2
        )}) muito inferior ao valor esperado.`,
      };
    }
  }

  if (matched !== undefined && dateOk) {
    return { status: "ok", receipt: parsed, matchedAmount: matched };
  }

  // Mismatch — friendly fallback
  const reasons: string[] = [];
  if (!dateOk) {
    reasons.push(
      receiptDate
        ? `data do comprovante (${receiptDate}) não é a data de hoje (${today})`
        : "não foi possível identificar a data do comprovante"
    );
  }
  if (matched === undefined) {
    reasons.push(
      receiptAmount !== null
        ? `valor do comprovante (R$ ${receiptAmount.toFixed(2)}) não confere com o valor esperado`
        : "não foi possível identificar o valor do comprovante"
    );
  }
  return {
    status: "mismatch",
    receipt: parsed,
    reason: reasons.join(" e ") || "Comprovante não confere.",
  };
}
