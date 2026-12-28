import Link from "next/link";

import { LogoCredios } from "@/components/portal-parceiro/cabecalho";

const RODAPE = [
  { href: "/portal-parceiro/duvidas", texto: "Dúvidas frequentes" },
  { href: "/portal-parceiro/termos", texto: "Termos de uso" },
  { href: "/portal-parceiro/privacidade", texto: "Aviso de privacidade" },
];

// Cartão estreito para entrar e criar senha. Página com formulário longo (o
// cadastro) marca um elemento com `data-largo` e ganha largura.
export default function PublicoLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm space-y-6 has-data-largo:max-w-2xl">
        <div className="flex flex-col items-center gap-2">
          <LogoCredios className="h-9" />
          <p className="text-sm text-muted-foreground">Portal de Parceiros</p>
        </div>
        <div className="rounded-xl border bg-card p-6 shadow-sm">{children}</div>
        <nav
          aria-label="Ajuda e documentos"
          className="flex flex-wrap justify-center gap-x-4 text-xs text-muted-foreground"
        >
          {RODAPE.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="inline-flex min-h-11 items-center hover:text-foreground hover:underline"
            >
              {l.texto}
            </Link>
          ))}
        </nav>
      </div>
    </main>
  );
}
