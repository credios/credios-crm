#!/usr/bin/env node
/**
 * Trava de design do CRM interno (docs/plano-design-ux-crm.md, fase E0/E11).
 *
 * Conta, nas telas e componentes do CRM, os padrões que o plano proíbe:
 * cor fora dos tokens, tamanho de fonte arbitrário, serifa, desfoque etc.
 *
 * Uso:
 *   node scripts/check-design.mjs            # imprime a contagem por regra
 *   node scripts/check-design.mjs --verbose  # lista arquivo:linha de cada ocorrência
 *   node scripts/check-design.mjs --strict   # sai com código 1 se houver qualquer ocorrência
 *
 * Fica fora do escopo: portais (parceiro, cliente), agenda pública, login,
 * rota de impressão e o PDF da proposta — têm fase própria (F10 do plano).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const ROOT = process.cwd();
const VERBOSE = process.argv.includes("--verbose");
const STRICT = process.argv.includes("--strict");

/** Pastas varridas. */
const INCLUDE = [
  "src/app/(app)",
  "src/components/atividades",
  "src/components/audit",
  "src/components/configuracoes",
  "src/components/consultores",
  "src/components/leads",
  "src/components/leads-novos",
  "src/components/minha-mesa",
  "src/components/negociacoes",
  "src/components/parceiros",
  "src/components/relatorios",
  "src/components/shared",
  "src/components/ui",
];

/** Arquivos que não entram (PDF/impressão ou fora do CRM interno). */
const EXCLUDE = [
  "src/components/leads/proposta-faixa-pdf.tsx",
  "src/components/leads/proposta-renderer.tsx",
];

const COR_CRUA =
  /\b(?:bg|text|border|ring|from|to|via|fill|stroke|outline|divide|decoration|accent|shadow)-(?:red|rose|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|indigo|violet|purple|fuchsia|pink|slate|gray|zinc|neutral|stone)-\d{2,3}\b/g;

/** Regra → expressão. Cada ocorrência vira uma linha em --verbose. */
const REGRAS = [
  ["tamanho de fonte arbitrário (text-[Npx])", /\btext-\[\d+(?:\.\d+)?px\]/g],
  ["espaçamento de letra arbitrário (tracking-[…])", /\btracking-\[[^\]]+\]/g],
  ["serifa (font-serif)", /\bfont-serif\b/g],
  ["família display (font-display)", /\bfont-display\b/g],
  ["família outfit (font-outfit)", /\bfont-outfit\b/g],
  ["família mono (font-mono)", /\bfont-mono\b/g],
  ["cor fora dos tokens", COR_CRUA],
  ["desfoque (backdrop-blur)", /\bbackdrop-blur(?:-[a-z0-9]+)?\b/g],
  ["vidro (surface-frosted|vibrant|ethereal)", /\bsurface-(?:frosted|vibrant|ethereal)\b/g],
  ["brilho dourado (shadow-gold-glow)", /\bshadow-gold-glow\b/g],
  ["gradiente (radial-gradient|bg-gradient)", /\bradial-gradient|\bbg-gradient-to-[a-z]+\b|\bbg-linear-to-[a-z]+\b/g],
  ["barra lateral colorida (border-l-4|border-l-[3px])", /\bborder-l-(?:4|\[3px\])\b/g],
  ["itálico (italic)", /\bitalic\b/g],
  ["animação de entrada (animate-fade-up|stagger)", /\banimate-(?:fade-up|scale-in)\b|\bstagger\b/g],
];

function* arquivos(dir) {
  let nomes;
  try {
    nomes = readdirSync(dir);
  } catch {
    return;
  }
  for (const nome of nomes) {
    const caminho = join(dir, nome);
    const st = statSync(caminho);
    if (st.isDirectory()) yield* arquivos(caminho);
    else if (/\.(tsx|ts|css)$/.test(nome)) yield caminho;
  }
}

const excluidos = new Set(EXCLUDE.map((p) => p.split("/").join(sep)));
const totais = new Map(REGRAS.map(([nome]) => [nome, 0]));
const porArquivo = new Map();
const ocorrencias = [];
let nArquivos = 0;

for (const pasta of INCLUDE) {
  for (const arquivo of arquivos(join(ROOT, pasta))) {
    const rel = relative(ROOT, arquivo);
    if (excluidos.has(rel)) continue;
    nArquivos++;
    const linhas = readFileSync(arquivo, "utf8").split("\n");
    linhas.forEach((linha, i) => {
      for (const [nome, re] of REGRAS) {
        re.lastIndex = 0;
        const achados = linha.match(re);
        if (!achados) continue;
        totais.set(nome, totais.get(nome) + achados.length);
        porArquivo.set(rel, (porArquivo.get(rel) ?? 0) + achados.length);
        if (VERBOSE) ocorrencias.push(`${rel}:${i + 1}  [${nome}]  ${achados.join(" ")}`);
      }
    });
  }
}

const soma = [...totais.values()].reduce((a, b) => a + b, 0);
console.log(`check-design — ${nArquivos} arquivos varridos\n`);
for (const [nome, n] of totais) console.log(`${String(n).padStart(6)}  ${nome}`);
console.log(`${String(soma).padStart(6)}  TOTAL`);

if (VERBOSE) {
  console.log("\nOcorrências:");
  for (const o of ocorrencias) console.log(" ", o);
} else {
  const top = [...porArquivo.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  if (top.length) {
    console.log("\nArquivos com mais ocorrências:");
    for (const [arq, n] of top) console.log(`${String(n).padStart(6)}  ${arq}`);
  }
}

if (STRICT && soma > 0) {
  console.error("\ncheck-design: há padrões proibidos pelo plano de design.");
  process.exit(1);
}
