import { screen, userEvent, waitFor } from "@testing-library/react-native";

import { emptyData } from "../test-backend";
import { HealthHubScreen } from "./HealthHubScreen";
import { openPatientScreen, stub } from "./screen-test-helpers";

const routes = {
  "health/record": stub("RECORD"),
  "health/body": stub("BODY"),
  "health/vitals": stub("VITALS"),
  "health/medicines": stub("MEDICINES"),
  "health/profile": stub("PROFILE"),
};

describe("HealthHubScreen", () => {
  it.each([
    ["Health record", "RECORD"],
    ["Weight, height and BMI", "BODY"],
    ["Blood pressure and sugar", "VITALS"],
    ["Medicines and reminders", "MEDICINES"],
    ["My details", "PROFILE"],
  ])("opens %s", async (title, marker) => {
    await openPatientScreen(HealthHubScreen, emptyData(), { extraRoutes: routes });
    await waitFor(() => expect(screen.getByRole("button", { name: new RegExp(`^${title}`) })).toBeTruthy());
    await userEvent.setup().press(screen.getByRole("button", { name: new RegExp(`^${title}`) }));
    await waitFor(() => expect(screen.getByText(marker)).toBeTruthy());
  });
});
