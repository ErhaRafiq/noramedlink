import { PageContainer } from "@/components/layout/PageHeader";

type Section = { title: string; text?: string[]; items?: string[]; links?: { label: string; href: string }[] };

/**
 * The privacy policy for the website and the phone app. It describes what the code does today; when a feature changes, this
 * page changes with it. Kept as data so the store listing and this page cannot drift apart by being retyped.
 */
export const POLICY_UPDATED = "December 2026";

export const POLICY: Section[] = [
  {
    title: "Who this is from",
    text: [
      "Nora MedLink is an academic prototype: a final-year project in BS Data Science at COMSATS University Islamabad, by Erha Rafiq and Momna Javed. It is not a hospital, a clinic or a medical device, and it uses demonstration data in places. This policy covers the website and the phone app, which share one server and one database.",
    ],
  },
  {
    title: "What we keep about you",
    items: [
      "Your account: name, e-mail address, phone number, role (patient or doctor), and for patients the CNIC, date of birth and gender you give at sign-up. Passwords are stored only as a one-way hash.",
      "Health information you add: allergies, long-term conditions, diagnoses, family history, weight and height, blood pressure and sugar readings, medicines and reminders, and any health information a doctor adds with your one-time code.",
      "Reports you upload: the file, the text read from it, and the summary and plain-language explanation made from it.",
      "Appointments, ratings you give, prescriptions written for you, and the status and amount of payments. Card details are entered on Stripe's page and never reach us.",
      "Home-visit requests: the reason, your address, your phone number and the place you choose. A place taken from your phone is used only to find doctors near you.",
      "Words you type into the symptom checker, so the number of checks and of emergency warnings can be counted. They are not written to logs.",
      "A record of who opened which part of your file and when (the audit log), and the notifications we sent you.",
      "On the phone app: the push address of your phone, if you switch push notifications on.",
    ],
  },
  {
    title: "Who can see it",
    items: [
      "You see all of your own information.",
      "A doctor sees your record only after you give them a one-time code, only for a short time, and you are told each time. Every opening is logged. A doctor who is offered or accepts a home visit sees only what that visit needs: your name, phone and address only after they accept, and only while the visit is live.",
      "Administrators manage accounts and doctor approvals and see counts, alerts and the audit log. They do not read your health record. When one opens a home visit's contact details, that is logged.",
      "Nobody else. We do not sell data and we do not show advertising.",
    ],
  },
  {
    title: "Services that receive some of it",
    items: [
      "Report summaries: when an AI service is switched on, the text of a report is sent to it with names, CNIC numbers, phone numbers and addresses removed first. When it is off, the summary is made by fixed rules on our own server.",
      "Reading text from photographed reports happens on our own server.",
      "Payments: Stripe, in test mode in this prototype. Stripe receives what is needed to take a payment.",
      "E-mail: appointment and password e-mails are sent through Resend. They carry the time and the doctor of an appointment, never the reason for a visit, a diagnosis or anything from your record.",
      "Push notifications on the phone: Expo's push service delivers them. The message says only that something happened (for example \"You have an update about an appointment\"), never what. The details are read inside the app.",
      "Medicine label text comes from the U.S. FDA's public database; no patient data is sent to it. A doctor's registration number is checked on the PMDC public register; nothing about patients is sent to it.",
    ],
  },
  {
    title: "AI-written summaries (MedGemma)",
    text: [
      "When it is switched on, the wording of the Key findings paragraph in a doctor's clinical summary is written by MedGemma, a model made by Google, that runs on our own server. Nothing about you is sent to Google or to any outside service for this: names, CNIC numbers, phone numbers and addresses are removed first, and the model never leaves our machine.",
      "The paragraph is labelled \"AI-generated (MedGemma), not clinically validated\". It only rewords facts that fixed rules have already found, and it never decides a flag or how serious a finding is. A paragraph that fails our checks (for example it has a number that is not in the facts) is not shown, and the rule-built sentence stays. It is advisory for a doctor to read, not a diagnosis, and Nora MedLink is not a medical device.",
      "MedGemma is used under Google's Health AI Developer Foundations terms of use and prohibited use policy, which also apply to this use of it:",
    ],
    links: [
      { label: "Health AI Developer Foundations terms of use", href: "https://developers.google.com/health-ai-developer-foundations/terms" },
      { label: "Health AI Developer Foundations prohibited use policy", href: "https://developers.google.com/health-ai-developer-foundations/prohibited-use-policy" },
    ],
  },
  {
    title: "On your phone",
    items: [
      "Sign-in tokens are kept in the phone's secure storage, on that device only.",
      "Health and contact screens block screenshots and screen recordings.",
      "A patient's own record can be read offline from a copy in the app's private storage. It holds the profile, health record, weight, height, readings, medicines and prescriptions, never reports. It is deleted when you sign out, ignored if it belongs to someone else, and not used after a day.",
      "The app asks for location only while you ask for a home visit, the camera and photos only to add a report, and notifications only if you switch them on. You can turn each off in the phone's settings.",
    ],
  },
  {
    title: "How long we keep it",
    text: [
      "Read notifications are removed after 90 days. Other information stays while your account exists. This prototype has no button that deletes an account: to have yours and its data removed, ask the project team, and it will be removed.",
    ],
  },
  {
    title: "Your choices",
    items: [
      "Switch push notifications off in the app (Notifications) or in the phone's settings.",
      "Sign out to delete the offline copy from the phone.",
      "Ask a doctor to end your record access at any time, and see who opened your file in your access history.",
    ],
  },
  {
    title: "Not medical advice",
    text: [
      "Summaries, flags, the symptom checker and the medicine check are advisory and are not a diagnosis. In an emergency call 1122 or go to the nearest emergency department. Nora MedLink is not an ambulance or emergency service.",
    ],
  },
  {
    title: "Changes",
    text: ["If this policy changes, this page changes and the date below with it."],
  },
];

/** A valid element id from a section title: an id with spaces would be read by aria-labelledby as several ids. */
function slug(title: string) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function PrivacyPolicy() {
  return (
    <PageContainer narrow className="py-12 lg:py-16">
      <p className="section-eyebrow">Privacy</p>
      <h1 className="mt-3 text-4xl font-semibold leading-tight tracking-tight text-ink sm:text-5xl">Privacy policy</h1>
      <p className="mt-3 text-sm text-ink-muted">For the Nora MedLink website and phone app. Updated {POLICY_UPDATED}.</p>

      <div className="mt-10 space-y-10">
        {POLICY.map((section) => (
          <section key={section.title} aria-labelledby={`policy-${slug(section.title)}`}>
            <h2 id={`policy-${slug(section.title)}`} className="text-xl font-semibold text-ink">
              {section.title}
            </h2>
            {section.text?.map((paragraph) => (
              <p key={paragraph} className="mt-3 text-base leading-7 text-slate-600">
                {paragraph}
              </p>
            ))}
            {section.items ? (
              <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-7 text-slate-600">
                {section.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ) : null}
            {section.links ? (
              <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-7">
                {section.links.map((link) => (
                  <li key={link.href}>
                    <a href={link.href} target="_blank" rel="noopener noreferrer" className="font-medium text-brand-blue hover:underline">
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}
      </div>
    </PageContainer>
  );
}
