import {
  buildSignupPayload,
  EMPTY_SIGNUP,
  isPastDate,
  validateReset,
  validateSignup,
  type SignupValues,
} from "./validation";

const TODAY = new Date(2026, 11, 2);
const patient: SignupValues = {
  ...EMPTY_SIGNUP,
  full_name: "Aisha Khan",
  email: " Aisha@Example.com ",
  phone: "0300 1234567",
  password: "longenough",
  confirm_password: "longenough",
  cnic: "12345-1234567-1",
  date_of_birth: "1995-04-30",
  gender: "female",
};
const doctor: SignupValues = {
  ...EMPTY_SIGNUP,
  role: "doctor",
  full_name: "Dr Bilal",
  email: "b@example.com",
  phone: "03001234567",
  password: "longenough",
  confirm_password: "longenough",
  pmdc_number: "pmdc 1815 ajk",
  specialization: "Cardiology",
  hospital_name: "City Hospital",
};

describe("validateSignup", () => {
  it("accepts a complete patient and a complete doctor", () => {
    expect(validateSignup(patient, TODAY)).toEqual({});
    expect(validateSignup(doctor, TODAY)).toEqual({});
  });

  it("asks for every field, with role-specific fields only for that role", () => {
    const errors = validateSignup(EMPTY_SIGNUP, TODAY);
    expect(Object.keys(errors).sort()).toEqual(
      [
        "cnic",
        "confirm_password" in errors ? "confirm_password" : "",
        "date_of_birth",
        "email",
        "full_name",
        "gender",
        "password",
        "phone",
      ]
        .filter(Boolean)
        .sort(),
    );
    expect(errors).not.toHaveProperty("pmdc_number");
    const doctorErrors = validateSignup({ ...EMPTY_SIGNUP, role: "doctor" }, TODAY);
    expect(doctorErrors).toHaveProperty("pmdc_number");
    expect(doctorErrors).toHaveProperty("specialization");
    expect(doctorErrors).not.toHaveProperty("cnic");
  });

  it.each([["1234512345671"], ["12345-1234567-1"]])("accepts the CNIC %p", (cnic) => {
    expect(validateSignup({ ...patient, cnic }, TODAY)).not.toHaveProperty("cnic");
  });

  it.each([["12345-123456-12"], ["123"], ["abcde-1234567-1"]])("rejects the CNIC %p", (cnic) => {
    expect(validateSignup({ ...patient, cnic }, TODAY)).toHaveProperty("cnic");
  });

  it("checks the password length and the confirmation", () => {
    expect(validateSignup({ ...patient, password: "short", confirm_password: "short" }, TODAY).password).toContain("8");
    expect(validateSignup({ ...patient, confirm_password: "different1" }, TODAY).confirm_password).toBe(
      "Passwords do not match.",
    );
  });

  it("explains a PMDC number that is not in a recognised form, and one reserved for demos", () => {
    expect(validateSignup({ ...doctor, pmdc_number: "12345" }, TODAY).pmdc_number).toContain("recognised form");
    expect(validateSignup({ ...doctor, pmdc_number: "9900001-P" }, TODAY).pmdc_number).toContain("reserved for demo");
  });
});

describe("isPastDate", () => {
  it.each([
    ["1995-04-30", true],
    ["2026-12-02", true],
    ["2026-12-03", false],
    ["1899-12-31", false],
    ["2023-02-29", false],
    ["1995-13-01", false],
    ["30/04/1995", false],
    ["", false],
  ])("%p is %p", (value, expected) => expect(isPastDate(value, TODAY)).toBe(expected));
});

describe("buildSignupPayload", () => {
  it("sends a patient's own fields only, with the e-mail trimmed and in lower case", () => {
    expect(buildSignupPayload(patient)).toEqual({
      role: "patient",
      full_name: "Aisha Khan",
      email: "aisha@example.com",
      password: "longenough",
      confirm_password: "longenough",
      phone: "0300 1234567",
      cnic: "12345-1234567-1",
      date_of_birth: "1995-04-30",
      gender: "female",
    });
  });

  it("sends a doctor's own fields only, with the PMDC number in the register's form", () => {
    const body = buildSignupPayload(doctor);
    expect(body.pmdc_number).toBe("1815-AJK");
    expect(body).not.toHaveProperty("cnic");
    expect(body).not.toHaveProperty("gender");
    expect(body.role).toBe("doctor");
  });
});

describe("validateReset", () => {
  it("needs six digits, a long enough password and a matching confirmation", () => {
    expect(validateReset({ code: "123456", password: "longenough", confirm: "longenough" })).toEqual({});
    expect(validateReset({ code: "12345", password: "x", confirm: "y" })).toEqual({
      code: "Enter the 6 digits from the email.",
      password: "Use at least 8 characters.",
      confirm: "Passwords do not match.",
    });
  });
});
