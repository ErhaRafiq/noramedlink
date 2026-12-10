"use client";

import { Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import type { ComponentProps } from "react";

import { cn } from "@/lib/cn";

/**
 * A password box with an eye button that shows or hides what was typed. It starts hidden, and goes back to hidden
 * when the box is left, so a password is not left on screen. Used by `TextField` whenever `type="password"`.
 */
export function PasswordInput({ className, onBlur, disabled, ...props }: Omit<ComponentProps<"input">, "type">) {
  const [visible, setVisible] = useState(false);
  const label = visible ? "Hide password" : "Show password";

  return (
    <div
      className="relative"
      onBlur={(event) => {
        // Hide again only when focus leaves the whole box (input and eye button), not when it moves between them.
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setVisible(false);
      }}
    >
      <input
        {...props}
        type={visible ? "text" : "password"}
        disabled={disabled}
        onBlur={onBlur}
        className={cn("pr-11", className)}
      />
      <button
        type="button"
        onClick={() => setVisible((shown) => !shown)}
        disabled={disabled}
        aria-label={label}
        aria-pressed={visible}
        title={label}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-control text-ink-muted transition-colors hover:text-ink focus-visible:outline-none focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-60"
      >
        {visible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
      </button>
    </div>
  );
}
