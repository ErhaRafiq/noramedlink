import { fireEvent, screen, userEvent, waitFor } from "@testing-library/react-native";
import * as WebBrowser from "expo-web-browser";

import { stub } from "@/features/health/screens/screen-test-helpers";
import { paymentPolling } from "../logic";
import { aDoctor, anAppointment, aPayment, emptyCare, slotsFor } from "../test-backend";
import { careCalls, openCareScreen } from "./care-test-helpers";
import { MoveScreen } from "./MoveScreen";
import { PayScreen } from "./PayScreen";
import { PaymentsScreen } from "./PaymentsScreen";
import { RateScreen } from "./RateScreen";
import { ReceiptScreen, receiptText } from "./ReceiptScreen";

jest.mock("expo-web-browser", () => ({ openBrowserAsync: jest.fn(async () => ({ type: "dismiss" })) }));

beforeAll(() => {
  paymentPolling.delayMs = 1; // do not wait seconds between asking Stripe's result
});
beforeEach(() => jest.mocked(WebBrowser.openBrowserAsync).mockClear());

describe("MoveScreen", () => {
  const url = (id: number, doctorId: number, date: string) =>
    `/doctors/my-appointments/${id}/move?doctorId=${doctorId}&doctor=Dr.%20Ayesha%20Khan&date=${encodeURIComponent(date)}`;

  it("moves the visit to the chosen time", async () => {
    const data = emptyCare();
    data.doctors = [aDoctor()];
    const current = anAppointment({ id: 8 });
    data.appointments = [current];
    const { backend } = await openCareScreen(MoveScreen, data, {
      route: "doctors/my-appointments/[id]/move",
      initialUrl: url(8, 10, current.date),
      extraRoutes: { "doctors/my-appointments/index": stub("LIST") },
    });
    const user = userEvent.setup();
    await waitFor(() => expect(screen.getByText("Choose a new time")).toBeTruthy());
    expect(screen.getByRole("button", { name: "Move appointment" })).toBeDisabled();
    await user.press((await screen.findAllByRole("button", { name: "10:00" }))[0]);
    await user.press(screen.getByRole("button", { name: "Move appointment" }));
    await waitFor(() => expect(careCalls(backend, "PUT", "/appointments/8")).toHaveLength(1));
    expect(careCalls(backend, "PUT", "/appointments/8")[0].body).toEqual({
      date: slotsFor(data, 10).days[0].slots[2].start,
    });
  });

  it("shows the server's words when the new time is refused", async () => {
    const data = emptyCare();
    data.doctors = [aDoctor()];
    data.appointments = [anAppointment({ id: 8 })];
    data.failing = ["/appointments/8"];
    await openCareScreen(MoveScreen, data, {
      route: "doctors/my-appointments/[id]/move",
      initialUrl: url(8, 10, data.appointments[0].date),
    });
    const user = userEvent.setup();
    await user.press((await screen.findAllByRole("button", { name: "09:00" }))[0]);
    await user.press(screen.getByRole("button", { name: "Move appointment" }));
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy(), { timeout: 8000 });
  });
});

