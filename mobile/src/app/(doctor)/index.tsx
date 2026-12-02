import { PlaceholderScreen } from "@/components/feedback/PlaceholderScreen";
import { DoctorReviewNotice, EmailVerifyNotice } from "@/features/auth/AccountNotices";

export default function DoctorToday() {
  return (
    <PlaceholderScreen title="Today" coming="Your appointments and home-visit offers arrive in phase 8.">
      <EmailVerifyNotice />
      <DoctorReviewNotice />
    </PlaceholderScreen>
  );
}
