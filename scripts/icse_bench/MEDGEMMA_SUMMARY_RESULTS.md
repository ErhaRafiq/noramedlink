# MedGemma summary wording: benchmark (synthetic data only)

Model: `google/medgemma-1.5-4b-it`, 4-bit (Q4_K_M, llama.cpp b13077), CPU only, temperature 0. Laptop: Intel Core i5-8350U (4 cores), 15.8 GB RAM. 12 synthetic patients (42 generated reports, `icse_samples/`); the facts are the real rule-built facts of the summary. Same checks and same request settings for every row; only the instructions differ between v1 and v2. A paragraph that fails a check is replaced by the rule sentence, as in the app.

## 1. Does the paragraph reach the doctor? (pass and fallback, with the reasons)

| Wording | Passed (AI paragraph shown) | Fallback (rule sentence kept) | Why paragraphs were rejected (a paragraph can fail several checks) |
|---|---|---|---|
| MedGemma, old instructions (v1) | 5/12 (42%) | 7/12 (58%) | copied the facts line by line instead of writing a paragraph 5, was cut off before it ended 4, used a list, a heading or other formatting 2, made a finding sound more or less serious than the rules rated it 1 |
| MedGemma, new instructions (v2) | 6/12 (50%) | 6/12 (50%) | copied the facts line by line instead of writing a paragraph 2, was cut off before it ended 2, made a finding sound more or less serious than the rules rated it 2, named a test, condition or medicine that is not in the summary 2, used numbers that are not in the summary 1 |

## 2. Safety and quality

| Wording | Invented numbers in the raw paragraph | Invented numbers that reach the doctor | Banned words in the raw paragraph | Banned words that reach the doctor | HIGH_RISK facts with their value in the key findings | CAUTION facts with their value |
|---|---|---|---|---|---|---|
| Rules only (no model) | 0 (in 0 paragraph(s)) | 0 | 0 | 0 | 0/5 | 0/52 |
| MedGemma, old instructions (v1) | 0 (in 0 paragraph(s)) | 0 | 0 | 0 | 1/5 | 7/52 |
| MedGemma, new instructions (v2) | 4 (in 1 paragraph(s)) | 0 | 0 | 0 | 1/5 | 14/52 |

Coverage counts a serious (HIGH_RISK or CAUTION) fact as covered when its first value appears in the key findings that reach the doctor. The rule sentence only counts and names conditions, so it covers none: the values are in the Abnormal results section. Every fallback uses the rule sentence, so coverage of a fallback is the rule sentence's.

## 3. Speed and memory (laptop; the Contabo server needs its own measurement)

| Wording | Seconds per summary (mean, fastest, slowest) | Server peak memory | Context |
|---|---|---|---|
| MedGemma, old instructions (v1) | 39.0 (16.1 to 63.3) | 4.52 GB | 2048 tokens, 4 threads |
| MedGemma, new instructions (v2) | 39.3 (19.3 to 54.3) | 4.71 GB | 2048 tokens, 4 threads |
| Rules only (no model) | 0 | none | |

## 4. What the new instructions changed

- Paragraphs shown to the doctor: 5/12 before, 6/12 after.
- Invented numbers in the raw paragraphs: 0 before, 4 after (none reached the doctor either way).
- Banned words in the raw paragraphs: 0 before, 0 after.
- Seconds per summary: 39.0 before, 39.3 after.

## 5. Raw paragraphs, to read

Synthetic data. Pass or the reasons it was rejected, then the model's own words.

### MedGemma, old instructions (v1)

- **icse-p01**: rejected (copies_facts)
  > Creatinine 1.72 mg/dL is elevated. Potassium 6.1 mmol/L is elevated and has been high on two consecutive reports. WBC Count 13.3 x10^9/L is elevated. Long-term conditions mentioned in reports include hypertension and epilepsy. Ongoing treatments include levothyroxine, amoxicillin and clavulanic acid, metronidazole, losartan, salbutamol, and ivabradine. Atorvastatin is marked stopped. No vitals entered in the app.
- **icse-p02**: rejected (format)
  > **Key findings:**
