// Clientes inventados conversam com o atendimento de verdade (código e modelo de
// produção), e um revisor aponta o que soou robótico. Nada sai para ninguém:
// WhatsApp, e-mail e banco são de mentira (mundo.ts, banco.mjs).
//
//   cd scripts/simulador && npm install
//   ANTHROPIC_PROFILE=<perfil do ant> node rodar.mjs <nome da rodada> [id,id | consultor | heloisa]
//   node rodar.mjs comparar <rodada antiga> <rodada nova>
//
// Uma rodada inteira custa alguns dólares. Os resultados ficam em rodadas/<nome>.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raiz = path.resolve(aqui, "../..");
const [nome, a, b] = process.argv.slice(2);
if (!nome) throw new Error("Diga o nome da rodada: node rodar.mjs <nome>");

const env = { ...process.env };
// A sessão que chama pode ter outra chave: vale o perfil escolhido.
if (env.ANTHROPIC_PROFILE) for (const k of ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL"]) delete env[k];

const vitest = (arquivo, mais) =>
  new Promise((ok) => {
    const p = spawn(path.join(raiz, "node_modules/.bin/vitest"), ["run", "--config", path.join(aqui, "vitest.config.ts"), "--disable-console-intercept", arquivo], {
      cwd: raiz,
      env: { ...env, ...mais },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let log = "";
    for (const s of [p.stdout, p.stderr]) {
      s.on("data", (d) => {
        log += d;
        for (const l of String(d).split("\n")) if (/^(✓ \w+:|✗|US\$|= )/.test(l)) console.log(l);
      });
    }
    p.on("close", (codigo) => ok({ codigo, log }));
  });

if (nome === "comparar") {
  const r = await vitest("comparar.sim.ts", { PORTA_SIMULADOR: "1", ANTES: path.join(aqui, "rodadas", a), DEPOIS: path.join(aqui, "rodadas", b) });
  process.exit(r.codigo ?? 1);
}

const { subirBanco } = await import("./banco.mjs");
const esquema = execFileSync(path.join(raiz, "node_modules/.bin/drizzle-kit"), ["export", "--sql"], {
  cwd: raiz,
  env: { ...env, DATABASE_URL: "postgres://x:y@127.0.0.1:1/z" },
  encoding: "utf8",
  stdio: ["ignore", "pipe", "ignore"],
});
writeFileSync(path.join(aqui, "esquema.sql"), esquema.split("\n").filter((l) => !l.startsWith("◇")).join("\n"));

const porta = String(55000 + Math.floor(Math.random() * 900));
const parar = await subirBanco(Number(porta));
const pasta = path.join(aqui, "rodadas", nome);
mkdirSync(pasta, { recursive: true });
const { codigo, log } = await vitest("conversas.sim.ts", { PORTA_SIMULADOR: porta, PASTA_DA_RODADA: pasta, ...(a ? { SO: a } : {}) });
writeFileSync(path.join(pasta, "log.txt"), log);
await parar();

const rs = readdirSync(pasta).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(path.join(pasta, f), "utf8")));
const media = (f) => (rs.reduce((s, r) => s + f(r), 0) / (rs.length || 1)).toFixed(1);
const problemas = rs.flatMap((r) => (r.revisao?.problemas ?? []).map((p) => ({ ...p, id: r.id })));
const nossas = rs.flatMap((r) => r.falas.filter((f) => f.quem === "nos" && !f.texto.startsWith("[ÁUDIO")).map((f) => f.texto.replace(/\[PDF anexado:[^\]]*\]/g, "").trim()));
const porTipo = Object.entries(Object.groupBy(problemas, (p) => p.tipo)).map(([t, l]) => `${t} ${l.length}`).sort((x, y) => y.split(" ")[1] - x.split(" ")[1]);
const resumo = [
  `Rodada ${nome}: ${rs.length} conversas`,
  `natural ${media((r) => r.revisao?.natural ?? 0)} | útil ${media((r) => r.revisao?.util ?? 0)} | parece robô em ${rs.filter((r) => r.revisao?.parece_robo).length} | seguiria em ${rs.filter((r) => r.revisao?.seguiria).length}`,
  `${problemas.length} problemas (${problemas.filter((p) => p.gravidade >= 2).length} sérios): ${porTipo.join(", ")}`,
  `mensagens nossas: ${nossas.length}, ${Math.round(nossas.join("").length / (nossas.length || 1))} letras em média, ${Math.round((100 * nossas.filter((t) => t.includes("?")).length) / (nossas.length || 1))}% com pergunta`,
].join("\n");
writeFileSync(path.join(pasta, "resumo.txt"), resumo);
console.log(resumo);
if (codigo && existsSync(path.join(pasta, "log.txt"))) console.log(`Terminou com erro: veja ${path.join(pasta, "log.txt")}`);
process.exit(codigo ?? 0);
