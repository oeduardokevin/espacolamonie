import { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { ClipboardCheck, FileText, LayoutDashboard, Menu, Users } from "lucide-react";

const MORE_PATHS = [
  "/admin/hoje", "/admin/agenda", "/admin/budgets", "/admin/financial",
  "/admin/marketing", "/admin/cupons", "/admin/influencers", "/admin/reports", "/admin/settings",
];

type Item = { key: string; label: string; icon: typeof Users; to?: string; isMore?: boolean; match: (p: string) => boolean };

// Apenas as 4 abas principais recebem a gota deslizante.
const MAIN: Item[] = [
  { key: "home", label: "Início", icon: LayoutDashboard, to: "/admin", match: (p) => p === "/admin" },
  { key: "clients", label: "Clientes", icon: Users, to: "/admin/clients", match: (p) => p.startsWith("/admin/clients") },
  { key: "contracts", label: "Contratos", icon: FileText, to: "/admin/contracts", match: (p) => p.startsWith("/admin/contracts") },
  { key: "visits", label: "Visitas", icon: ClipboardCheck, to: "/admin/visits", match: (p) => p.startsWith("/admin/visits") },
];
const MORE: Item = { key: "more", label: "Mais", icon: Menu, isMore: true, match: (p) => MORE_PATHS.some((mp) => p.startsWith(mp)) };
const items: Item[] = [...MAIN, MORE];

export default function MobileBottomNav({ onOpenMenu }: { onOpenMenu?: () => void }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();

  // Índice da aba PRINCIPAL ativa (0..3), ou -1 quando estamos numa tela do "Mais".
  const mainIndex = MAIN.findIndex((it) => it.match(pathname));
  const onMore = MORE.match(pathname);
  const showGlass = mainIndex >= 0;

  // Lembra a última aba principal para a gota reaparecer no lugar certo.
  const [lastMain, setLastMain] = useState(0);
  useEffect(() => { if (mainIndex >= 0) setLastMain(mainIndex); }, [mainIndex]);

  const n = items.length;

  return (
    <nav className="mbn md:hidden" aria-label="Navegação principal">
      <style>{CSS}</style>
      {/* gota deslizante — só nas abas principais; some nas telas do "Mais" */}
      <span
        className={`mbn-glass ${showGlass ? "" : "hide"}`}
        style={{ width: `calc((100% - 16px) / ${n})`, left: `calc(8px + ${lastMain} * (100% - 16px) / ${n})` }}
      >
        <span key={lastMain} className="mbn-blob" />
      </span>

      {items.map((it) => {
        const active = it.isMore ? onMore : it.match(pathname);
        const Icon = it.icon;
        const onClick = () => (it.isMore ? onOpenMenu?.() : it.to && navigate(it.to));
        return (
          <button key={it.key} type="button" onClick={onClick} className={`mbn-item ${active ? "on" : ""}`} aria-current={active ? "page" : undefined}>
            <span className="mbn-ic"><Icon size={22} strokeWidth={active ? 2.3 : 1.8} />{it.isMore && <span className="mbn-dot" />}</span>
            <span className="mbn-lb">{it.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

const CSS = `
.mbn{
  position:fixed; left:50%; transform:translateX(-50%);
  bottom:calc(12px + var(--safe-bottom));
  width:calc(100% - 24px); max-width:440px;
  display:grid; grid-auto-flow:column; grid-auto-columns:1fr;
  background:color-mix(in srgb, var(--fc-surface, #fff) 62%, transparent);
  -webkit-backdrop-filter:blur(22px) saturate(180%); backdrop-filter:blur(22px) saturate(180%);
  border:1px solid color-mix(in srgb, #ffffff 55%, transparent);
  border-radius:26px; padding:8px;
  box-shadow:0 12px 34px rgba(16,24,40,.18), inset 0 1px 0 rgba(255,255,255,.6);
  z-index:50;
}
.mbn-glass{
  position:absolute; top:6px; height:calc(100% - 12px); z-index:1; pointer-events:none;
  transition:left .5s cubic-bezier(.34,1.4,.5,1), width .42s cubic-bezier(.34,1.4,.5,1), opacity .28s ease, transform .3s ease;
}
.mbn-glass.hide{ opacity:0; transform:scale(.45); }
.mbn-blob{
  position:absolute; inset:0; border-radius:20px;
  background:
    radial-gradient(120% 90% at 50% 0%, rgba(255,255,255,.8), rgba(255,255,255,.2) 60%, transparent 76%),
    linear-gradient(135deg, color-mix(in srgb, hsl(var(--primary)) 30%, rgba(255,255,255,.72)), color-mix(in srgb, hsl(var(--primary)) 13%, rgba(255,255,255,.3)));
  border:1px solid rgba(255,255,255,.65);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.9), inset 0 -3px 8px rgba(255,255,255,.25), 0 6px 16px color-mix(in srgb, hsl(var(--primary)) 28%, transparent);
  animation:mbnSquish .5s cubic-bezier(.34,1.4,.5,1);
}
.mbn-blob::before{
  content:''; position:absolute; top:-5px; left:50%; width:13px; height:13px; transform:translateX(-50%) rotate(45deg);
  background:color-mix(in srgb, hsl(var(--primary)) 24%, rgba(255,255,255,.8));
  border-radius:5px 5px 6px 0; box-shadow:inset 0 1px 0 rgba(255,255,255,.8);
}
@keyframes mbnSquish{0%{transform:scaleX(1) scaleY(1)}35%{transform:scaleX(1.3) scaleY(.84)}65%{transform:scaleX(.94) scaleY(1.06)}100%{transform:scaleX(1) scaleY(1)}}
.mbn-item{
  position:relative; z-index:2; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:2px;
  padding:9px 0; color:var(--fc-text-500,#667085); background:none; border:none; cursor:pointer;
  font-family:var(--font-body); font-size:10.5px; font-weight:700; transition:color .25s;
}
.mbn-item.on{ color:hsl(var(--primary)); }
.mbn-ic{ position:relative; display:grid; place-items:center; transition:transform .35s cubic-bezier(.34,1.56,.64,1); }
.mbn-item.on .mbn-ic{ transform:translateY(-1px) scale(1.16); }
.mbn-dot{ position:absolute; right:-3px; top:-2px; width:7px; height:7px; border-radius:50%; background:var(--fc-yellow,#F79009); box-shadow:0 0 0 2px var(--fc-surface,#fff); }
.mbn-lb{ line-height:1; }
@media (prefers-reduced-motion: reduce){ .mbn-glass{transition:left .12s linear, width .12s linear, opacity .12s linear} .mbn-blob{animation:none} }
`;