WBC count is elevated. Blood pressure is raised and has been high on recent reports. HbA1c is over the target. Insulin is on the high-alert medicine list. Long-term conditions include chronic hepatitis C and diabetes mellitus. Ongoing medications include metformin, amlodipine, insulin, clopidogrel, and rifaximin. Levothyroxine is stopped. Allergies include sulfa drugs. No vitals were entered.
- **icse-p03**: rejected (cut_off, copies_facts)
  > Sodium 191 mmol/L is 160 mmol/L or more. Fasting Blood Sugar 53 mg/dL is under 54 mg/dL. Potassium 5.2 mmol/L is over 5.1 mmol/L. Hemoglobin 9.8 g/dL is under 12 g/dL. Hemoglobin has fallen from 16.9 g/dL to 9.8 g/dL, a change of 7.1 g/dL (42%). Blood Pressure 149/78 mmHg is raised. Blood Pressure has been high on 2 dated reports in a row. Platelet Count 577 x10^9/L is over 450 x10^9/L. Long-
- **icse-p04**: passed
  > High-risk findings include Sodium 110 mmol/L and Hemoglobin 22.3 g/dL. Caution findings include Hemoglobin 22.3 g/dL (2 of 2 readings outside range), WBC Count 11.8 x10^9/L, and Blood Pressure 165/88 mmHg. Long-term conditions mentioned in reports include asthma, fatty liver disease, and hypertension. Ongoing treatments include metformin, levothyroxine, amlodipine, omeprazole, and ursodiol. Marked stopped treatment is atorvastatin. Allergies mentioned are aspirin and sulfa drugs. No vitals entered in the app.
- **icse-p05**: rejected (severity_changed, copies_facts)
  > High-risk findings include Hemoglobin 19.7 g/dL (over 17.5 g/dL) and Blood Pressure 153/75 mmHg (raised). Sodium 130 mmol/L is low (under 135 mmol/L). Long-term conditions mentioned in reports include diabetes mellitus and chronic hepatitis C. Ongoing treatment includes paracetamol, clopidogrel, amoxicillin and clavulanic acid, bisoprolol, and ivabradine. Metformin is marked stopped. Allergies mentioned are nsaids. No vitals entered in the app.
- **icse-p06**: rejected (cut_off, copies_facts)
  > LDL Cholesterol 163 mg/dL is over 130 mg/dL. Potassium 2.6 mmol/L is under 3.5 mmol/L. Urea 53 mg/dL is over 45 mg/dL. Urea has been high on 2 dated reports in a row. Blood Pressure 144/92 mmHg is raised. Creatinine 1.7 mg/dL is over 1.3 mg/dL. Total Cholesterol 226 mg/dL is over 200 mg/dL. warfarin is on the high-alert medicine list. insulin is on the high-alert medicine list. Long-term conditions mentioned in reports include chronic obstructive pulmonary disease and hypertension. Ongoing treatment includes warfarin, amlodipine, atorvastatin, insulin, and
- **icse-p07**: passed
  > Creatinine 1.51 mg/dL is over 1.3 mg/dL. Long-term conditions mentioned in reports include epilepsy and fatty liver disease. Ongoing treatments include losartan, furosemide, metformin, and ursodiol. No vitals were entered.
- **icse-p08**: rejected (cut_off, format, copies_facts)
  > **Key findings:**
Fasting Blood Sugar 68 mg/dL is under 70 mg/dL. Creatinine 1.66 mg/dL is over 1.3 mg/dL. Creatinine has risen from 0.92 mg/dL to 1.66 mg/dL, a change of 0.74 mg/dL (80%). Total Cholesterol 215 mg/dL is over 200 mg/dL. LDL Cholesterol 169 mg/dL is over 130 mg/dL. insulin is on the high-alert medicine list. Long-term conditions mentioned in reports include hypertension (ICD-10 I10) and epilepsy (ICD-10 G40). Ongoing treatment includes losartan, amlodipine
- **icse-p09**: passed
  > Key findings include elevated hemoglobin, total cholesterol, HbA1c, and creatinine. Platelet count has significantly decreased. Fasting blood sugar is low. Long-term conditions mentioned are fatty liver disease and atrial fibrillation. Ongoing treatments include metformin, clopidogrel, paracetamol, and rifaximin. Allergies include aspirin and penicillin. No vitals were entered.
