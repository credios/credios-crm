import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-sm border border-transparent px-1.5 text-2xs font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1 has-data-[icon=inline-start]:pl-1 aria-invalid:border-destructive [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        // Rótulo genérico ("admin", "sistema", fonte da consulta).
        neutral: "bg-muted text-fg-secondary",
        // Produto ("Condomínio"), tipo.
        outline: "border-line text-fg-secondary [a]:hover:bg-hover",
        // Informativo, "novo".
        info: "bg-primary-soft text-primary-soft-fg",
        success: "bg-success-bg text-success-fg",
        warning: "bg-warning-bg text-warning-fg",
        danger: "bg-danger-bg text-danger-fg",
        // Perfil A2, "operação concluída".
        gold: "bg-gold-soft text-gold-soft-fg",
        // Perfil A1.
        "gold-solid": "bg-gold text-gold-foreground",
        // Contador: pílula.
        count: "h-[18px] rounded-full bg-muted px-1.5 tabular-nums text-fg-secondary",
        link: "text-text-link underline-offset-4 hover:underline",
        // Apelidos das variantes antigas (saem na fase de limpeza, E11).
        default: "bg-primary-soft text-primary-soft-fg",
        soft: "bg-primary-soft text-primary-soft-fg",
        "soft-gold": "bg-gold-soft text-gold-soft-fg",
        accent: "bg-gold text-gold-foreground",
        secondary: "bg-muted text-fg-secondary",
        destructive: "bg-danger-bg text-danger-fg",
        ghost: "text-fg-secondary hover:bg-hover",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  }
)

function Badge({
  className,
  variant = "neutral",
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant }), className),
      },
      props
    ),
    render,
    state: {
      slot: "badge",
      variant,
    },
  })
}

export { Badge, badgeVariants }
