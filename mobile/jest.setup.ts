jest.mock("@react-native-community/netinfo", () => require("@react-native-community/netinfo/jest/netinfo-mock.js"));

// The phone's screenshot guard: nothing to do in tests, but tests can see which screens ask for it.
jest.mock("expo-screen-capture", () => ({ usePreventScreenCapture: jest.fn() }));