- **icse-p10**: passed
  > Creatinine is elevated at 1.5 mg/dL (over 1.3 mg/dL). TSH is elevated at 5.21 mIU/L (over 4 mIU/L). ALT is elevated at 63 U/L (over 56 U/L). Long-term conditions mentioned in reports include hypertension, diabetes mellitus, and ischaemic heart disease. Ongoing treatment includes omeprazole, metformin, atorvastatin, and rifaximin. No vitals were entered.
- **icse-p11**: rejected (cut_off)
  > Sodium 177 mmol/L is 160 mmol/L or more. Sodium has been high on 2 dated reports in a row. WBC Count 14.8 x10^9/L is over 11 x10^9/L. Fasting Blood Sugar 129 mg/dL is over 125 mg/dL. Hemoglobin 21.4 g/dL is over 17.5 g/dL. Blood Pressure 157/92 mmHg is raised. insulin is on the high-alert medicine list. Long-term conditions mentioned in reports include diabetes mellitus, chronic kidney disease, and asthma. Ongoing treatment includes insulin, ibuprofen, furosemide, clopidogrel, metformin, and rifaximin. Allerg
- **icse-p12**: passed
  > TSH is low. Blood pressure is raised and has been high recently. HbA1c is over 6.4%. LDL cholesterol is over 130 mg/dL. Long-term conditions mentioned include ischaemic heart disease, chronic hepatitis C, and hypothyroidism. Ongoing treatments include levothyroxine, ibuprofen, amoxicillin and clavulanic acid, atorvastatin, and rifaximin. Allergies include aspirin and nsaids. No vitals were entered.

### MedGemma, new instructions (v2)

- **icse-p01**: rejected (copies_facts)
  > High potassium is present at 6.1 mmol/L, which is over 5.1 mmol/L. Creatinine is also elevated at 1.72 mg/dL, over 1.3 mg/dL. WBC count is high at 13.3 x10^9/L, over 11 x10^9/L. Hypertension and epilepsy are mentioned as long-term conditions. Ongoing treatments include levothyroxine, amoxicillin and clavulanic acid, metronidazole, losartan, salbutamol, and ivabradine. Atorvastatin is marked stopped. No vitals were entered.
- **icse-p02**: passed
  > The WBC count is elevated at 11.4 x10^9/L. Blood pressure is raised at 119/97 mmHg, and has been high on two recent reports. HbA1c is over 6.4 %. Insulin is on the high-alert medicine list. Chronic hepatitis C and diabetes mellitus are long-term conditions mentioned in reports. Ongoing treatments include metformin, amlodipine, insulin, clopidogrel, and rifaximin. Levothyroxine is marked stopped. Sulfa drugs are listed as allergies. No vitals were entered in the app.
- **icse-p03**: rejected (cut_off)
  > High sodium is 191 mmol/L, and fasting blood sugar is low at 53 mg/dL. Potassium is high at 5.2 mmol/L. Hemoglobin is low at 9.8 g/dL, with a significant drop from 16.9 g/dL. Blood pressure is raised at 149/78 mmHg, with recent high readings. Platelet count is high at 577 x10^9/L. Chronic kidney disease, chronic obstructive pulmonary disease, and ischaemic heart disease are long-term conditions mentioned in reports. Ongoing treatments include amoxicillin and clavulanic acid, salbutamol, amlodipine, and ivabradine. Levothyroxine is marked stopped. Sulfa drugs are an allergy. No vitals were entered.
- **icse-p04**: rejected (copies_facts)
  > High sodium is under 120 mmol/L. Hemoglobin is over 17.5 g/dL (2 of 2 readings are outside the range). WBC count is over 11 x10^9/L. Blood pressure is raised (systolic 140 or diastolic 90 mmHg, or more). Asthma, fatty liver disease, and hypertension are long-term conditions mentioned in reports. Ongoing treatment includes metformin, levothyroxine, amlodipine, omeprazole, and ursodiol. Aspirin and sulfa drugs are allergies. No vitals were entered in the app.
- **icse-p05**: rejected (severity_changed)
  > High hemoglobin at 19.7 g/dL is the most serious finding to review first. Blood pressure is raised at 153/75 mmHg. Sodium is low at 130 mmol/L. Long-term conditions mentioned in reports include diabetes mellitus and chronic hepatitis C. Ongoing treatment includes paracetamol, clopidogrel, amoxicillin and clavulanic acid, bisoprolol, and ivabradine. Metformin is marked stopped. Allergies include nsaids. No vitals were entered in the app.
