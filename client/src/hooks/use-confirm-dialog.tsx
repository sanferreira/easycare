import { useCallback, useMemo, useState, type ReactNode } from "react";
import { AlertTriangle, HelpCircle, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";

type ConfirmVariant = "default" | "destructive" | "warning";

type ConfirmDialogOptions = {
  title: string;
  description?: ReactNode;
  confirmText?: string;
  cancelText?: string;
  pendingText?: string;
  variant?: ConfirmVariant;
  onConfirm?: () => unknown | Promise<unknown>;
};

const VARIANT_META: Record<
  ConfirmVariant,
  { icon: typeof HelpCircle; wrap: string; iconColor: string }
> = {
  default: {
    icon: HelpCircle,
    wrap: "bg-primary/10 text-primary",
    iconColor: "text-primary",
  },
  warning: {
    icon: AlertTriangle,
    wrap: "bg-amber-50 text-amber-700",
    iconColor: "text-amber-600",
  },
  destructive: {
    icon: Trash2,
    wrap: "bg-destructive/10 text-destructive",
    iconColor: "text-destructive",
  },
};

export function useConfirmDialog() {
  const [options, setOptions] = useState<ConfirmDialogOptions | null>(null);
  const [isPending, setIsPending] = useState(false);

  const confirm = useCallback((nextOptions: ConfirmDialogOptions) => {
    setOptions(nextOptions);
  }, []);

  const closeDialog = useCallback(() => {
    if (isPending) return;
    setOptions(null);
  }, [isPending]);

  const variant = options?.variant ?? "default";
  const meta = VARIANT_META[variant];
  const Icon = meta.icon;

  const actionClassName = useMemo(() => {
    if (variant === "destructive") {
      return "bg-destructive text-destructive-foreground hover:bg-destructive/90";
    }
    if (variant === "warning") {
      return "bg-amber-600 text-white hover:bg-amber-700";
    }
    return undefined;
  }, [variant]);

  const handleConfirm = useCallback(
    async (event: { preventDefault: () => void }) => {
      event.preventDefault();
      if (!options) return;

      try {
        setIsPending(true);
        await options.onConfirm?.();
        setOptions(null);
      } finally {
        setIsPending(false);
      }
    },
    [options],
  );

  const confirmDialog = (
    <AlertDialog
      open={!!options}
      onOpenChange={(open) => {
        if (!open) closeDialog();
      }}
    >
      <AlertDialogContent className="max-w-md">
        <AlertDialogHeader>
          <div className="flex items-start gap-3">
            <div
              className={cn(
                "mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
                meta.wrap,
              )}
            >
              <Icon className={cn("h-4 w-4", meta.iconColor)} />
            </div>
            <div className="min-w-0 space-y-1.5">
              <AlertDialogTitle>{options?.title ?? "Confirmar ação"}</AlertDialogTitle>
              {options?.description ? (
                <AlertDialogDescription>{options.description}</AlertDialogDescription>
              ) : null}
            </div>
          </div>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>
            {options?.cancelText ?? "Cancelar"}
          </AlertDialogCancel>
          <AlertDialogAction
            className={actionClassName}
            disabled={isPending}
            onClick={handleConfirm}
          >
            {isPending
              ? options?.pendingText ?? "Processando..."
              : options?.confirmText ?? "Confirmar"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  return {
    confirm,
    confirmDialog,
    isPending,
  };
}
