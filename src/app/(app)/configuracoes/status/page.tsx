import { StatusConfigList } from "@/components/configuracoes/status-config-list";
import { listAllStatuses } from "@/lib/status/queries";

export const dynamic = "force-dynamic";

export default async function StatusConfigPage() {
  const statuses = await listAllStatuses();

  return <StatusConfigList initial={statuses} />;
}
