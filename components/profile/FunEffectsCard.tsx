"use client";

import { Card, CardHeader } from "@/components/ui/card";
import { saveFunPrefs, useFunPrefs } from "@/lib/fun-prefs";

/** Optional tap sound and phone vibration. Both are off until the person switches them on (kept on this device). */
export function FunEffectsCard() {
  const prefs = useFunPrefs();
  return (
    <Card aria-labelledby="fun-title">
      <CardHeader
        title={<span id="fun-title">Tap effects</span>}
        description="Buttons glow and bounce when you tap them. You can add a soft sound and a short vibration. Both are off by default and are saved on this device only."
      />
      <div className="space-y-3">
        <label className="flex min-h-[44px] items-start gap-3 text-sm text-ink">
          <input type="checkbox" className="mt-1 h-5 w-5" checked={prefs.sound} onChange={(e) => saveFunPrefs({ ...prefs, sound: e.target.checked })} />
          <span>
            <span className="font-semibold">Tap sound</span>
            <span className="block text-xs leading-5 text-ink-muted">A very short, quiet tick when you press a button.</span>
          </span>
        </label>
        <label className="flex min-h-[44px] items-start gap-3 text-sm text-ink">
          <input type="checkbox" className="mt-1 h-5 w-5" checked={prefs.haptics} onChange={(e) => saveFunPrefs({ ...prefs, haptics: e.target.checked })} />
          <span>
            <span className="font-semibold">Vibration</span>
            <span className="block text-xs leading-5 text-ink-muted">A short buzz on phones that support it.</span>
          </span>
        </label>
        <p className="text-xs text-ink-muted">If your device is set to reduce motion, the glow, bounce and confetti are switched off automatically.</p>
      </div>
    </Card>
  );
}
