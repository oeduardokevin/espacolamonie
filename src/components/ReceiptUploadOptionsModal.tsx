import { useRef } from "react";
import { Camera, FileText, Image, Loader2, Upload } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp,image/heic,image/heif,image/*";
const DOCUMENT_ACCEPT = `${IMAGE_ACCEPT},application/pdf,.pdf`;

interface ReceiptUploadOptionsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  uploading?: boolean;
  onFileSelected: (file: File) => void;
}

export default function ReceiptUploadOptionsModal({
  open,
  onOpenChange,
  uploading = false,
  onFileSelected,
}: ReceiptUploadOptionsModalProps) {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const documentInputRef = useRef<HTMLInputElement>(null);

  const selectFile = (file?: File) => {
    if (!file) return;
    onOpenChange(false);
    onFileSelected(file);
  };

  const resetAndOpen = (input: HTMLInputElement | null) => {
    if (!input || uploading) return;
    input.value = "";
    input.click();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm rounded-3xl p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="h-5 w-5" />
            Enviar comprovante
          </DialogTitle>
          <DialogDescription>
            Escolha como deseja anexar o comprovante do Pix.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3">
          <Button
            type="button"
            variant="outline"
            className="h-auto justify-start gap-3 rounded-2xl p-4 text-left"
            disabled={uploading}
            onClick={() => resetAndOpen(cameraInputRef.current)}
          >
            <Camera className="h-5 w-5 shrink-0" />
            <span>
              <span className="block font-semibold">Tirar foto agora</span>
              <span className="block text-xs text-muted-foreground">Abrir a camera do celular</span>
            </span>
          </Button>

          <Button
            type="button"
            variant="outline"
            className="h-auto justify-start gap-3 rounded-2xl p-4 text-left"
            disabled={uploading}
            onClick={() => resetAndOpen(galleryInputRef.current)}
          >
            <Image className="h-5 w-5 shrink-0" />
            <span>
              <span className="block font-semibold">Escolher foto da galeria</span>
              <span className="block text-xs text-muted-foreground">Selecionar imagem salva no aparelho</span>
            </span>
          </Button>

          <Button
            type="button"
            variant="outline"
            className="h-auto justify-start gap-3 rounded-2xl p-4 text-left"
            disabled={uploading}
            onClick={() => resetAndOpen(documentInputRef.current)}
          >
            <FileText className="h-5 w-5 shrink-0" />
            <span>
              <span className="block font-semibold">Escolher documento</span>
              <span className="block text-xs text-muted-foreground">Anexar PDF ou imagem da pasta de arquivos</span>
            </span>
          </Button>
        </div>

        {uploading && (
          <div className="flex items-center justify-center gap-2 rounded-2xl bg-muted p-3 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Enviando comprovante...
          </div>
        )}

        <input
          ref={cameraInputRef}
          type="file"
          accept={IMAGE_ACCEPT}
          capture="environment"
          className="hidden"
          onChange={(e) => selectFile(e.target.files?.[0])}
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept={IMAGE_ACCEPT}
          className="hidden"
          onChange={(e) => selectFile(e.target.files?.[0])}
        />
        <input
          ref={documentInputRef}
          type="file"
          accept={DOCUMENT_ACCEPT}
          className="hidden"
          onChange={(e) => selectFile(e.target.files?.[0])}
        />
      </DialogContent>
    </Dialog>
  );
}
