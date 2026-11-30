import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Dica } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** "Rodrigo Audi" → "RA"; um nome só → as duas primeiras letras. */
export function iniciais(nome: string | null | undefined): string {
  if (!nome) return "?";
  const partes = nome.trim().split(/\s+/);
  if (partes.length === 1) return partes[0]!.slice(0, 2).toUpperCase();
  return (partes[0]![0]! + partes[partes.length - 1]![0]!).toUpperCase();
}

/**
 * "Gabriel Meirelles" → "Gabriel M." quando o nome inteiro não cabe numa
 * célula de 132 px; nome curto fica como está ("Rodrigo Audi").
 */
export function nomeCurto(nome: string, limite = 14): string {
  const partes = nome.trim().split(/\s+/);
  if (nome.trim().length <= limite || partes.length < 2) return nome.trim();
  return `${partes[0]} ${partes[partes.length - 1]![0]!.toUpperCase()}.`;
}

/**
 * Consultor do lead como círculo com as iniciais; sem dono, um círculo
 * tracejado com a dica "Sem dono" (plano de design, 5.9).
 */
export function ConsultorAvatar({
  nome,
  className,
  dica = true,
}: {
  nome: string | null | undefined;
  className?: string;
  /** Falso quando o nome já está escrito ao lado (a lista em tabela). */
  dica?: boolean;
}) {
  if (!nome) {
    return (
      <Dica texto="Sem dono">
        <span
          role="img"
          aria-label="Sem dono"
          className={cn(
            "inline-block size-[18px] shrink-0 rounded-full border border-dashed border-line-strong",
            className,
          )}
        />
      </Dica>
    );
  }
  const avatar = (
    <Avatar className={cn("size-[18px]", className)}>
      <AvatarFallback className="text-2xs leading-none font-medium">
        {iniciais(nome)}
      </AvatarFallback>
    </Avatar>
  );
  return dica ? <Dica texto={nome}>{avatar}</Dica> : avatar;
}
