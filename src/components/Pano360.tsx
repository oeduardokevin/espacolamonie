import { useEffect, useRef } from "react";

// Carrega o Pannellum (visualizador de panorama equirretangular) via CDN, uma vez.
let loadPromise: Promise<void> | null = null;
function loadPannellum(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject();
  if ((window as any).pannellum) return Promise.resolve();
  if (loadPromise) return loadPromise;
  loadPromise = new Promise((resolve, reject) => {
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "https://cdnjs.cloudflare.com/ajax/libs/pannellum/2.5.6/pannellum.css";
    document.head.appendChild(css);
    const s = document.createElement("script");
    s.src = "https://cdnjs.cloudflare.com/ajax/libs/pannellum/2.5.6/pannellum.js";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("pannellum load failed"));
    document.body.appendChild(s);
  });
  return loadPromise;
}

/** Visualizador de foto 360° (arraste para olhar em volta). */
export default function Pano360({ src, autoRotate = true }: { src: string; autoRotate?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<any>(null);

  useEffect(() => {
    let cancelled = false;
    loadPannellum()
      .then(() => {
        if (cancelled || !ref.current || !(window as any).pannellum) return;
        viewerRef.current = (window as any).pannellum.viewer(ref.current, {
          type: "equirectangular",
          panorama: src,
          autoLoad: true,
          autoRotate: autoRotate ? -2 : 0,
          autoRotateInactivityDelay: 3000,
          showZoomCtrl: true,
          showFullscreenCtrl: true,
          compass: false,
          hfov: 110,
          minHfov: 50,
          maxHfov: 120,
          friction: 0.15,
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      try { viewerRef.current?.destroy?.(); } catch (_) {}
    };
  }, [src, autoRotate]);

  return <div ref={ref} style={{ width: "100%", height: "100%" }} />;
}
