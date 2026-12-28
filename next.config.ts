import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // O gerador de PDF do contrato de parceria lê o logo do disco em runtime
  // (src/lib/portal-parceiro/contrato/pdf.ts). Sem isso o arquivo pode ficar
  // fora do bundle das funções e o contrato sair sem logo (a falha é silenciosa).
  // O mesmo vale pra fontes e logo do PDF da simulação do fundo
  // (src/lib/simulador/fundo-pdf.ts, lidos de assets/fundo).
  // O portal do parceiro (login, senha, assinatura) nunca é exibido dentro de
  // página de outro site — evita clickjacking na assinatura e no login.
  // Idem para a tela que autoriza o conector do Claude (/oauth/consent).
  async headers() {
    return [
      {
        source: "/oauth/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
      },
      {
        source: "/portal-parceiro/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
      },
    ];
  },
  outputFileTracingIncludes: {
    "/*": ["./public/credios-logo.png", "./assets/fundo/*.ttf", "./assets/fundo/*.png", "./assets/audios/*.ogg"],
  },
};

export default nextConfig;
