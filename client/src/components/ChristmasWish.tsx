import { CHRISTMAS_WISH, caduAvatarSrc, isChristmasSeason } from "@/lib/christmas";

export function ChristmasWish({ tone = "light" }: { tone?: "light" | "dark" }) {
  if (!isChristmasSeason()) return null;

  const dark = tone === "dark";

  return (
    <div
      className={
        dark
          ? "mb-5 flex items-center gap-3 rounded-2xl border border-white/15 bg-white/10 px-3 py-2.5 text-left"
          : "mb-5 flex items-center gap-3 rounded-2xl border border-[#F0D2D2] bg-[#FFF7F7] px-3 py-2.5 text-left"
      }
    >
      <img
        src={caduAvatarSrc()}
        alt="Cadu com gorro de Papai Noel"
        className="h-12 w-12 shrink-0 rounded-full object-cover"
        draggable={false}
      />
      <div className="min-w-0">
        <p className={dark ? "text-sm font-bold text-white" : "text-sm font-bold text-[#9F1D2A]"}>
          Feliz Natal!
        </p>
        <p className={dark ? "mt-0.5 text-xs leading-5 text-white/80" : "mt-0.5 text-xs leading-5 text-[#6B4A4E]"}>
          {CHRISTMAS_WISH}
        </p>
      </div>
    </div>
  );
}
