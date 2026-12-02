import { isReservedPmdc, normalizePmdc, PMDC_DEMO_RESERVED_HELP, PMDC_FORMAT_HELP } from "./pmdc";

/** The same rules as the website (lib/signup.ts) and the backend (SignupRequest, validate_role_specific_fields). */

export const MIN_PASSWORD_LENGTH = 8;
const CNIC = /^(?:\d{5}-\d{7}-\d|\d{13})$/;
const EMAIL = /^\S+@\S+\.\S+$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export type SignupRole = "patient" | "doctor";

export type SignupValues = {
  role: SignupRole;
  full_name: string;
  email: string;
  password: string;
  confirm_password: string;
  phone: string;
  cnic: string;
  date_of_birth: string; // YYYY-MM-DD
  gender: string;
  pmdc_number: string;
  specialization: string;
  hospital_name: string;
};

export const EMPTY_SIGNUP: SignupValues = {
  role: "patient",
  full_name: "",
  email: "",
  password: "",
  confirm_password: "",
  phone: "",
  cnic: "",
  date_of_birth: "",
  gender: "",
  pmdc_number: "",
  specialization: "",
  hospital_name: "",
};

export type Errors<T> = Partial<Record<keyof T, string>>;

export function isEmail(value: string): boolean {
  return EMAIL.test(value.trim());
}

/** A real calendar date in the past, written YYYY-MM-DD, not before 1900. */
export function isPastDate(value: string, today = new Date()): boolean {
  const match = DATE.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  const real = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return real && year >= 1900 && date.getTime() <= Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
}

/** Field errors, empty when valid. The backend checks again; this saves a round trip and says where the problem is. */
export function validateSignup(values: SignupValues, today = new Date()): Errors<SignupValues> {
  const errors: Errors<SignupValues> = {};
  if (values.full_name.trim().length < 2) errors.full_name = "Enter your full name.";
  if (!isEmail(values.email)) errors.email = "Enter a valid email address.";
  if (values.phone.trim().length < 7) errors.phone = "Enter a phone number.";
  if (values.password.length < MIN_PASSWORD_LENGTH) errors.password = `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (values.confirm_password !== values.password) errors.confirm_password = "Passwords do not match.";

  if (values.role === "patient") {
    if (!CNIC.test(values.cnic.trim())) errors.cnic = "Use 13 digits, for example 12345-1234567-1.";
    if (!isPastDate(values.date_of_birth, today)) errors.date_of_birth = "Enter your date of birth as YYYY-MM-DD.";
    if (!values.gender) errors.gender = "Select an option.";
  } else {
    if (!values.pmdc_number.trim()) errors.pmdc_number = "Enter your PMDC registration number.";
    else if (normalizePmdc(values.pmdc_number) === null)
      errors.pmdc_number = `That number is not in a recognised form. ${PMDC_FORMAT_HELP}`;
    else if (isReservedPmdc(values.pmdc_number)) errors.pmdc_number = PMDC_DEMO_RESERVED_HELP;
    if (!values.specialization.trim()) errors.specialization = "Enter your specialization.";
    if (!values.hospital_name.trim()) errors.hospital_name = "Enter your hospital or clinic.";
  }
  return errors;
}

/** The body for POST /auth/signup: the common fields plus only the chosen role's own. */
export function buildSignupPayload(values: SignupValues): Record<string, string> {
  const common = {
    role: values.role,
    full_name: values.full_name.trim(),
    email: values.email.trim().toLowerCase(),
    password: values.password,
    confirm_password: values.confirm_password,
    phone: values.phone.trim(),
  };
  if (values.role === "patient") {
    return { ...common, cnic: values.cnic.trim(), date_of_birth: values.date_of_birth, gender: values.gender };
  }
  return {
    ...common,
    pmdc_number: normalizePmdc(values.pmdc_number) ?? values.pmdc_number.trim(),
    specialization: values.specialization.trim(),
    hospital_name: values.hospital_name.trim(),
  };
}

export type ResetValues = { code: string; password: string; confirm: string };

export function validateReset(values: ResetValues): Errors<ResetValues> {
  const errors: Errors<ResetValues> = {};
  if (!/^\d{6}$/.test(values.code.trim())) errors.code = "Enter the 6 digits from the email.";
  if (values.password.length < MIN_PASSWORD_LENGTH) errors.password = `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (values.confirm !== values.password) errors.confirm = "Passwords do not match.";
  return errors;
}
