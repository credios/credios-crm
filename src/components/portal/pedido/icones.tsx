import type { ReactNode } from "react";

function Traco({ children, className = "size-5" }: { children: ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={`shrink-0 ${className}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {children}
    </svg>
  );
}

export const Camera = () => (
  <Traco className="size-5.5">
    <path d="M2.5 7.3c0-.9.7-1.6 1.6-1.6h1.7l1-1.7c.2-.3.5-.5.9-.5h4.6c.4 0 .7.2.9.5l1 1.7h1.7c.9 0 1.6.7 1.6 1.6v7.1c0 .9-.7 1.6-1.6 1.6H4.1c-.9 0-1.6-.7-1.6-1.6z" />
    <circle cx="10" cy="10.6" r="2.9" />
  </Traco>
);

export const Pasta = () => (
  <Traco className="size-5.5">
    <path d="M11.3 2.8H6A1.5 1.5 0 0 0 4.5 4.3v11.4A1.5 1.5 0 0 0 6 17.2h8a1.5 1.5 0 0 0 1.5-1.5V7z" />
    <path d="M11.3 2.8V7h4.2M10 14.2V9.8M8 11.6l2-2 2 2" />
  </Traco>
);

export const Abrir = ({ aberto }: { aberto: boolean }) => (
  <Traco className={`size-5 text-charcoal-300 motion-safe:transition-transform motion-safe:duration-200 ${aberto ? "rotate-180" : ""}`}>
    <path d="m5 7.5 5 5 5-5" />
  </Traco>
);

export const Cadeado = () => (
  <Traco className="mt-0.5 size-5">
    <rect x="3.8" y="8.7" width="12.4" height="8.3" rx="1.8" />
    <path d="M6.7 8.7V6.2a3.3 3.3 0 0 1 6.6 0v2.5" />
  </Traco>
);

/** Situação do documento: a mesma marca da página de sempre, um pouco menor. */
export function Marca({ tom, nova }: { tom: "ok" | "atencao" | "erro" | "falta"; nova?: boolean }) {
  if (tom === "ok") {
    return (
      <svg
        viewBox="0 0 28 28"
        className={`size-6.5 shrink-0 ${nova ? "motion-safe:animate-in motion-safe:zoom-in-50 motion-safe:duration-300" : ""}`}
        aria-hidden
      >
        <circle cx="14" cy="14" r="14" className="fill-emerald-800" />
        <path d="m8 14.5 4 4 8-8.5" fill="none" stroke="white" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  const cor = tom === "atencao" ? "stroke-amber-700" : tom === "erro" ? "stroke-red-800" : "stroke-charcoal-200";
  return (
    <svg viewBox="0 0 28 28" className="size-6.5 shrink-0" fill="none" aria-hidden>
      <circle cx="14" cy="14" r="12.75" strokeWidth="2.5" className={cor} />
      {tom !== "falta" && <path d="M14 8v7.5M14 19.6v.1" strokeWidth="2.8" strokeLinecap="round" className={cor} />}
    </svg>
  );
}
