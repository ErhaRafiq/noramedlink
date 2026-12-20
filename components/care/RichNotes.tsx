import type { ReactNode } from "react";

import type { RichDoc } from "@/lib/types";

type Node = { type?: string; text?: string; marks?: Array<{ type?: string }>; attrs?: { level?: number }; content?: Node[] };

function inline(node: Node, key: number): ReactNode {
  if (node.type === "hardBreak") return <br key={key} />;
  let out: ReactNode = node.text ?? "";
  for (const mark of node.marks ?? []) {
    if (mark.type === "bold") out = <strong key={key}>{out}</strong>;
    else if (mark.type === "italic") out = <em key={key}>{out}</em>;
  }
  return <span key={key}>{out}</span>;
}

function block(node: Node, key: number): ReactNode {
  const children = node.content ?? [];
  switch (node.type) {
    case "heading":
      return (
        <h4 key={key} className="mt-4 text-sm font-semibold text-ink first:mt-0">
          {children.map(inline)}
        </h4>
      );
    case "bulletList":
      return (
        <ul key={key} className="my-2 list-disc space-y-1 pl-5">
          {children.map(block)}
        </ul>
      );
    case "orderedList":
      return (
        <ol key={key} className="my-2 list-decimal space-y-1 pl-5">
          {children.map(block)}
        </ol>
      );
    case "listItem":
      return <li key={key}>{children.map(block)}</li>;
    default:
      return (
        <p key={key} className="my-2 first:mt-0">
          {children.map(inline)}
        </p>
      );
  }
}

/** Shows the stored notes. Only the few node kinds the server allows are drawn; nothing is ever rendered as HTML. */
export function RichNotes({ doc, className }: { doc: RichDoc | null | undefined; className?: string }) {
  const nodes = (doc?.content ?? []) as Node[];
  if (nodes.length === 0) return null;
  return <div className={className ?? "text-sm leading-6 text-slate-700"}>{nodes.map(block)}</div>;
}

export function hasNotes(doc: RichDoc | null | undefined): boolean {
  return (doc?.content ?? []).length > 0;
}
