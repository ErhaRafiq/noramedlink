# Nora MedLink phone app: user guide

For patients and doctors. The app is a final-year project: it gives advice only and is not a diagnosis. **In an emergency call 1122.**

## Getting started

1. Install the app and open it. Choose **Sign up** and pick **Patient** or **Doctor**, or **Sign in** if you have an account.
2. Confirm your e-mail: open the link in the message we send you (it opens the app). You can ask for another one from the banner.
3. Doctors: an administrator checks your registration before you appear to patients. The banner says "waiting for review" until then.
4. On the Account tab you can switch on **unlock with fingerprint or face**. The app then locks itself when it has been away for two minutes.
5. **Forgot your password?** Use the link on the sign-in screen. A code arrives by e-mail.

## For patients

The tabs are Home, Health, Doctors, Reports and Account. The bell on Home shows how many notifications are unread.

**Home** shows your allergies, today's medicines, your next appointment, your latest readings and anything your reports flagged to ask a doctor about.

**Health**
- *Health record*: add allergies, long-term conditions, diagnoses and family history. Allergies and conditions are used by the medicine check, so use plain names.
- *Weight, height and BMI*, and *blood pressure and sugar*: add a reading and see the chart. The app shows your numbers; it does not say whether they are good or bad. Ask your doctor.
- *Medicines and reminders*: add a medicine and a reminder time. The reminder rings on this phone; the lock screen says only "Time for your medicine".
- *My prescriptions*: what your doctors have written, with cancelled ones marked.
- *Share my record with a doctor*: makes a one-time code. Give it to the doctor you are seeing; it works once and opens your record for a short time. You are told when it is used.

**Doctors**
- Search and filter doctors (specialty, type of visit, city, fee, rating, gender, "PMDC verified"). "PMDC verified" means the registration number was found on the PMDC register; it does not say the doctor is good. A "demo" label means the doctor is made up for the demonstration.
- Open a doctor to see their times and reviews. **Book** by choosing the type of visit, a day and a time (clinic time, PKT), and a reason. You can add your one-time code so the doctor sees your record.
- **My appointments**: join an online visit (the button appears 15 minutes before the start), move, cancel, rate after the visit, and pay.
- **Payments**: pay on Stripe's page in your browser (test mode in this project, so use Stripe's test card). Receipts are listed under Payments.
- **Recommend a specialist**: describe how you feel in your own words. It suggests which kind of doctor to see first. If you describe a warning sign it shows only the emergency message and a button to call 1122.
- **Home visits**: for a problem that is not an emergency. Answer the safety questions (a "yes" to any shows the emergency message and nothing is sent), share your location or type it, add your address and phone, and either let the app match a doctor or choose one. The request page updates by itself; you can cancel until the doctor arrives. The doctor's arrival time is their own estimate.

**Reports**: add a report from the camera, gallery or files (PDF, image or Word, up to the size shown). It is read and explained in simple words. Open a report to see its summary, ask questions about it, view the original file, correct the text, rename or delete it. Summaries are advice, not a diagnosis.

**Notifications** (the bell): read, mark as read, remove, and switch **push notifications** on or off for this phone. A push says only that something happened; open the app to read it.

**Offline**: your own record (not reports) can be read with no connection from a private copy on the phone. It is deleted when you sign out.

## For doctors

The tabs are Today, Patients, Visits and Account.

- **Today**: your appointments. For an online visit, **Add meeting link** (it must start with `https://`; the patient sees it from 15 minutes before). Mark a visit **completed**, **no-show** or **cancelled**.
- **Patients**: type the patient's one-time code to open their record for a short time. The record shows their health record, weight and height, readings (as entered, without a verdict), medicines, reports and prescriptions. **End access** closes it. When the time runs out the record closes by itself.
- **Write a prescription**: add medicines (suggestions appear as you type), choose **Check for safety**, read the alerts (what, why, what to do, the source) and any alternatives, and give a written reason for each high-risk alert. Then **Confirm prescription**. The check is advice from fixed rules and a demo knowledge base; you decide. "No rule alerts" does not mean safe.
- **Visits**: home-visit requests wait for your answer for a few minutes and show no name, phone or address until you accept. After accepting, use **I am on the way**, **I have arrived**, **Visit finished**, then write the closing note. **Emergency referral** tells the patient to call 1122.
- **Account → Weekly hours**: the times patients can book. **Visits → Settings**: switch home visits on, set how far you will travel, your base place and your fee.

## Your privacy on the phone

Health screens block screenshots. Sign-in details sit in the phone's secure storage. Location is asked for only while you ask for a home visit. Read the full policy on the website's Privacy page.

## If something goes wrong

- *"Cannot reach Nora MedLink"*: check the connection and press Try again; you stay signed in.
- *Too many requests*: wait the time the message gives.
- *A code does not work*: ask the patient for a new one; each works once and for a short time.
- *No push arrives*: check Notifications in the app and the phone's notification settings; push needs an installed build, not Expo Go.