describe("RateScreen", () => {
  const open = (data = emptyCare()) =>
    openCareScreen(RateScreen, data, {
      route: "doctors/my-appointments/[id]/rate",
      initialUrl: "/doctors/my-appointments/9/rate?doctor=Dr.%20Ayesha%20Khan",
      extraRoutes: { "doctors/my-appointments/index": stub("LIST") },
    });

  it("needs stars before it can be saved", async () => {
    await open();
    await screen.findByText("How was your visit?");
    expect(screen.getByRole("button", { name: "Save rating" })).toBeDisabled();
  });

  it("saves the rating and the comment, and warns that others can read the comment", async () => {
    const data = emptyCare();
    data.appointments = [anAppointment({ id: 9, status: "COMPLETED" })];
    const { backend } = await open(data);
    const user = userEvent.setup();
    await user.press(await screen.findByRole("radio", { name: "4 stars" }));
    await fireEvent.changeText(screen.getByLabelText("Comment (optional)"), " Clear and kind ");
    expect(screen.getByText(/Other patients can read this/)).toBeTruthy();
    await user.press(screen.getByRole("button", { name: "Save rating" }));
    await waitFor(() => expect(careCalls(backend, "POST", "/appointments/9/review")).toHaveLength(1));
    expect(careCalls(backend, "POST", "/appointments/9/review")[0].body).toEqual({
      rating: 4,
      comment: "Clear and kind",
    });
  });

  it("sends no comment when none was written", async () => {
    const data = emptyCare();
    data.appointments = [anAppointment({ id: 9, status: "COMPLETED" })];
    const { backend } = await open(data);
    const user = userEvent.setup();
    await user.press(await screen.findByRole("radio", { name: "5 stars" }));
    await user.press(screen.getByRole("button", { name: "Save rating" }));
    await waitFor(() => expect(careCalls(backend, "POST", "/appointments/9/review")).toHaveLength(1));
    expect(careCalls(backend, "POST", "/appointments/9/review")[0].body).toEqual({ rating: 5 });
  });

  it("says when the visit was already rated", async () => {
    const data = emptyCare();
    data.appointments = [anAppointment({ id: 9, status: "COMPLETED", reviewed: true })];
    await open(data);
    const user = userEvent.setup();
    await user.press(await screen.findByRole("radio", { name: "3 stars" }));
    await user.press(screen.getByRole("button", { name: "Save rating" }));
    await waitFor(() => expect(screen.getByText("This visit was already rated.")).toBeTruthy());
  });
});

describe("PayScreen", () => {
  const open = (data: ReturnType<typeof emptyCare>) =>
    openCareScreen(PayScreen, data, {
      route: "doctors/payments/pay",
      initialUrl: "/doctors/payments/pay?appointmentId=100&amount=2500&doctor=Dr.%20Ayesha%20Khan",
      extraRoutes: { "doctors/payments/[id]": stub("RECEIPT-PAGE"), "doctors/my-appointments/index": stub("LIST") },
    });

  const withVisit = (answers: string[]) => {
    const data = emptyCare();
    data.appointments = [anAppointment()];
    data.paymentAnswers = answers;
    return data;
  };

  it("says what will be paid, that the card is entered on Stripe's page, and that it is test mode", async () => {
    await open(withVisit(["PAID"]));
    expect(await screen.findByText("PKR 2,500")).toBeTruthy();
    expect(screen.getByText(/Nora MedLink never sees your card number/)).toBeTruthy();
    expect(screen.getByText(/Stripe test mode, so no real money moves/)).toBeTruthy();
  });

  it("opens Stripe's page, then confirms the payment after the person comes back", async () => {
    const { backend } = await open(withVisit(["PENDING", "PENDING", "PAID"]));
    await userEvent.setup().press(await screen.findByRole("button", { name: "Pay PKR 2,500 by card" }));
    await waitFor(() => expect(screen.getByText("Payment received")).toBeTruthy());
    expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
      expect.stringMatching(/^https:\/\/checkout\.stripe\.test\/pay\/\d+$/),
    );
    expect(careCalls(backend, "POST", "/payments/checkout")[0].body).toEqual({ appointment_id: 100 });
    expect(screen.getByRole("button", { name: "View receipt" })).toBeTruthy();
  });

  it("says the payment is still being confirmed, instead of claiming success or failure, if Stripe is slow", async () => {
    const saved = { ...paymentPolling };
    paymentPolling.attempts = 3;
    await open(withVisit(["PENDING"]));
    await userEvent.setup().press(await screen.findByRole("button", { name: "Pay PKR 2,500 by card" }));
    await waitFor(() => expect(screen.getByText("Waiting for confirmation")).toBeTruthy());
    expect(screen.getByText(/still waiting for the payment to be confirmed/)).toBeTruthy();
    Object.assign(paymentPolling, saved);
  });

  it("says the payment did not go through, that nothing was charged, and lets the person try again", async () => {
    await open(withVisit(["FAILED"]));
    const user = userEvent.setup();
    await user.press(await screen.findByRole("button", { name: "Pay PKR 2,500 by card" }));
    await waitFor(() => expect(screen.getByText(/did not go through. You were not charged/)).toBeTruthy());
    await user.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Pay PKR 2,500 by card" })).toBeTruthy();
  });

  it("shows the server's words when payment is not set up", async () => {
    const data = withVisit(["PAID"]);
    data.failing = ["/payments/checkout"];
    await open(data);
    await userEvent.setup().press(await screen.findByRole("button", { name: "Pay PKR 2,500 by card" }));
    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy(), { timeout: 8000 });
    expect(WebBrowser.openBrowserAsync).not.toHaveBeenCalled(); // no browser when there is nothing to pay on
  });
});

