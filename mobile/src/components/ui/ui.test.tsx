import { render, screen, userEvent } from "@testing-library/react-native";

import { Alert, Badge, Button, EmptyState, Input } from ".";

describe("Button", () => {
  it("calls onPress", async () => {
    const onPress = jest.fn();
    await render(<Button title="Save" onPress={onPress} />);
    await userEvent.setup().press(screen.getByRole("button", { name: "Save" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("ignores presses while loading and says it is busy", async () => {
    const onPress = jest.fn();
    await render(<Button title="Save" onPress={onPress} loading />);
    const button = screen.getByRole("button", { name: "Save" });
    await userEvent.setup().press(button);
    expect(onPress).not.toHaveBeenCalled();
    expect(button).toBeBusy();
  });

  it("ignores presses while disabled", async () => {
    const onPress = jest.fn();
    await render(<Button title="Save" onPress={onPress} disabled />);
    await userEvent.setup().press(screen.getByRole("button", { name: "Save" }));
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe("Input", () => {
  it("is named by its label and reports an error to screen readers", async () => {
    await render(<Input label="Email" error="Enter your e-mail address." />);
    expect(screen.getByLabelText("Email")).toBeTruthy();
    expect(screen.getByRole("alert")).toHaveTextContent("Enter your e-mail address.");
  });

  it("shows the helper text when there is no error", async () => {
    await render(<Input label="Phone" helper="With the country code" />);
    expect(screen.getByText("With the country code")).toBeTruthy();
  });
});

describe("Alert, Badge, EmptyState", () => {
  it("an error alert is announced as an alert", async () => {
    await render(<Alert tone="error">Something failed.</Alert>);
    expect(screen.getByRole("alert")).toHaveTextContent("Something failed.");
  });

  it("a badge shows its word", async () => {
    await render(<Badge label="Verified" tone="success" />);
    expect(screen.getByText("Verified")).toBeTruthy();
  });

  it("an empty state offers its action", async () => {
    const onPress = jest.fn();
    await render(
      <EmptyState
        title="No reports yet"
        description="Upload your first report."
        action={{ title: "Upload", onPress }}
      />,
    );
    await userEvent.setup().press(screen.getByRole("button", { name: "Upload" }));
    expect(onPress).toHaveBeenCalled();
  });
});
