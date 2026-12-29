import fs from "node:fs";
import path from "node:path";

import { it } from "vitest";

import { DUVIDAS_DELICADAS, FATOS_DO_CREDITO, FATOS_DO_PROCESSO, POR_QUE_A_CREDIOS, QUEM_E_A_CREDIOS } from "@/lib/whatsapp/base-credios";

import { comparar, type Fala } from "./ia";

// Mesma pessoa, duas rodadas, sem o revisor saber qual é a nova (a ordem alterna).
it.runIf(process.env.ANTES && process.env.DEPOIS)("comparar", async () => {
  const antes = process.env.ANTES!;
  const depois = process.env.DEPOIS!;
  const falas = (pasta: string, f: string) => (JSON.parse(fs.readFileSync(path.join(pasta, f), "utf8")) as { falas: Fala[] }).falas;
  const ids = fs.readdirSync(depois).filter((f) => f.endsWith(".json") && fs.existsSync(path.join(antes, f)));
  const fatos = [POR_QUE_A_CREDIOS, QUEM_E_A_CREDIOS, FATOS_DO_CREDITO, FATOS_DO_PROCESSO, DUVIDAS_DELICADAS].join("\n");
  const placar = { depois: 0, antes: 0, empate: 0 };
  await Promise.all(
    ids.map(async (f, i) => {
      const novaPrimeiro = i % 2 === 0;
      const [a, b] = novaPrimeiro ? [depois, antes] : [antes, depois];
      const r = await comparar(falas(a, f), falas(b, f), fatos);
      const venceu = r.melhor === "empate" ? "empate" : (r.melhor === "A") === novaPrimeiro ? "depois" : "antes";
      placar[venceu]++;
      console.log(`= ${f.replace(".json", "")}: ${venceu}. ${r.por_que.replace(/\s+/g, " ")}`);
    }),
  );
  console.log(`= PLACAR: nova ${placar.depois}, antiga ${placar.antes}, empate ${placar.empate}`);
});
