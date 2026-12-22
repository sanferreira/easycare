import { Sparkles } from "lucide-react";
import {
  PATCH_NOTES,
  PATCH_NOTE_KIND_LABEL,
  formatPatchNoteDate,
  type PatchNoteKind,
} from "@/lib/patch-notes";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const KIND_CLASS: Record<PatchNoteKind, string> = {
  feature: "border-sky-200 bg-sky-50 text-sky-800",
  fix: "border-amber-200 bg-amber-50 text-amber-900",
  maintenance: "border-slate-200 bg-slate-100 text-slate-700",
};

export default function NovidadesPage() {
  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/70 px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
          <Sparkles className="h-3 w-3" />
          Atualizações do sistema
        </div>
        <h1
          className="text-3xl font-semibold tracking-tight text-foreground"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Novidades
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          O Cadu avisa quando o sistema muda. Aqui fica o histórico: função nova, correção e manutenção.
        </p>
      </div>

      <div className="space-y-4">
        {PATCH_NOTES.map((release, index) => (
          <article
            key={release.id}
            className="overflow-hidden rounded-2xl border border-border/60 bg-card shadow-sm"
          >
            <div className="flex flex-col gap-2 border-b border-border/70 px-4 py-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold text-foreground">{release.title}</h2>
                  {index === 0 ? (
                    <Badge variant="secondary" className="rounded-md text-[10px]">
                      Mais recente
                    </Badge>
                  ) : null}
                </div>
                <p className="text-sm text-muted-foreground">{release.summary}</p>
              </div>
              <time
                dateTime={release.date}
                className="shrink-0 text-xs font-medium text-muted-foreground"
              >
                {formatPatchNoteDate(release.date)}
              </time>
            </div>
            <ul className="divide-y divide-border/50">
              {release.items.map((item) => (
                <li key={`${release.id}-${item.text}`} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start">
                  <span
                    className={cn(
                      "inline-flex w-fit shrink-0 rounded-md border px-2 py-0.5 text-[10px] font-semibold",
                      KIND_CLASS[item.kind],
                    )}
                  >
                    {PATCH_NOTE_KIND_LABEL[item.kind]}
                  </span>
                  <p className="text-sm leading-6 text-foreground">{item.text}</p>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </div>
  );
}
