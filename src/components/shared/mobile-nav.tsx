"use client";

import { Menu } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import type { Perfil } from "@/lib/auth/types";
import type { ContadoresNav } from "@/lib/nav/contadores";

import { CrediosLogo } from "./credios-logo";
import { Sidebar } from "./sidebar";

export function MobileNav({
  perfil,
  moduloParceiros,
  contadores,
}: {
  perfil: Perfil;
  moduloParceiros?: boolean;
  contadores?: ContadoresNav;
}) {
  const [open, setOpen] = useState(false);

  // O item "Menu" da navegação inferior abre esta mesma folha.
  useEffect(() => {
    const abrir = () => setOpen(true);
    window.addEventListener("crm:mobile-nav:open", abrir);
    return () => window.removeEventListener("crm:mobile-nav:open", abrir);
  }, []);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            aria-label="Abrir menu"
          >
            <Menu className="size-5" />
          </Button>
        }
      />
      <SheetContent side="left" className="w-[88vw] max-w-xs p-0">
        <SheetHeader className="border-b p-4">
          <SheetTitle className="flex items-center gap-2">
            <CrediosLogo size="sm" />
            <span className="text-2xs font-medium uppercase tracking-wider text-gold-text">
              CRM
            </span>
          </SheetTitle>
        </SheetHeader>
        <Sidebar
          perfil={perfil}
          moduloParceiros={moduloParceiros}
          contadores={contadores}
          onNavigate={() => setOpen(false)}
        />
      </SheetContent>
    </Sheet>
  );
}
