"use client";

import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Heading2, Italic, List, ListOrdered } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/cn";
import type { RichDoc } from "@/lib/types";

function Tool({ label, active, onClick, children }: { label: string; active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex h-11 w-11 items-center justify-center rounded-control border text-slate-700 transition-colors focus-visible:outline-none focus-visible:shadow-focus sm:h-9 sm:w-9",
        active ? "border-brand-blue bg-blue-50 text-brand-blue" : "border-line bg-white hover:bg-surface-soft",
      )}
    >
      {children}
    </button>
  );
}

/**
 * Notes editor: headings, bold, italic, bullet and numbered lists only. It hands back a JSON document (never HTML);
 * the server checks that document again against the same short allow-list.
 */
export function RichEditor({ label, value, onChange }: { label: string; value: RichDoc; onChange: (doc: RichDoc) => void }) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        blockquote: false,
        code: false,
        codeBlock: false,
        horizontalRule: false,
        strike: false,
        link: false,
        underline: false,
      }),
    ],
    content: value.content.length > 0 ? value : "",
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": label,
        class: "min-h-[140px] px-3 py-2 text-sm leading-6 text-ink focus:outline-none [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_h2]:text-base [&_h2]:font-semibold [&_h3]:text-sm [&_h3]:font-semibold",
      },
    },
    onUpdate: ({ editor: instance }) => onChange(instance.getJSON() as RichDoc),
  });

  return (
    <div>
      <p className="text-sm font-medium text-slate-700">{label}</p>
      <div className="mt-1.5 rounded-control border border-line bg-white focus-within:shadow-focus">
        <div className="flex flex-wrap gap-1.5 border-b border-line p-1.5" role="toolbar" aria-label="Formatting">
          <Tool label="Heading" active={Boolean(editor?.isActive("heading"))} onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}>
            <Heading2 className="h-4 w-4" aria-hidden />
          </Tool>
          <Tool label="Bold" active={Boolean(editor?.isActive("bold"))} onClick={() => editor?.chain().focus().toggleBold().run()}>
            <Bold className="h-4 w-4" aria-hidden />
          </Tool>
          <Tool label="Italic" active={Boolean(editor?.isActive("italic"))} onClick={() => editor?.chain().focus().toggleItalic().run()}>
            <Italic className="h-4 w-4" aria-hidden />
          </Tool>
          <Tool label="Bullet list" active={Boolean(editor?.isActive("bulletList"))} onClick={() => editor?.chain().focus().toggleBulletList().run()}>
            <List className="h-4 w-4" aria-hidden />
          </Tool>
          <Tool label="Numbered list" active={Boolean(editor?.isActive("orderedList"))} onClick={() => editor?.chain().focus().toggleOrderedList().run()}>
            <ListOrdered className="h-4 w-4" aria-hidden />
          </Tool>
        </div>
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
