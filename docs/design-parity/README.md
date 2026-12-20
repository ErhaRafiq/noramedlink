# Design parity: website and phone app

Design only. No data, API, logic or wording of data was changed. The website is the source of truth.

**How the app is built:** React Native with Expo (expo-router, `mobile/`), separate from the Next.js website. They cannot
import each other's files, so the tokens are kept in step by a test instead of one shared file:
`mobile/src/constants/web-parity.test.ts` reads `tailwind.config.js` and `app/globals.css` and fails if the colours or the
corner radii in `mobile/src/constants/theme.ts` drift from the website's.

`before-app-home.jpg` and `before-web-overview.jpg` are the two screenshots that started this (the app before the change,
and the website on a phone). They are the baseline. **After** pictures of the app need a phone or emulator, which the
automated tools here do not have: take one on the new build and add it next to them.

## Differences found, and what was done

| Area | Website | App before | Now |
|---|---|---|---|
| Colours | rose `#C42F7A`, blush page, plum text | same palette (earlier pass) | same, and now checked by the parity test |
| Corner radius | cards 24, controls 16, buttons and chips pill | cards 12, controls 8 | cards 24, controls 16, pill buttons |
| Primary button | rose gradient pill with a darker bottom edge that it presses down onto | flat rectangle | same gradient pill with the 3D edge |
| Outline button | white pill, soft pink edge, small bottom shadow | square outline | pill with the pink edge |
| Cards | white, soft pink border, soft shadow | white, thin border, no shadow | same border and shadow |
| Chips / badges | tinted pill (Caution amber, Normal green) | outlined, grey fill | tinted pill in the tone's colour |
| Section titles | bold plum, larger | small grey label | bold plum title |
| Header | logo mark and "Nora MedLink", A A A text size, bell with count, rose "+ Book" | a "Hello" title and a text button | logo, name, A A A, bell with count and "+ Book" at the top of each tab's first screen (controls move to a second row under about 420 dp wide) |
| Help chat | rose "Help chat" pill with a robot icon, bottom right | round icon-only button, over the tab bar | the pill, placed above the tab bar; scrolling screens get extra room at the bottom so it never covers the last item |
| Fonts | Nunito text, Poppins headings | same | same |

## Still different (on purpose or not done)

- **Navigation structure.** The website has one sidebar list of about 11 sections (Overview, Doctor access, Vitals,
  Today's medicines, My reports, Health flags, ...). On a phone it shows them as a scrolling row of chips at the top, with
  no bottom bar. The app uses five bottom tabs (Home, Health, Doctors, Reports, Account) with the same sections grouped
  inside them. Matching the website one-to-one would mean replacing the tab structure; it was not done.
- **Icons.** The website uses Lucide icons, the app uses Ionicons (and one MaterialCommunityIcons robot). Same style
  (outline) but not the same drawings.
- **Other screens.** The header and Help chat pill are on the first screen of every tab. Deeper screens (vitals,
  medicines, reports detail, booking) follow the new buttons, cards and chips but their layout was not re-ordered to match
  the website's page by page.
- **Streak and cycle screens** keep their own playful layouts (the cycle pages on the website do too).
- **Doctor and admin.** Doctors get the same header without "+ Book". Admin stays web only.
- **Data, not design.** The Health flags card on the phone shows the report's own title. One test report is titled with
  a long number, so that is what appears. It is the report's title, not a layout fault.
