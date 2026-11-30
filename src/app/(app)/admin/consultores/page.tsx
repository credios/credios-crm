import { redirect } from "next/navigation";

import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdmin } from "@/lib/auth/permissions";

/**
 * A tela Consultores foi fundida em Meu desempenho (decisão 14 do plano de
 * design): lá o admin escolhe "Ver de: consultor" e vê os mesmos números e a
 * carteira por etapa. O endereço continua valendo para links antigos: leva ao
 * mesmo consultor (`?id=` era o parâmetro da tela antiga; `?consultor=` o de
 * Meu desempenho).
 */
export default async function ConsultoresPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getAppUser();
  if (!user) redirect("/login");
  if (!isAdmin(user)) redirect("/sem-permissao");

  const raw = await searchParams;
  const primeiro = (v: string | string[] | undefined) =>
    typeof v === "string" ? v : Array.isArray(v) ? v[0] : undefined;
  const consultor = primeiro(raw.consultor) ?? primeiro(raw.id);

  redirect(
    consultor
      ? `/meu-desempenho?consultor=${encodeURIComponent(consultor)}`
      : "/meu-desempenho",
  );
}
