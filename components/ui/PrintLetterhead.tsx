/**
 * The top of a printed document: the brand mark and name on the left, what the document is and when it was made on
 * the right, then a rule. Shared by the receipt and the health record so both look like one set of documents.
 */
export function PrintLetterhead({ title, date }: { title: string; date: string }) {
  return (
    <div className="flex items-end justify-between gap-4 border-b-2 border-ink pb-3">
      <div className="flex items-center gap-2.5">
        <span aria-hidden className="relative flex h-8 w-8 items-center justify-center rounded-[9px] bg-brand-blue">
          <span className="absolute h-[18px] w-[6px] rounded-full bg-[#fff]" />
          <span className="absolute h-[6px] w-[18px] rounded-full bg-[#fff]" />
        </span>
        <span className="text-lg font-semibold leading-none text-ink">Nora MedLink</span>
      </div>
      <div className="text-right">
        <p className="text-sm font-semibold text-ink">{title}</p>
        <p className="text-xs text-ink-muted">{date}</p>
      </div>
    </div>
  );
}
