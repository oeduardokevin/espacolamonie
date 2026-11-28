import { AlertTriangle, ShieldAlert, MessageCircle } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

interface Props {
  open: boolean;
  onClose: () => void;
  variant: "mismatch" | "fraud";
  reason: string;
  whatsappNumber: string; // digits only
  contextMessage?: string; // optional extra message text for the WhatsApp link
}

export default function ReceiptVerificationModal({
  open,
  onClose,
  variant,
  reason,
  whatsappNumber,
  contextMessage,
}: Props) {
  const isFraud = variant === "fraud";
  const Icon = isFraud ? ShieldAlert : AlertTriangle;

  const openWhatsApp = () => {
    const msg = contextMessage
      ? contextMessage
      : "Olá! Estou tentando enviar o comprovante do meu pagamento e o sistema não conseguiu validar automaticamente. Pode confirmar manualmente?";
    const url = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(msg)}`;
    window.open(url, "_blank");
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md rounded-3xl">
        <DialogHeader>
          <div
            className={`mx-auto mb-2 h-14 w-14 rounded-full flex items-center justify-center ${
              isFraud ? "bg-destructive/15 text-destructive" : "bg-amber-500/15 text-amber-600"
            }`}
          >
            <Icon className="h-7 w-7" />
          </div>
          <DialogTitle className="text-center">
            {isFraud ? "Comprovante recusado" : "Não conseguimos validar o comprovante"}
          </DialogTitle>
          <DialogDescription className="text-center">
            {isFraud
              ? "Identificamos inconsistências graves no comprovante enviado. Por segurança, o envio foi bloqueado."
              : "Os dados do comprovante não conferem com o valor ou a data esperada."}
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-2xl border bg-muted/30 p-4 text-sm text-foreground/90">
          <p className="font-medium mb-1">Motivo:</p>
          <p className="text-muted-foreground">{reason}</p>
        </div>

        {isFraud ? (
          <div className="text-xs text-muted-foreground text-center">
            Se você acredita que isso é um engano, entre em contato direto pelo nosso atendimento.
          </div>
        ) : (
          <div className="text-xs text-muted-foreground text-center">
            Envie o comprovante diretamente pelo nosso WhatsApp para validação manual.
          </div>
        )}

        <div className="flex flex-col gap-2">
          {!isFraud && (
            <Button onClick={openWhatsApp} className="w-full gap-2 rounded-2xl h-12">
              <MessageCircle className="h-4 w-4" />
              Enviar pelo WhatsApp
            </Button>
          )}
          <Button variant="outline" onClick={onClose} className="w-full rounded-2xl h-12">
            {isFraud ? "Entendi" : "Tentar novamente"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
