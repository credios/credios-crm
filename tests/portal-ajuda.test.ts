import { describe, expect, it } from "vitest";

import { oQueCabe } from "@/components/portal/portal-item";
import { costumaSerPapel, doMaisFacil, ondeEncontrar, temVerso } from "@/lib/portal/ajuda";

const itens = (...keys: string[]) => keys.map((key) => ({ key }));

describe("ajuda da página do cliente", () => {
  it("começa pelo que a pessoa tem à mão e deixa a matrícula por último", () => {
    const ordem = doMaisFacil(itens("matricula", "irpf", "extratos_bancarios", "iptu", "identidade", "holerites"));
    expect(ordem.map((i) => i.key)).toEqual(["identidade", "iptu", "holerites", "extratos_bancarios", "irpf", "matricula"]);
  });
  it("item desconhecido vai para o fim, sem sumir nem mudar a lista recebida", () => {
    const lista = itens("novo_item", "matricula", "identidade");
    expect(doMaisFacil(lista).map((i) => i.key)).toEqual(["identidade", "matricula", "novo_item"]);
    expect(lista[0]!.key).toBe("novo_item");
  });
  it("câmera primeiro para papel; arquivo primeiro para o que vem do banco", () => {
    expect(costumaSerPapel("identidade")).toBe(true);
    expect(costumaSerPapel("extratos_bancarios")).toBe(false);
    expect(temVerso("conjuge_identidade")).toBe(true);
    expect(temVerso("iptu")).toBe(false);
  });
  it("os documentos difíceis têm explicação", () => {
    for (const k of ["matricula", "extratos_bancarios", "irpf", "iptu"]) expect(ondeEncontrar(k)?.texto).toBeTruthy();
    expect(ondeEncontrar("matricula")?.site?.url).toBe("https://ridigital.org.br");
    expect(ondeEncontrar("identidade")).toBeNull();
  });
  it("manda os que cabem e avisa quando sobra", () => {
    const f = (n: number) => Array.from({ length: n }, (_, i) => new File([], `${i}.jpg`));
    expect(oQueCabe(f(2), 4, 1)).toMatchObject({ recado: "" });
    const sobra = oQueCabe(f(3), 4, 3);
    expect(sobra.cabem).toHaveLength(1);
    expect(sobra.recado).toBe("Cabem 4 arquivos aqui. Enviamos o primeiro.");
    expect(oQueCabe(f(1), 4, 4).recado).toBe("Cabem 4 arquivos aqui. ");
  });
});