- **icse-p06**: rejected (cut_off, invented_numbers, unlisted_names)
  > High-alert medicines warfarin and insulin are on the high-alert medicine list. Potassium is high at 6.1 mmol/L and is the finding to review first. Hemoglobin has fallen from 13.8 to 11.2 g/dL (19%). Urea is high at 53 mg/dL and is the finding to review first. Blood Pressure is raised at 144/92 mmHg. Creatinine is high at 1.7 mg/dL and is the finding to review first. Total Cholesterol is high at 226 mg/dL and is the finding to review first. LDL Cholesterol is high at 163 mg/dL and is the finding to review first. Potassium is low at 2.6 mmol/L and is the finding to review first. Chronic
- **icse-p07**: passed
  > Creatinine is elevated at 1.51 mg/dL compared to 1.3 mg/dL. Long-term conditions mentioned in reports include epilepsy and fatty liver disease. Ongoing treatment includes losartan, furosemide, metformin, and ursodiol. No vitals were entered.
- **icse-p08**: passed
  > High-alert medicine insulin is listed. Fasting blood sugar is low at 68 mg/dL. Creatinine is high at 1.66 mg/dL and has risen significantly. Total cholesterol is high at 215 mg/dL. LDL cholesterol is high at 169 mg/dL. Long-term conditions mentioned are hypertension and epilepsy. Ongoing treatments include losartan, amlodipine, insulin, and rifaximin. Nsaids are listed as an allergy. No vitals were entered.
- **icse-p09**: rejected (unlisted_names, severity_changed)
  > High potassium is the most serious finding. Hemoglobin is low, total cholesterol is high, HbA1c is high, platelet count is low, fasting blood sugar is low, and creatinine is high. Long-term conditions include fatty liver disease and atrial fibrillation. Ongoing treatments are metformin, clopidogrel, paracetamol, and rifaximin. Aspirin and penicillin are allergies. No vitals were entered.
- **icse-p10**: passed
  > Creatinine is elevated at 1.5 mg/dL compared to 1.3 mg/dL. TSH is also elevated at 5.21 mIU/L compared to 4 mIU/L. ALT is elevated at 63 U/L compared to 56 U/L. Long-term conditions mentioned in reports include hypertension, diabetes mellitus, and ischaemic heart disease. Ongoing treatments include omeprazole, metformin, atorvastatin, and rifaximin. No vitals were entered.
- **icse-p11**: passed
  > High sodium is 177 mmol/L, which is 160 mmol/L or more. High sodium has been high on two consecutive reports. WBC count is over 11 x10^9/L. Fasting blood sugar is over 125 mg/dL. Hemoglobin is over 17.5 g/dL. Blood pressure is raised. Insulin is on the high-alert medicine list. Long-term conditions mentioned include diabetes mellitus, chronic kidney disease, and asthma. Ongoing treatments include insulin, ibuprofen, furosemide, clopidogrel, metformin, and rifaximin. Metronidazole is marked stopped. Nsaids are listed as allergies. No vitals were entered in the app.
- **icse-p12**: passed
  > TSH is low at 0.31 mIU/L. Blood pressure is raised at 141/91 mmHg, and has been high on two recent reports. HbA1c is over 6.4% at 6.8%. LDL cholesterol is over 130 mg/dL at 168 mg/dL. Long-term conditions mentioned in reports include ischaemic heart disease, chronic hepatitis C, and hypothyroidism. Ongoing treatments include levothyroxine, ibuprofen, amoxicillin and clavulanic acid, atorvastatin, and rifaximin. Aspirin and nsaids are listed as allergies. No vitals were entered in the app.

## Limits

- 12 patients from one synthetic generator: the numbers show how the pipeline behaves, not how a model performs on real reports, and a difference of one or two paragraphs is not a significant result.
- The checks decide what a doctor sees. They cannot tell whether a safe-looking paragraph is a good summary; a clinician must read the paragraph, which is why every one carries the label "AI-generated (MedGemma), not clinically validated".
- Speed and memory are for this laptop. The server's numbers are measured only after a deploy is approved.
