import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { default: "Portal de Parceiros | Credios", template: "%s | Parceiros Credios" },
  robots: { index: false, follow: false },
};

// Portal do parceiro: área separada do CRM interno (login e sessão próprios).
export default function PortalParceiroLayout({ children }: { children: React.ReactNode }) {
  // Azul mais fechado que o padrão dos portais: com #4b7be5, link e botão davam
  // 3,99:1 de contraste (o mínimo é 4,5). É o mesmo tom do CRM (5,5:1).
  // Campo e botão com 44 px no celular, para o toque.
  return (
    <div className="min-h-dvh bg-background text-foreground [--control-h:44px] [--primary:#3863cc] sm:[--control-h:36px] dark:[--primary:#6e94ee]">
      {children}
    </div>
  );
}
