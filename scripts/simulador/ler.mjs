// node ler.mjs <rodada> [id]   mostra as conversas e o que o revisor apontou
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const [rodada, id] = process.argv.slice(2);
const pasta = path.join(path.dirname(fileURLToPath(import.meta.url)), "rodadas", rodada);
for (const f of readdirSync(pasta).filter((f) => f.endsWith(".json") && (!id || id.split(",").includes(f.replace(".json", ""))))) {
  const r = JSON.parse(readFileSync(path.join(pasta, f), "utf8"));
  console.log(`\n══════ ${r.id} (${r.com}) ══════`);
  for (const m of r.falas) console.log(`${m.quem === "cliente" ? "  CLIENTE" : "CREDIOS"}: ${m.texto.replace(/\n+/g, " / ")}`);
  console.log(`— saiu: ${r.fim || "(parou aqui)"}${r.parou ? ` | agente parou: ${r.parou}` : ""}`);
  if (r.revisao) {
    console.log(`— natural ${r.revisao.natural}, útil ${r.revisao.util}, robô: ${r.revisao.parece_robo}, seguiria: ${r.revisao.seguiria}. ${r.revisao.resumo}`);
    for (const p of r.revisao.problemas) console.log(`   [${p.gravidade}] ${p.tipo}: "${p.trecho}" → ${p.por_que}`);
  }
}
