import { PlaceholderScreen } from "@/components/feedback/PlaceholderScreen";
import { DoctorReviewNotice, EmailVerifyNotice } from "@/features/auth/AccountNotices";

export default function PatientHome() {
  return (
    <PlaceholderScreen title="Home" coming="Your health summary, readings and reminders arrive in phase 4.">
      <EmailVerifyNotice />
      <DoctorReviewNotice />
    </PlaceholderScreen>
  );
}
