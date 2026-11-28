import { useState } from "react";
import { Link2, Check, ExternalLink, MessageCircle, QrCode } from "lucide-react";

interface ShareLinkCardProps {
  /** Full URL to share. */
  url: string;
  /** Small heading above the link. */
  title?: string;
  /** Optional message used when sharing via WhatsApp (defaults to the URL). */
  waText?: string;
  className?: string;
}

/**
 * Reusable external-link card: friendly label, copy-with-feedback,
 * open, WhatsApp share, and an expandable QR code.
 */
export default function ShareLinkCard({ url, title = "Link de compartilhamento", waText, className = "" }: ShareLinkCardProps) {
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  const waShare = `https://wa.me/?text=${encodeURIComponent(waText || url)}`;
  const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=180x180&margin=0&data=${encodeURIComponent(url)}`;

  return (
    <div
      className={`rounded-xl border p-3 ${className}`}
      style={{ background: "var(--fc-bg)", borderColor: "var(--fc-border)" }}
    >
      <div className="flex items-center gap-2 mb-2">
        <Link2 size={14} className="shrink-0" style={{ color: "var(--fc-text-400)" }} />
        <p className="text-xs font-semibold" style={{ color: "var(--fc-text-500)" }}>{title}</p>
      </div>

      <div
        className="flex items-center rounded-lg border px-3 h-9 mb-2.5"
        style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)" }}
      >
        <span className="text-xs truncate" style={{ color: "var(--fc-text-500)" }}>
          {url.replace(/^https?:\/\//, "")}
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          onClick={copy}
          className="inline-flex items-center gap-1.5 rounded-lg px-3 h-9 text-xs font-semibold border transition-colors"
          style={{
            background: copied ? "#ECFDF3" : "var(--fc-surface)",
            borderColor: copied ? "#16A34A" : "var(--fc-border)",
            color: copied ? "#16A34A" : "var(--fc-text-700)",
          }}
        >
          {copied ? <Check size={14} /> : <Link2 size={14} />}
          {copied ? "Copiado" : "Copiar"}
        </button>

        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg px-3 h-9 text-xs font-semibold border transition-colors hover:bg-muted"
          style={{ background: "var(--fc-surface)", borderColor: "var(--fc-border)", color: "var(--fc-text-700)" }}
        >
          <ExternalLink size={14} /> Abrir
        </a>

        <a
          href={waShare}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg px-3 h-9 text-xs font-semibold text-white transition-colors"
          style={{ background: "#22A24D" }}
        >
          <MessageCircle size={14} /> WhatsApp
        </a>

        <button
          onClick={() => setShowQr(v => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg px-3 h-9 text-xs font-semibold border transition-colors hover:bg-muted"
          style={{
            background: showQr ? "var(--fc-primary-lt)" : "var(--fc-surface)",
            borderColor: showQr ? "var(--fc-primary)" : "var(--fc-border)",
            color: showQr ? "var(--fc-primary)" : "var(--fc-text-700)",
          }}
        >
          <QrCode size={14} /> QR
        </button>
      </div>

      {showQr && (
        <div className="flex flex-col items-center mt-3 pt-3 border-t" style={{ borderColor: "var(--fc-border)" }}>
          <img
            src={qrSrc}
            alt="QR code do link"
            width={180}
            height={180}
            className="rounded-lg bg-white p-2"
            loading="lazy"
          />
          <p className="text-[11px] mt-2" style={{ color: "var(--fc-text-400)" }}>Aponte a câmera para abrir o link</p>
        </div>
      )}
    </div>
  );
}
