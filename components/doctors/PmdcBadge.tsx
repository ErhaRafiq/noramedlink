import { BadgeCheck } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/datetime";

/**
 * "PMDC verified": the doctor's registration number was found ACTIVE on the PMDC public register under
 * their name (or an administrator confirmed it). It says the registration was checked, not that the doctor
 * is good, and it is shown only when it is true. A seeded demo doctor carries a small "demo" label next to it:
 * their verification was simulated and nothing was checked on the register.
 */
export function PmdcBadge({
  verified,
  checkedAt,
  demo = false,
  className,
}: {
  verified: boolean;
  checkedAt?: string | null;
  demo?: boolean;
  className?: string;
}) {
  if (!verified) return null;
  const when = checkedAt ? ` on ${formatDateTime(checkedAt)}` : "";
  const title = demo
    ? "Demo doctor: this verification was simulated and was never checked on the PMDC register"
    : `Registration number checked on the PMDC public register${when}`;
  return (
    <span title={title} className={cn("inline-flex items-center gap-1.5", className)}>
      <Badge tone="success">
        <BadgeCheck className="mr-1 inline h-3 w-3" aria-hidden />
        PMDC verified
      </Badge>
      {demo ? <Badge tone="neutral">demo</Badge> : null}
    </span>
  );
}
