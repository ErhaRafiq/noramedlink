# Consultation decision support, stages 4 to 6 (medicine options)

Status: demonstration for a final-year project. **Advisory only, not clinically reviewed, not clinically validated, not an
approved formulary, and nothing here prescribes.** The treating doctor decides everything.

This project **trains no model**. It uses and evaluates pretrained models (OCR, BioBERT, MedGemma wording) and fixed rules. Stages
4 to 6 use no model at all: a transparent, source-linked, rule-based design.

## What was built

Stages 1 to 3 (history retrieval, patient context, entity extraction, ICD-10-CM mapping, the doctor's confirmation) are described
in `AGENTS.md`. Stages 4 to 6 follow a confirmed diagnosis:

```
confirmed ICD-10-CM code ──► pathway (six) ──► gates (no medicine / refer / outside the pathway)
        ──► eligibility per option (tri-state: met / not met / unknown) ──► safety filter (MSCIE)
        ──► transparent ranking (safety group first) ──► the doctor selects or rejects ──► logged
```

| Part | Where |
|---|---|
| Knowledge base: pathways, gates, medicine rows with sources | `services/knowledge/data/consult_*.csv`, loader `services/consult/pathways.py`, data card in that folder's `README.md` |
| Eligibility rules (tokens, tri-state) | `services/consult/rules.py` |
| Safety filter | `services/consult/safety.py` on top of `services/mscie/engine.py` (new function `check_class`, additive) |
| Ranking | `services/consult/ranking.py`, weights `consult_ranking_weights.csv` |
| Orchestration (no database) | `services/consult/candidates.py` |
| Governance (runs, decisions, log, policy) | `services/consult/governance.py`, table `consultation_candidate_runs` (migration 0032, local only until the Neon backup), rows in `consultation_events` and the audit log |
| Endpoints | `POST/GET /doctor/patients/{id}/consultations/{cid}/candidates`, `POST .../candidates/{run}/decision` |
| Source check | `scripts/verify_consult_sources.py` |

### The pathways (each answers to ICD-10-CM codes confirmed by the doctor)

Primary hypertension (I10, NICE NG136 step 1); type 2 diabetes (E11, NG28 metformin plus SGLT-2 and the chronic kidney disease
section); uncomplicated lower UTI in non-pregnant adult women (N39.0, N30.00, N30.01, NG109 table 1); acute sore throat (J02.9,
J03.90, NG84); uninvestigated dyspepsia (K30, CG184); dyspepsia with a positive H. pylori test (B96.81 plus the doctor entering a
positive test, CG184 1.9.4 to 1.9.6). Any other code, for example J06.9, returns "unsupported diagnosis" and no options.

### What a result can be

`candidates`, `no_candidate` (for example NICE NG84 "Do not offer an antibiotic prescription" at FeverPAIN 0 or 1 or Centor 0 to
2), `refer` (hospital, same-day specialist, another guideline), `outside_pathway` (pregnancy or a man for the UTI pathway; heart
failure, cardiovascular disease or obesity for diabetes), `needs_information` and `unsupported_diagnosis`. A diagnosis does not
have to lead to a medicine, and the code does not assume it does.

### Every option shows

Name, the guideline's own tier wording ("Offer", "Consider", "First choice"), why it applies (each condition with its reason), what
is missing, the checks the doctor must confirm, the safety status and the rule behind it, ranking factors, and its sources:
organisation, document, section or recommendation number, date, link and a verbatim quote, plus where the same medicine is on the
WHO list and the Pakistani notification of it.

### Safety statuses (the five names asked for)

| Status | When |
|---|---|
| Contraindication detected | an allergy or a lab/condition contraindication rule of severity contraindicated or major (for example metformin with eGFR below 30, an ACE inhibitor with potassium above 5.5). The option is unranked and cannot be selected here. |
| Interaction warning | an interaction with a current medicine (the curated rules, and the DDInter pairs behind them) |
| Review required | a medicine the safety tables do not know, a recommendation that names only a class (checked as a class), or a moderate rule |
| Insufficient patient information | an input the check needs is missing or too old (allergy list, an eGFR older than 90 days, an assessment answer) |
| No rule triggered | the checks ran and no rule fired. It always says this is not a statement that the medicine is safe. |

A check that could not run is never shown as clean: an unknown medicine, a class, a missing allergy list and a missing or stale
kidney value each prevent "No rule triggered". Only the allergy, interaction, duplicate-class and condition/lab contraindication
rules that already exist are used. There is no adverse-event model and no numeric risk score.

### Ranking

A fixed weighted sum of six factors, each shown with value, weight and contribution: guideline tier, safety, patient fit,
information, previous response, simplicity (`consult_ranking_weights.csv`, sums to 1, an app rule (demo)). It is not learned and
not a probability. **Safety groups come first**: options are ordered by safety group (no rule triggered, review required,
insufficient information, interaction warning) and then by score, so a high score never lifts an option over a clearer one, and an
option with a contraindication is not ranked.

The existing ranker (`services/mscie/alternatives.py`, `ranking_weights.csv`) was inspected and left untouched: it ranks substitutes
for one flagged medicine (renal fit and so on). The new ranker reuses its `_previous` helper so a previous good or bad response is
read the same way. LightGBM, LambdaRank and SHAP were **not built**.

### DARP governance: what existed and what was added

There was no DARP module in the repository to retain: a search found none. The requirements were met by a thin layer on what did
exist (the medication check's written-reason rule, the audit log, `consultation_events`):

| Requirement | How it is met | Test |
|---|---|---|
| Human clinician confirmation | options only for a diagnosis the doctor confirmed; each option is "selected for consideration" by the doctor, who confirms every listed check | acceptance, `test_consult_candidates.py` |
| Mandatory review policies | every option has `mandatory_review`; any status other than "No rule triggered" needs a written reason of at least 20 characters; contraindicated options and options with missing information cannot be selected | acceptance |
| Decision log and audit trail | each run is a row kept exactly as shown; each decision is an append-only `consultation_events` row and an audit row (`consult.candidates`, `consult.candidate_decision`) | acceptance |
| No automatic prescribing | nothing in `services/consult` imports or creates a prescription (a unit test scans the imports); a decision creates no `Prescription` (acceptance counts rows) | both |
| Traceability | every displayed option carries a cited primary source with a quote | `test_every_displayed_option_traces_to_a_cited_source` |

Prescribing stays in the prescription form, which checks the medicine again and asks for a written reason on a high-risk alert.

## What is tested

Backend unit tests (`backend/tests/test_consult_candidates.py`): table schemas; ICD-10-CM codes exist; every token readable; no
dose stored; no trained-model library imported; missing patient data (a lab missing or old, pregnancy or allergy not recorded, an
assessment answer not entered); contraindication (metformin with a low eGFR, ACE inhibitor with high potassium); interaction
warning (warfarin with an H. pylori regimen); unsupported diagnosis; no-candidate outcomes (a low sore throat score); referral
gates; outside-pathway patients; a medicine the tables do not know is never clear; safety before ranking; the score is the
weighted sum of its shown factors; traceability of every displayed option. Acceptance tests cover the endpoints, access (401, 403,
ownership), the decision rules, the log, the audit and that no prescription is created.

Source quotes: `scripts/verify_consult_sources.py` checked all 79 quote fragments against the saved source texts on 2026-12-15
with no problem. The source texts are not in the repository; the script says how to fetch them.

## What remains a demonstration

- The knowledge base is six pathways, one guideline each, in the guideline's wording at the dates shown. It is not a formulary. It
  covers step 1 hypertension only, and for diabetes only the sections named above. Doses, durations and monitoring are not stored.
- The safety tables cover a short list of medicines (see `medicines.csv`). Most antibiotics here are not in them, so those options
  say "Review required: not fully covered by the safety tables". That is the honest result, not an omission to fix quietly.
- Eligibility reads the record as the medication check reads it. A condition that is not recorded counts as "not on the record", not
  as "absent". Type of diabetes, family origin, FeverPAIN or Centor scores, H. pylori result and the like are entered by the doctor.
- The DRAP list is a scan read by OCR; its rows need a person to check them against the page image.
- The category rule "a woman of 12 to 55 with no pregnancy status is unknown" and the factor values in the ranking are app rules (demo).

## What needs qualified clinician review before any real use

Every knowledge-base row against the current guideline and local availability and resistance data; the choice of pathways; the
wording of tiers and exclusions; the safety tables; the ranking weights; the thresholds (an eGFR older than 90 days is not used); and
the policy of what a doctor must confirm. None of this has been reviewed by a clinician.

## DRAP registration numbers

Each option carries a `drap` view from `consult_drap_registrations.csv`. The file has no numbers yet: `status` is `not_verified` (text "DRAP registration not verified"), `not_applicable` for a class or regimen, or `verified` once a person has entered brand, strength, form, number, date and their name from DRAP's Registered Drugs Index. The Index is never scraped (no published download, API or licence; DRAP calls it provisional and takes no responsibility for it), and DRAP's disclaimer travels with every view. A number is never guessed or copied from another source.
