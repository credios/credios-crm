import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding font-sans text-sm font-medium whitespace-nowrap transition-[background,color,border,box-shadow] duration-100 ease-standard outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-2 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        // A ação da tela. Um botão assim por vez (plano de design, princípio 2).
        default:
          "bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-active",
        // Ação principal DENTRO de linha repetida (fila, triagem).
        tonal:
          "bg-primary-soft text-primary-soft-fg hover:bg-primary-soft-hover",
        // Secundária.
        outline:
          "border-line-strong bg-raised text-fg-primary shadow-elev-sm hover:bg-hover aria-expanded:bg-hover",
        ghost:
          "text-fg-secondary hover:bg-hover hover:text-fg-primary aria-expanded:bg-hover aria-expanded:text-fg-primary",
        // Destrutiva fora de confirmação: contornada.
        destructive:
          "border-danger-border bg-raised text-danger-fg hover:bg-danger-bg focus-visible:ring-destructive/30",
        // Só o botão final de confirmação em diálogo.
        "destructive-solid":
          "bg-danger-solid text-white hover:bg-danger-solid/90 focus-visible:ring-destructive/40",
        link: "text-text-link underline-offset-4 hover:underline",
        // Apelidos das variantes antigas (saem na fase de limpeza, E11):
        // o dourado deixou de ser cor de botão (D4); secundário vira contornado.
        accent:
          "bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-active",
        secondary:
          "border-line-strong bg-raised text-fg-primary shadow-elev-sm hover:bg-hover aria-expanded:bg-hover",
      },
      size: {
        default:
          "h-(--control-h) gap-1.5 px-3 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        sm: "h-7 gap-1 px-2.5 text-xs has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-9 gap-1.5 px-3.5 has-data-[icon=inline-end]:pr-2.5 has-data-[icon=inline-start]:pl-2.5",
        icon: "size-(--control-h)",
        "icon-sm": "size-7 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-lg": "size-9",
        // Apelidos: "xs" saiu do plano (4 usos viram "sm").
        xs: "h-7 gap-1 px-2 text-xs [&_svg:not([class*='size-'])]:size-3.5",
        "icon-xs": "size-7 [&_svg:not([class*='size-'])]:size-3.5",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
