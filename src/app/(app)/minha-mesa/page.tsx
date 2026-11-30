import { Eye } from "lucide-react";
import { redirect } from "next/navigation";

import { FilaMesa } from "@/components/minha-mesa/fila-mesa";
import { FiltroProdutoMesa } from "@/components/minha-mesa/filtro-produto";
import { MiniPlacar } from "@/components/minha-mesa/mini-placar";
import { TrilhoMesa, type PendenciasAdmin } from "@/components/minha-mesa/trilho";
import { VerDe } from "@/components/minha-mesa/ver-de";
import { PageHeader } from "@/components/shared/page-header";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { getAppUser } from "@/lib/auth/get-app-user";
import { isAdminOrGerente } from "@/lib/auth/permissions";
import {
  getContatosHoje,
  getDuplicidadesPendentesCount,
  getFilaMesa,
  getProximasReunioes,
  getSemContato,
  getSolicitacoesScorePendentes,
  getValoresARevisar,
} from "@/lib/minha-mesa/queries";
import { getContadoresNav } from "@/lib/nav/contadores";
import { PRODUTOS_ATIVOS, type Produto } from "@/lib/produtos";
import { fetchConsultoresAtivos } from "@/lib/reports/queries";

export const revalidate = 30;
export const maxDuration = 30;

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function MinhaMesaPage({ searchParams }: Props) {
  const user = await getAppUser();
  if (!user) redirect("/login");
  // Marketing não atende leads — manda direto pra /leads (sua home natural)
  // em vez de bloquear com /sem-permissao. Login default vira /minha-mesa,
  // então marketing logando cai aqui e segue pra /leads transparente.
  if (user.perfil === "marketing") redirect("/leads");

  // Admin/gerente pode espiar a mesa de qualquer consultor (?consultor=id) em
  // MODO LEITURA: os botões de ação somem — supervisão sem risco de clique.
  const raw = await searchParams;
  const requestedId =
    typeof raw.consultor === "string" && raw.consultor ? raw.consultor : null;
  const podeVerOutros = isAdminOrGerente(user);
  const consultorVisualizadoId =
    podeVerOutros && requestedId ? requestedId : user.id;
  const somenteLeitura = consultorVisualizadoId !== user.id;
  const produto: Produto | null =
    typeof raw.produto === "string" &&
    (PRODUTOS_ATIVOS as readonly string[]).includes(raw.produto)
      ? (raw.produto as Produto)
      : null;
  const consultores = podeVerOutros ? await fetchConsultoresAtivos() : [];
  const visualizado = consultores.find((c) => c.id === consultorVisualizadoId) ?? {
    id: user.id,
    nome: user.nome,
  };
  const admin = user.perfil === "admin";

  // Parceiros NÃO entram aqui: a Minha Mesa é exclusivamente a higiene do
  // relacionamento com CLIENTES. O pipeline de parceria (candidatos, triagem,
  // farming) vive só em /parceiros — misturar os dois tirava o foco do que
  // é urgente no funil de cliente.
  const [fila, contatosHoje, reunioes, semContato, contadores, valores, solicitacoesScore, duplicidades] =
    await Promise.all([
      getFilaMesa(consultorVisualizadoId, produto, visualizado.nome),
      getContatosHoje(consultorVisualizadoId, produto),
      getProximasReunioes(consultorVisualizadoId, produto),
      getSemContato(consultorVisualizadoId, produto),
      // Pendências do admin — globais, independem da mesa visualizada.
      admin ? getContadoresNav(user.perfil, user.id) : Promise.resolve(null),
      admin ? getValoresARevisar() : Promise.resolve(null),
      admin ? getSolicitacoesScorePendentes() : Promise.resolve([]),
      admin ? getDuplicidadesPendentesCount() : Promise.resolve(0),
    ]);

  const pendencias: PendenciasAdmin | null =
    admin && contadores && valores
      ? {
          semDono: contadores.semDono,
          duplicidades,
          valores,
          solicitacoesScore,
        }
      : null;

  // Mesmos filtros que a lista entende; o número do link e o total da lista batem.
  const filtrosLista = new URLSearchParams({
    ultimoContato: "esfriando",
    consultorId: consultorVisualizadoId,
  });
  if (produto) filtrosLista.set("produto", produto);

  const { agora, hoje, decidir } = fila.grupos;

  return (
    <>
      <PageHeader
        title="Minha mesa"
        actions={
          <>
            <FiltroProdutoMesa
              atual={produto}
              consultorParam={somenteLeitura ? consultorVisualizadoId : null}
            />
            {podeVerOutros && consultores.length > 0 && (
              <VerDe
                consultores={consultores}
                currentId={consultorVisualizadoId}
                selfId={user.id}
              />
            )}
          </>
        }
      />

      {somenteLeitura && (
        <Alert variant="neutral" className="mb-4 py-2">
          <Eye />
          <AlertDescription>
            Você está vendo a mesa de{" "}
            <span className="font-medium text-fg-primary">{visualizado.nome}</span> — somente
            leitura.
          </AlertDescription>
        </Alert>
      )}

      <MiniPlacar
        agora={{ total: agora.total, atrasados: agora.atrasados }}
        hoje={hoje.total}
        decidir={decidir.total}
        contatosHoje={contatosHoje}
      />

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 min-[1280px]:grid-cols-[minmax(0,1fr)_320px]">
        <FilaMesa grupos={fila.grupos} faxina={fila.faxina} somenteLeitura={somenteLeitura} />
        <TrilhoMesa
          reunioes={reunioes}
          pendencias={pendencias}
          semContato={{
            total: semContato,
            href: `/leads?${filtrosLista.toString()}`,
          }}
        />
      </div>
    </>
  );
}
