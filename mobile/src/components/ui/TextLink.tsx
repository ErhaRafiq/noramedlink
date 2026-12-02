import { Pressable, type PressableProps } from "react-native";

import { Text } from "./Text";

/** A link-looking button for a secondary action ("Forgot password?"). At least 44 points high. */
export function TextLink({ title, ...rest }: Omit<PressableProps, "children"> & { title: string }) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={title}
      hitSlop={8}
      style={{ minHeight: 44, justifyContent: "center", alignItems: "center" }}
      {...rest}
    >
      <Text variant="label" tone="primary">
        {title}
      </Text>
    </Pressable>
  );
}
