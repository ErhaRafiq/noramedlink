import { render } from "@testing-library/react-native";
import { usePreventScreenCapture } from "expo-screen-capture";
import { Text } from "react-native";

import { Screen } from "./ui";

describe("Screen sensitive", () => {
  beforeEach(() => jest.mocked(usePreventScreenCapture).mockClear());

  it("asks the phone to block screenshots while it is open", async () => {
    await render(
      <Screen sensitive>
        <Text>health</Text>
      </Screen>,
    );
    expect(usePreventScreenCapture).toHaveBeenCalled();
  });

  it("leaves screenshots alone on an ordinary screen", async () => {
    await render(
      <Screen>
        <Text>plain</Text>
      </Screen>,
    );
    expect(usePreventScreenCapture).not.toHaveBeenCalled();
  });
});
