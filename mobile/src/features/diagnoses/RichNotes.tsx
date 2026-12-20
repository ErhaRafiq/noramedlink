import { StyleSheet, View } from "react-native";

import { Spacing } from "@/constants/theme";
import { Text } from "@/components/ui";
import type { RichDoc } from "./types";

type Node = { type?: string; text?: string; marks?: { type?: string }[]; content?: Node[] };

function Inline({ node }: { node: Node }) {
  const bold = node.marks?.some((m) => m.type === "bold");
  return (
    <Text style={bold ? styles.bold : node.marks?.some((m) => m.type === "italic") ? styles.italic : undefined}>
      {node.text ?? ""}
    </Text>
  );
}

function Block({ node, ordered, index }: { node: Node; ordered?: boolean; index?: number }) {
  const kids = node.content ?? [];
  switch (node.type) {
    case "heading":
      return (
        <Text variant="bodyMedium" accessibilityRole="header">
          {kids.map((k, i) => k.text ?? "")}
        </Text>
      );
    case "bulletList":
    case "orderedList":
      return (
        <View style={styles.list}>
          {kids.map((k, i) => (
            <Block key={i} node={k} ordered={node.type === "orderedList"} index={i + 1} />
          ))}
        </View>
      );
    case "listItem":
      return (
        <View style={styles.item}>
          <Text>{ordered ? `${index}.` : "•"}</Text>
          <View style={styles.fill}>
            {kids.map((k, i) => (
              <Block key={i} node={k} />
            ))}
          </View>
        </View>
      );
    default:
      return (
        <Text>
          {kids.map((k, i) => (
            <Inline key={i} node={k} />
          ))}
        </Text>
      );
  }
}

/** Draws the doctor's stored notes. Only the few kinds of text the server allows exist, and nothing is ever treated as markup. */
export function RichNotes({ doc }: { doc: RichDoc }) {
  const nodes = (doc?.content ?? []) as Node[];
  if (nodes.length === 0) return null;
  return (
    <View style={styles.wrap}>
      {nodes.map((n, i) => (
        <Block key={i} node={n} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.sm },
  list: { gap: Spacing.xs },
  item: { flexDirection: "row", gap: Spacing.sm },
  fill: { flex: 1 },
  bold: { fontFamily: "Nunito_700Bold" },
  italic: { fontStyle: "italic" },
});
