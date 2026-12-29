// node problemas.mjs <rodada> [ids]   só o que o revisor apontou
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const [rodada, ids] = process.argv.slice(2);
const pasta = path.join(path.dirname(fileURLToPath(import.meta.url)), "rodadas", rodada);
for (const f of readdirSync(pasta).filter((f) => f.endsWith(".json") && (!ids || ids.split(",").includes(f.replace(".json", ""))))) {
  const r = JSON.parse(readFileSync(path.join(pasta, f), "utf8"));
  console.log(`\n== ${r.id} n${r.revisao?.natural} u${r.revisao?.util}: ${r.revisao?.resumo ?? ""}`);
  for (const p of r.revisao?.problemas ?? []) console.log(` [${p.gravidade}] ${p.tipo}: "${p.trecho.slice(0, 260)}" → ${p.por_que}`);
}