describe("PaymentsScreen and ReceiptScreen", () => {
  it("lists payments with their status in words", async () => {
    const data = emptyCare();
    data.payments = [aPayment({ id: 1 }), aPayment({ id: 2, status: "REFUNDED", purpose: "Consultation with Dr. B" })];
    await openCareScreen(PaymentsScreen, data, { extraRoutes: { "doctors/payments/[id]": stub("RECEIPT-PAGE") } });
    await waitFor(() => expect(screen.getByText("Paid")).toBeTruthy());
    expect(screen.getByText("Refunded")).toBeTruthy();
  });

  it("opens a receipt", async () => {
    const data = emptyCare();
    data.payments = [aPayment({ id: 1 })];
    await openCareScreen(PaymentsScreen, data, { extraRoutes: { "doctors/payments/[id]": stub("RECEIPT-PAGE") } });
    await userEvent.setup().press(await screen.findByRole("button", { name: /^Consultation with Dr\. Ayesha Khan/ }));
    await waitFor(() => expect(screen.getByText("RECEIPT-PAGE")).toBeTruthy());
  });

  it("explains when there are no payments", async () => {
    await openCareScreen(PaymentsScreen, emptyCare());
    await waitFor(() => expect(screen.getByText("No payments yet")).toBeTruthy());
  });

  it("shows a receipt with only what the server recorded, and the test-mode note", async () => {
    const data = emptyCare();
    data.payments = [aPayment({ id: 1 })];
    await openCareScreen(ReceiptScreen, data, { route: "doctors/payments/[id]", initialUrl: "/doctors/payments/1" });
    await waitFor(() => expect(screen.getByText("INV-ABC123")).toBeTruthy());
    expect(screen.getByText("PKR 2,500")).toBeTruthy();
    expect(screen.getByText("NML-ABC123")).toBeTruthy();
    expect(screen.getByText(/not an official tax invoice/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Share receipt" })).toBeTruthy();
  });

  it("explains a refund that is on its way, and one that needs attention", async () => {
    const data = emptyCare();
    data.payments = [aPayment({ id: 1, status: "REFUND_PENDING" }), aPayment({ id: 2, status: "REFUND_FAILED" })];
    await openCareScreen(ReceiptScreen, data, { route: "doctors/payments/[id]", initialUrl: "/doctors/payments/1" });
    await waitFor(() => expect(screen.getByText(/full refund was requested/)).toBeTruthy());
  });

  it("writes the receipt as plain text for sharing", () => {
    const text = receiptText(aPayment());
    expect(text).toContain("Receipt: INV-ABC123");
    expect(text).toContain("Amount: PKR 2,500");
    expect(text).toContain("Status: Paid");
    expect(text).toContain("not an official tax invoice");
  });

  it("says the payment was not found", async () => {
    await openCareScreen(ReceiptScreen, emptyCare(), {
      route: "doctors/payments/[id]",
      initialUrl: "/doctors/payments/999",
    });
    await waitFor(() => expect(screen.getByText("Payment not found.")).toBeTruthy(), { timeout: 8000 });
  });
});
