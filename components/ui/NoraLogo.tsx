import Link from "next/link";

export function NoraLogo({ inverse = false }: { inverse?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-3" aria-label="Nora MedLink home">
      <span className={`relative flex h-9 w-9 items-center justify-center rounded-[10px] bg-brand-blue`}>
        <span className="absolute h-5 w-[7px] rounded-full bg-[#fff]" />
        <span className="absolute h-[7px] w-5 rounded-full bg-[#fff]" />
      </span>
      <span>
        <span className={`block text-lg font-semibold leading-none ${inverse ? "text-white" : "text-ink"}`}>
          Nora MedLink
        </span>
        <span className={`mt-1 hidden text-xs sm:block ${inverse ? "text-slate-400" : "text-ink-muted"}`}>
          Patient records hub
        </span>
      </span>
    </Link>
  );
}
