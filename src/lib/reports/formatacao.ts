/** Textos de números e datas dos relatórios (puros, testados à parte). */

/** "45 min", "7,5 h" ou "3,2 dias" — a unidade que se lê sem fazer conta. */
export function formatarDuracaoHoras(horas: number): string {
  const um = (n: number) =>
    n.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 1 });
  if (horas <= 0) return "0 h";
  if (horas < 1) return `${Math.max(1, Math.round(horas * 60))} min`;
  if (horas < 48) return `${um(horas)} h`;
  return `${um(horas / 24)} dias`;
}

/** "Dados de 30/11, 09:00" (fuso de Brasília), do carimbo de atualização dos relatórios. */
export function carimboDados(iso: string): string {
  const partes = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const v = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? "";
  return `Dados de ${v("day")}/${v("month")}, ${v("hour")}:${v("minute")}`;
}
