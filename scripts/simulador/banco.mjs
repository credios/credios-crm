// Banco de teste em memória (PGlite), com o esquema do projeto. Nada aqui
// encosta no banco de produção.
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { readFileSync } from "node:fs";

const ler = (f) => readFileSync(new URL(`./${f}`, import.meta.url), "utf8");

export async function subirBanco(porta) {
  const pg = await PGlite.create();
  await pg.exec("set client_min_messages=warning; create schema auth; create table auth.users (id uuid primary key);");
  await pg.exec(ler("funcoes.sql"));
  await pg.exec(ler("esquema.sql"));
  const servidor = new PGLiteSocketServer({ db: pg, port: porta, host: "127.0.0.1", maxConnections: 20 });
  await servidor.start();
  return async () => {
    await servidor.stop();
    await pg.close();
  };
}
