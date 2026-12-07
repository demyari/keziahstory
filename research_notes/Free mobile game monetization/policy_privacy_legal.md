# Policy, privacy and legal requirements for monetizing a free Android game (ads and in-app purchases), 2025-2026

Scope: a solo developer (individual, not a company) based in New Zealand, publishing a free casual 3D physics game worldwide on Google Play. The game may appeal to children but is not made for them, has multiplayer over public MQTT relays and WebRTC, must work offline, and today collects no personal data.

**How these notes were gathered, and their limits (read first):**
- Research date: 7 December 2026. This is research, not legal or tax advice.
- In this session, page fetching was blocked for every site tried, including support.google.com, developers.google.com, ird.govt.nz, commission.europa.eu and law-firm sites. Every finding below therefore comes from **search-result summaries of the named pages, not from reading the full pages**. Each citation names the page the claim came from. Before acting on any point, open the cited primary page and check it.
- The labels used: **[CURRENT]** means in force or announced for late 2026. **[OLDER]** means the source is from before 2025 and was not confirmed as still current. **[UPCOMING]** means announced for a future date.
- Where a professional is needed, the item says **[ASK A PROFESSIONAL]**.

---

## 1. Google Play: Families policy, target audience and the age settings

### Takeaway
If the declared target audience includes under-13s (or the local age of consent), the Families policy applies. Ads must then come only from Families self-certified ads SDK versions, and a mixed audience needs a neutral age screen. A developer can declare 13+ to stay out of Families, but Google reviews that declaration. Child-appealing art in the store listing can lead to rejection or a forced re-declaration, and misrepresenting the audience can get the app removed or suspended.

### Cited Findings
- **Child-only audience [CURRENT]:** an app whose audience is only children must use only ads SDK versions that have self-certified compliance with Google Play policies. — [Families Self-Certified Ads SDK Policy](https://support.google.com/googleplay/android-developer/answer/12918983); [Families policy](https://support.google.com/googleplay/android-developer/answer/9893335?hl=en)
- **Mixed audience (children and older users) [CURRENT]:** "you must implement age screening measures, such as a neutral age screen, and make sure that ads shown to children come exclusively from Google Play self-certified ads SDK versions." — [Families policy](https://support.google.com/googleplay/android-developer/answer/9893335); [Manage target audience and app content settings](https://support.google.com/googleplay/android-developer/answer/9867159?hl=en)
- One Google page says apps with both children and adults in the audience that are not in the Designed for Families program may use non-certified ads SDKs to serve ads only to users over 13. — [Families policy (en-GB)](https://support.google.com/googleplay/android-developer/answer/9900633?hl=en-GB)
- **Mediation:** to mediate through AdMob in a Families app, the mediation group must be configured to use only Families self-certified ads SDKs. — [AdMob help 6223431](https://support.google.com/admob/answer/6223431?hl=en)
- **Self-certified SDK duties:** certified SDKs must make all ads shown to child users follow the Families ad-format requirements, must have a way (such as a visual watermark) to identify their ad creatives, and must respond to Google's information requests. The developer stays responsible for every SDK version in the app being compliant. — [Families Self-Certified Ads SDK Policy](https://support.google.com/googleplay/android-developer/answer/12918983?hl=en)
- **Self-certification programme status is unclear:** one Google page says the programme is not accepting new SDK applicants, and an older version said the window would reopen in 2025. This affects which SDKs exist on the list, not the developer's duty. — [Families Self-Certified Ads SDK Policy](https://support.google.com/googleplay/android-developer/answer/12918983)
- **Choosing 13+ while the listing looks child-oriented [CURRENT]:** "If your app is not primarily designed for children under 13 but your listing contains marketing elements that suggest otherwise (such as youthful animation or young characters in the graphic assets), Google Play may reject your app." The fixes offered are to remove those marketing elements, or to change the target age group to include under-13s (which brings in the Families policy). — [Manage target audience and app content settings](https://support.google.com/googleplay/android-developer/answer/9867159)
- **Google checks the declaration [CURRENT]:** "Google Play reserves the right to conduct its own review of the app information that you provide to determine whether the target audience that you disclose is accurate." Child-oriented imagery and terminology "may impact Google Play's assessment of your declared target audience." — [Manage target audience and app content settings](https://support.google.com/googleplay/android-developer/answer/9867159)
- **Consequences [CURRENT]:** "Misrepresentation of any information about your app in the Play Console, including in the Target Audience and Content section, may result in removal or suspension of your app." For apps whose audience includes children, failing the Families requirements may also lead to removal or suspension. — [Manage target audience and app content settings](https://support.google.com/googleplay/android-developer/answer/9867159); [Families policy](https://support.google.com/googleplay/android-developer/answer/9893335)
- **[UPCOMING] Families expansion:** the Families policy page notes a change, effective 26 August 2026, that prohibits developers of anonymous chat apps from targeting children. — [Families policy](https://support.google.com/googleplay/android-developer/answer/9893335) (via search summary)
- Google's general guide for child and family apps. — [Creating apps and games for children and families](https://developer.android.com/families)

### Inferences
- The realistic choice for this game is to declare a **13+ target audience** and keep the store listing, icon and screenshots free of "made for young children" signals. That keeps it out of the Families requirements and lets it use ordinary AdMob. If Google's review decides the game appeals to children, the fallback is a mixed audience with a neutral age screen, certified SDKs only, and child-safe ad formats for players who say they are under 13.
- A 13+ declaration does not remove COPPA or GDPR child duties if the developer actually knows a player is a child (see section 6). The neutral age screen also helps with those laws.
- The anonymous-chat rule (Aug 2026) matters only if the multiplayer ever adds free-text or voice chat. A game that passes only physics state over relays should not count as chat, but this was not confirmed.

### Gaps
- Could not read the full Families policy text, so the exact list of child-ad rules (ad formats, no interest-based ads to children, limits on identifiers such as the Android advertising ID in child-directed apps) was not confirmed in this session. From prior knowledge these exist, but they were **not verified**; check [the Families policy](https://support.google.com/googleplay/android-developer/answer/9893335) directly.
- Whether the Families self-certification programme reopened in 2025-2026 was not confirmed.

---

## 2. Google Play: Data safety form when adding AdMob and Play Billing

### Takeaway
Adding the Google Mobile Ads SDK turns "collects no data" into a form that must declare collection and sharing of device or other IDs, IP-derived approximate location, app interactions and diagnostics, for advertising, analytics and fraud prevention. Play Billing generally means declaring Financial info: purchase history. The developer, not Google, answers the form.

### Cited Findings
- **Google Mobile Ads SDK [CURRENT]:** the SDK automatically collects and shares IP address, user product interactions, diagnostic information, and device or account identifiers, for advertising, analytics and fraud prevention. The identifiers are the Android advertising (ad) ID, the app set ID, and, if applicable, identifiers tied to signed-in accounts on the device. — [AdMob: Google Play data disclosure](https://developers.google.com/admob/android/privacy/play-data-disclosure)
- Developers can stop ad ID collection through the app manifest, and users can reset or delete the ad ID in Android settings. — [AdMob: Google Play data disclosure](https://developers.google.com/admob/android/play-data-disclosure?hl=en)
- "As the app developer, you are solely responsible for deciding how to respond to Google Play's Data safety section form." The page also says to consider extra disclosures when using optional SDK features or tests of new features. — [AdMob: Google Play data disclosure](https://developers.google.com/admob/android/privacy/play-data-disclosure)
- The UMP (consent) SDK has its own data-disclosure page. — [UMP: Google Play data disclosure](https://developers.google.com/admob/ump/android/play-data-disclosure)
- **Play Billing:** Google's developer guide lists "Uses Google Play's Billing Library" as an example of how an app may access financial information. — [Declare data use (Android developers)](https://developer.android.com/privacy-and-security/declare-data-use)
- Third-party billing SDK docs say to declare **Purchase history** under Financial info when the app has in-app purchases. — [RevenueCat: Google Play's Data Safety](https://www.revenuecat.com/docs/google-plays-data-safety); [Unity IAP: Google Play data safety](https://docs.unity.com/en-us/iap/privacy-and-consent/google-play-data-safety); [OneSignal data safety guide](https://documentation.onesignal.com/docs/en/google-play-data-safety-requirements.md)
- Google's form guidance: "Only you possess all the information required to complete the Data safety form." — [Play Console help 10787469](https://support.google.com/googleplay/android-developer/answer/10787469)

### Inferences
- Likely new Data safety answers for AdMob with Play Billing: Data collected and shared: **Device or other IDs** (advertising, analytics, fraud prevention, security and compliance); **App activity: app interactions**; **App info and performance: diagnostics** (and crash logs if the SDK reports them); **Location: approximate** (derived from IP, check the AdMob page); **Financial info: purchase history** (app functionality). Data encrypted in transit: yes (both SDKs use HTTPS). Map each answer to the current AdMob page before submitting.
- The multiplayer relays already move player traffic (with IP addresses) through third-party MQTT brokers. Whether that needs a Data safety entry today depends on what is sent and whether Play's "ephemeral processing" or "end-to-end" exemptions apply. This should be reviewed at the same time, because a privacy policy that newly lists ad partners should also describe the relays.

### Gaps
- The exact current AdMob table (each data type's "collected" or "shared" and "required" or "optional" values, and whether approximate location is listed) could not be read in full.
- No primary Google page confirming the Billing Library's own Data safety answers was found; the guidance above is from Google's general guide and third-party SDK docs.

---

## 3. Advertising ID permission and the Play payments policy for digital goods

### Takeaway
An app that targets Android 13+ and uses the advertising ID must have the `com.google.android.gms.permission.AD_ID` permission in its manifest (the AdMob SDK merges it in), and must complete the Play Console advertising ID declaration. Digital goods sold inside the game must use Google Play Billing outside the regions with alternatives. Paid randomized items need odds shown before purchase.

### Cited Findings
- **AD_ID [CURRENT]:** apps targeting Android 13 or higher that use the advertising ID must declare the AD_ID permission; without it the ID is replaced with a string of zeros. — [Behavior changes: apps targeting Android 13](https://developer.android.com/about/versions/13/behavior-changes-13?hl=en); [Play Console: Advertising ID](https://support.google.com/googleplay/android-developer/answer/6048248)
- If an SDK declares AD_ID in its own manifest, it is merged into the app manifest by default. — [Ad Manager IMA: Android version requirements](https://developers.google.com/ad-manager/dynamic-ad-insertion/sdk/android/android-12)
- Since Android 12, the advertising ID is zeroed if the user opts out of personalization; Google points non-advertising uses (analytics, fraud prevention) to the App Set ID. — [Ad Manager IMA: Android version requirements](https://developers.google.com/ad-manager/dynamic-ad-insertion/sdk/android/android-12)
- **Payments policy and US changes [CURRENT]:** on 29 October 2025, after the US Supreme Court declined (6 October 2025) to pause the Epic v. Google injunction, Google began letting US developers link to external payments and offer alternative billing. — [Frankfurt Kurnit: Google allows external payments](https://technologylaw.fkks.com/post/102lroc/google-allows-external-payments-following-upheld-injunction); [Engadget](https://engadget.com/big-tech/supreme-court-denies-googles-request-to-pause-play-store-changes-while-it-appeals-epic-case-121502132.html); [Android Headlines](https://www.androidheadlines.com/2025/10/google-just-broke-up-its-own-monopoly-thanks-to-epic-games.html)
- Sources conflict on how long the US obligations last: PocketGamer says to 1 November 2027, the modified injunction text filed November 2025 says through 30 June 2032. One source says Google may charge no more than 20% on payments made through external web links. — [PocketGamer.biz](https://www.pocketgamer.biz/epic-wins-again-us-court-forces-google-play-to-open-to-alternative-payments-and-what-it-means-for-developers-worldwide); [Court filing (CourtListener)](https://storage.courtlistener.com/recap/gov.uscourts.cand.364325/gov.uscourts.cand.364325.756.3_2.pdf)
- A 2026 Play Console page says US developers enrolled in the external content links and alternative billing programmes must report transactions and downloads and pay service fees from a date (cut off in the snippet). — [Play Console help 15582165](https://support.google.com/googleplay/android-developer/answer/15582165?hl=en)
- **Loot box odds [CURRENT since May 2019]:** Google Play requires apps offering randomized virtual items for payment to "clearly disclose the odds of receiving those items in advance of purchase." — [Fenwick](https://fenwick.com/insights/publications/google-play-now-requires-disclosure-of-loot-box-odds); [Engadget (2019)](https://www.engadget.com/2019/05/30/google-android-apps-odds-loot-boxes/)

### Inferences
- For this game, the simplest compliant path is Play Billing for all real-money digital goods (cosmetics, ad removal), worldwide. The US external-link option adds reporting and fee obligations and is not worth it for a solo developer.
- Ad-free purchases and cosmetics sold for real money are "digital goods" and must go through Play Billing outside the alternative-billing regions. Earning cosmetics with gameplay credits (as the game does now) involves no payment and no billing rules.

### Gaps
- Could not read the current Payments policy page ([9858738](https://support.google.com/googleplay/android-developer/answer/9858738)) in full, so the 2026 wording of the odds rule and the list of alternative-billing countries (EEA, South Korea, India and others) were not confirmed.
- The Play Console advertising ID declaration form's exact questions were not read.

---

## 4. Developer account requirements for selling: payments profile, merchant account, identity, public address, trader status

### Takeaway
To sell in-app products the developer must create a merchant account linked to a verified Google payments profile. Monetizing apps (paid or with in-app purchases) already require the full address to be shown on Google Play. Under Google's new trader-status rules, an individual who earns from ads, paid apps or in-app purchases is a "trader", and from 1 March 2027 a trader's address and phone number are shown to users worldwide. Plan for a public business address before monetizing.

### Cited Findings
- **Identity [CURRENT]:** the Play Console account must be linked to a Google payments profile that represents the developer's real-world identity; an individual must provide an ID document matching the name submitted, and cannot publish until verified. — [Required information to create a Play Console developer account](https://support.google.com/googleplay/android-developer/answer/13628312)
- **Merchant account [CURRENT]:** "To monetize apps on Google Play, you must create a merchant account"; payouts need a payments profile, which can be the identity profile or a different one; only the account owner manages merchant accounts. — [Play Console help 14177239](https://support.google.com/googleplay/android-developer/answer/14177239?hl=en); [Play Console help 13628312](https://support.google.com/googleplay/android-developer/answer/13628312?hl=en)
- **Public address for merchant accounts [CURRENT]:** merchant accounts (developer accounts with apps that monetize via paid apps or in-app purchases) must show their full address on Google Play, taken from the linked Google payments profile. — [Play Console help 13628312](https://support.google.com/googleplay/android-developer/answer/13628312?hl=en); [Android Authority](https://androidauthority.com/google-forcing-developers-publish-addresses-online-3739622)
- **[OLDER] 2014:** the original rule required a contactable physical address for paid apps or apps with in-app purchases. — [PhoneArena (2014)](https://www.phonearena.com/news/Google-Play-to-require-public-physical-address-for-monetized-app-developers_id60839)
- **Trader status [CURRENT / UPCOMING]:** new accounts declare trader or non-trader at sign-up; existing accounts must declare by **1 February 2027** (Manage account > Account details > About you), then confirm trader status per app. From **1 March 2027** trader contact details are shown to users worldwide; the trader label and self-certification are shown to EEA and UK users. An individual trader account will show a phone number and address. — [Play Console help 17594752](https://support.google.com/googleplay/android-developer/answer/17594752?hl=en); [It's FOSS](https://itsfoss.com/news/google-play-developer-address-public/); [Online Tech Tips](https://www.online-tech-tips.com/google-play-developer-address-disclosure-worldwide/)
- Reporting says developers with **ad-supported apps**, paid apps or in-app purchases should declare themselves traders; developers who do not distribute in Europe or the UK may declare non-trader; falsely declaring non-trader can lead to suspension or termination. Google tells unsure developers to ask a legal professional. — [It's FOSS](https://itsfoss.com/news/google-play-developer-address-public.md); [Android Authority](https://androidauthority.com/google-forcing-developers-publish-addresses-online-3739622)
- **PO boxes, conflicting:** one report says individuals may use a PO box if they can document that it is theirs; another says PO boxes are refused. — [It's FOSS](https://itsfoss.com/news/google-play-developer-address-public/); contradicted by [Android Authority](https://androidauthority.com/google-forcing-developers-publish-addresses-online-3739622)
- **Possible change:** on 30 November 2026 Europa Press reported that Google is exploring reducing the public developer details; no confirmed change to the March 2027 plan was found. — [Neoteo](https://www.neoteo.com/en/google-reportedly-explores-reducing-public-developer-details-on-google-play)
- Apple, by contrast, shows trader contact details only in the 27 EU states. — [It's FOSS](https://itsfoss.com/news/google-play-developer-address-public/)

### Inferences
- For a solo individual, adding **ads alone** (no in-app purchases) still appears to make the developer a trader, so the address and phone number would be published worldwide from March 2027. Options worth checking: a virtual office or mail-handling business address in the developer's name, a dedicated phone number, or switching to an organization account.
- **D-U-N-S:** an organization account needs a D-U-N-S number; an individual account does not. Forming a company (NZ limited company) to get an organization account would put the company's registered address on the listing instead of a home address, at the cost of company admin. This was not found in a cited source this session; check Play's organization-account page. **[ASK A PROFESSIONAL]** on whether a company is worth it.

### Gaps
- Could not confirm whether a PO box or virtual office is accepted for individual traders.
- Could not confirm whether the address is already shown for ad-only apps before March 2027 (the current rule names paid apps and in-app purchases).

---

## 5. Consent: GDPR/UK GDPR, the UMP SDK and Google-certified CMPs

### Takeaway
To serve personalized ads (and, under Google's EU User Consent Policy, even non-personalized ones that use the device identifier) in the EEA, UK and Switzerland, the app must use a Google-certified consent management platform (CMP) that implements the IAB TCF. Google's own UMP SDK is the free, simplest option.

### Cited Findings
- **Certified CMP requirement [CURRENT]:** publishers using AdMob, AdSense or Ad Manager must use a Google-certified CMP to serve personalized ads in the EEA and UK from **16 January 2024**, and in Switzerland from **31 July 2024**. — [AdMob help 13554116](https://support.google.com/admob/answer/13554116)
- Google assesses CMPs mainly against TCF compliance but does not verify full compliance with the TCF or privacy laws. Traffic from a non-certified CMP may still get non-personalized or limited ads, but not personalized ads. — [AdMob help 13554116](https://support.google.com/admob/answer/13554116?hl=en)
- Google's UMP SDK is not mandatory; any certified CMP works. The certified list is updated weekly. — [AdMob GDPR guide](https://developers.google.com/admob/react-native/privacy/gdpr); [AdMob help 13554116](https://support.google.com/admob/answer/13554116?authuser=384)
- **Non-personalized ads still need consent (EU User Consent Policy):** "non-personalized ads still require consent for cookies or mobile identifiers", because NPA still uses identifiers for fraud prevention, frequency capping and aggregated reporting. The basis is the ePrivacy Directive and GDPR. — [AdMob: Ad serving modes](https://developers.google.com/admob/android/privacy/ad-serving-modes)
- **Limited ads** are served when there is no consent for identifiers; they do not access local storage. — [AdMob: Ad serving modes](https://developers.google.com/admob/android/privacy/ad-serving-modes); [AdMob help 9760862](https://support.google.com/admob/answer/9760862)
- Google acts as an independent controller for some AdMob data. — [AdMob help 9035987](https://support.google.com/admob/answer/9035987?hl=en-GB)

### Inferences
- Practical checklist: create a GDPR message in AdMob > Privacy & messaging; call the UMP SDK at every app start before requesting ads; show a "Privacy options" entry in settings so players can change their choice; request ads only when UMP says ads may be requested. Without consent, ads still serve as limited ads, so the game keeps earning a little.
- The offline requirement fits: when offline, UMP cannot update and no ads load; the game must simply play on.
- **UK:** the UK Data (Use and Access) Act 2025 changes some UK GDPR and PECR rules; it was not researched here. The certified-CMP requirement still covers the UK.

### Gaps
- Whether the UMP SDK itself is on the certified list was not confirmed in a source (it is widely assumed to be, since it is Google's own TCF-registered CMP).
- GDPR duties beyond ads (a legal basis for the multiplayer relays, an EU representative under Article 27 for a non-EU controller) were not researched. **[ASK A PROFESSIONAL]** on whether a NZ individual needs an EU/UK representative.

---

## 6. US state privacy laws, Google's US state regulations message, and COPPA (with the 2025 amendments)

### Takeaway
AdMob offers a "US state regulations" message through the UMP SDK that gives players in covered states an opt-out of "sale/sharing" and switches Google to restricted data processing (RDP). Separately, COPPA's amended rule took effect 23 June 2025 with full compliance from **22 April 2026**: it now needs separate parental consent before disclosing a child's data to third parties for targeted advertising. A general-audience game with a neutral age screen that turns off personalized ads for under-13s avoids most COPPA exposure.

### Cited Findings
- **US state regulations message [CURRENT]:** created under Privacy & messaging in AdMob and served through the UMP SDK; earlier pages list California, Virginia, Connecticut and Colorado, and a later page adds Utah, so the state list changes. — [AdMob help 9561022](https://support.google.com/admob/answer/9561022); [AdMob US states guide](https://developers.google.com/admob/unity/privacy/us-states)
- In RDP mode Google disallows all interest-based audience targeting, including demographic and user-list targeting. RDP can be set account-wide or per request, through an RDP parameter or the IAB Global Privacy Platform (GPP) string; UMP writes the GPP signal; the older US Privacy String is deprecated but still read. — [AdMob help 9561022](https://support.google.com/admob/answer/9561022)
- For California, RDP is triggered when the user opts out of sale of personal information or of targeted-advertising processing. Account-level settings do not cover data shared outside AdMob (for example through mediation). — [AdMob help 9561022](https://support.google.com/admob/answer/9561022)
- **COPPA dates:** final rule published 22 April 2025; effective **23 June 2025**; most requirements' compliance date **22 April 2026** (some safe-harbor provisions earlier). — [Federal Register 2025-05904](https://www.federalregister.gov/documents/2025/04/22/2025-05904/childrens-online-privacy-protection-rule); [Hunton (April 2026)](https://www.hunton.com/privacy-and-cybersecurity-law-blog/coppa-rule-amendment-compliance-deadline-approaches)
- **Separate consent for third-party disclosure:** operators must get separate verifiable parental consent before disclosing children's personal information to third parties, including ad networks for targeted advertising, unless the disclosure is "integral" to the service (a fact-specific test). — [Latham & Watkins](https://www.lw.com/en/insights/2025/05/ftc-publishes-updates-to-coppa-rule); [DLA Piper](https://www.dlapiper.com/insights/publications/2025/01/ftc-finalizes-changes-to-coppa)
- **Mixed audience definition:** the amendments add a standalone definition of "mixed audience website or online service", a subset of child-directed services that may age-screen before collecting data. — [MoFo](https://www.mofo.com/resources/insights/250204-coppa-rule-updates-are-here-for-now-what-businesses); [Latham & Watkins](https://www.lw.com/en/insights/2025/05/ftc-publishes-updates-to-coppa-rule)
- **Epic Games COPPA penalty (enforcement example):** $275 million COPPA penalty as part of the December 2022 $520 million settlement. — [PBS NewsHour](https://www.pbs.org/newshour/nation/fortnite-maker-epic-games-to-settle-ftc-case-pay-520-million-in-penalties-and-refunds)

### Inferences
- **How consent works for non-personalized ads (summary across regions):** EEA/UK/CH: consent is still needed for the device identifier even for non-personalized ads; without it, limited ads. US states: no opt-in needed; an opt-out of sale/sharing switches to RDP (non-personalized). Children (any region): no personalized ads; AdMob's child-directed and under-age-of-consent tags should be set for players who declare a young age.
- For this game the safe pattern is: a neutral age question (year of birth, no hint of the "right" answer) on first run; for under-13s (or under 16 in the EEA where applicable) set the AdMob child-directed / under-age tags and serve only non-personalized, Families-safe ads, or no ads at all. This keeps the game a general-audience service with no actual knowledge of children's data being used for targeting.
- The multiplayer relays carry no account or name, which limits COPPA exposure, but any future chat or nickname feature would change that.

### Gaps
- Could not read AdMob's tagging pages (tag for child-directed treatment, tag for under age of consent, max ad content rating) in full this session.
- Could not confirm the full current list of US states covered by the AdMob message in late 2026 (many more states have privacy laws in force by 2026).
- Could not confirm whether the FTC changed the COPPA rule again after April 2026.

---

## 7. Loot boxes and randomized items

### Takeaway
Google Play requires odds before purchase. Belgium treats paid loot boxes as illegal gambling (weakly enforced), and a Belgian court referred the question to the EU Court of Justice in 2025. The Netherlands has no confirmed ban in force. Australia rates games with paid loot boxes at least M and simulated gambling R18+ (from 22 September 2024). The UK relies on industry principles and strict ASA advertising rules. NZ does not treat loot boxes as gambling. **For this game the clear advice is: do not sell randomized items for real money.**

### Cited Findings
- **Google Play [CURRENT since 2019]:** odds of randomized paid items must be disclosed before purchase. — [Fenwick](https://fenwick.com/insights/publications/google-play-now-requires-disclosure-of-loot-box-odds)
- **Belgium [OLDER, 2018]:** the Gaming Commission found paid loot boxes violated gambling law, with fines up to €800,000 and up to five years in prison. — [CMS](https://cms.law/en/int/publication/loot-boxes-a-treasure-trove-of-gambling-regulatory-issues)
- **Belgium [CURRENT]:** a December 2024 Gaming Commission report said the ban proved difficult to enforce; a 2026 study of Meta's ad library found 172 popular games with illegal paid loot boxes advertised in Belgium. A January 2025 Antwerp Enterprise Court ruling (LS v Apple) treated paid loot boxes as unlawful and referred questions to the EU Court of Justice (Case C-47/25) in April 2025. — [Leon Xiao, Belgium policy notes](https://sites.google.com/view/leon-xiao/policy/belgium); [Taylor Wessing (March 2025)](https://www.taylorwessing.com/en/insights-and-events/insights/2025/03/an-iphone-a-gambling-problem-and-the-loot-box-debate)
- **Netherlands:** in 2018 the regulator treated transferable loot boxes as games of chance [OLDER]; a 2022 court ruling had limited that approach (not confirmed this session). Six Dutch parties proposed a ban bill; no source confirmed it passed. Some 2026 summaries say the Netherlands has banned loot boxes, which conflicts with earlier reporting. — [CMS](https://cms.law/en/nld/publication/loot-boxes-a-treasure-trove-of-gambling-regulatory-issues); [NME](https://www.nme.com/news/gaming-news/six-dutch-parties-propose-bill-loot-boxes-netherlands-3261206); [PC Gamer](https://pcgamer.com/the-netherlands-moves-toward-an-outright-loot-box-ban); contradicted by [Programming Insider (2026)](https://programminginsider.com/loot-boxes-regulation-and-where-the-line-sits-in-2026/)
- **Australia [CURRENT from 22 Sep 2024]:** games with in-game purchases linked to chance (paid loot boxes) get a minimum **M** (advisory); games with simulated gambling get a mandatory minimum **R18+** (legally restricted), even with no real money. Games classified before that date are not reclassified unless modified; adding such content later may require reclassification. The M rule does not apply to loot boxes with no real-money link. — [Australian Classification: new classifications](https://www.classification.gov.au/about-us/media-and-news/news/new-classifications-for-gambling-content-video-games); [Classification fact sheet](https://www.classification.gov.au/sites/default/files/documents/game-guidelines-for-gambling-like-content-fact-sheet.pdf)
- **UK [CURRENT]:** independent research into the industry-led loot box principles ran September 2024 to April 2025; a government report found child purchasing of loot boxes "appears commonplace". — [gov.uk research page](https://www.gov.uk/guidance/loot-boxes-independent-research-into-industry-led-principles); [gov.uk player experiences report](https://www.gov.uk/government/publications/understanding-player-experiences-of-loot-box-protections/understanding-player-experiences-of-loot-box-protections-report)
- **UK ASA [CURRENT]:** app store listings aimed at UK consumers fall under the CAP Code wherever the advertiser is based; "Offers in-app purchases" alone does not disclose loot boxes; rulings ask for a clear statement such as "Contains loot boxes" before download (Kabam ruling 19 November 2025). A September 2025 ruling found "No purchases" misleading for a game with purchases. A February 2026 ASA enforcement notice covers loot box disclosure in listings and game ads. — [CMS on Kabam](https://cms.law/en/gbr/legal-updates/asa-upholds-complaint-against-kabam-games-over-loot-boxes); [CMS on KamaGames](https://cms.law/en/gbr/legal-updates/asa-rules-that-kamagames-ltd-t-a-blackjackist-misled-consumers-with-no-purchases-advertising); [ASA enforcement notice PDF](https://www.asa.org.uk/static/49fcb813-4d44-44ed-9bdb37d63ae40863/eeaa3db7-45d4-4641-9afecc48b2aae02a/Enforcement-Notice-Disclosure-of-loot-boxes-in-app-stores.pdf); [Lewis Silkin (Feb 2026)](https://www.lewissilkin.com/insights/2026/02/27/new-tough-measures-brought-in-by-the-asa-on-advertising-loot-boxes-in-the-uk-102mknq); [RPC (summer 2026)](https://www.rpclegal.com/snapshots/advertising-and-marketing/summer-2026/in-app-purchases-is-not-enough-loot-box-disclosure-and-advertising-expectations/)
- **New Zealand [OLDER, 2017-2019; no newer position found]:** the Department of Internal Affairs said loot boxes do not meet the legal definition of gambling under the Gambling Act 2003, that it has no power to regulate them, and that it would keep monitoring. A 2023 submission to a DIA review still described the Act as not covering loot boxes. — [GameSpot](https://gamespot.com/articles/loot-boxes-are-not-gambling-new-zealand-says/1100-6455608/); [FYI.org.nz OIA response](https://fyi.org.nz/request/9633-gambling-elements-in-video-games-loot-boxes); [PGF submission 2023](https://pgf.nz/downloads/assets/24438/1/PGF%20Group%20-%20Safer%20Online%20Services%20and%20Media%20Platforms%20Submission%202023.pdf)
- A University of Auckland piece (February 2026) argues NZ law lags on dark patterns and that loot box and in-app purchase regulation would likely come under the Fair Trading Act. — [University of Auckland](https://www.auckland.ac.nz/en/news/2026/02/02/new-zealand-law-lags-as-dark-patterns-target-vulnerable-consumer.html)

### Inferences
- Selling only fixed, visible items (a named cosmetic for a stated price, or "remove ads") avoids every rule in this section. A free random daily reward that cannot be bought or boosted with money is generally outside the paid loot box rules (Australia's M trigger needs a real-money link), but the Google wording "for payment" and the ASA view should be checked if any paid currency can feed a random draw.
- Any "lucky spin" or slot-machine-styled feature, even with no money, risks Australia's R18+ simulated-gambling rating. Avoid.

### Gaps
- The current Dutch legal position (bill status, any court rulings since 2022) could not be confirmed.
- No CJEU judgment in C-47/25 was found.

---

## 8. Dark patterns and consumer law (FTC, EU CPC principles, NZ)

### Takeaway
The FTC's Epic case shows the US treats confusing purchase buttons, purchases without consent, and locking accounts after chargebacks as unfair practices. The EU CPC network's March 2025 principles expect prices shown in real money, no hiding of costs, no forced over-buying of currency, and no exploitation of children. In NZ, the Fair Trading Act (misleading conduct, unfair contract terms) and the Consumer Guarantees Act (non-excludable remedies) apply to in-game purchases.

### Cited Findings
- **FTC v. Epic:** the order finalized in March 2023 requires Epic to pay $245 million for refunds to consumers tricked into unwanted purchases (part of a $520 million package announced December 2022). The first refunds, over $72 million in 629,344 payments averaging about $114, went out in December 2024. — [FTC refund press release (Dec 2024)](https://ftc.gov/news-events/news/press-releases/2024/12/ftc-sends-refund-payments-consumers-impacted-epic-games-unlawful-billing-practices); [The Register](https://www.theregister.com/2024/12/12/bilked_by_epic_games_check/); [TechCrunch (2023)](https://techcrunch.com/2023/03/15/ftc-fortnite-epic-games-purchases-settlement/amp/)
- No source found for a 2025 or 2026 refund round. — (search found none; see Gaps)
- **EU CPC Key Principles on in-game virtual currencies [CURRENT, 21 March 2025, soft law]:** seven non-binding principles showing how EU consumer authorities will read existing law (including the Unfair Commercial Practices Directive). Confirmed contents: show the real-money price of virtual currency and items clearly; do not obscure costs; do not design games to force buying more currency than needed; avoid several currencies and several exchanges in one game; inform about and allow the 14-day right of withdrawal; respect vulnerabilities, especially children. The scope excludes currencies that can only be earned through gameplay and cannot be bought with real money. — [Reed Smith](https://www.reedsmith.com/en/perspectives/2025/03/qas-on-the-eu-consumer-protection-authorities-joint-guidance-paper); [Linklaters](https://techinsights.linklaters.com/post/102k6t4/game-changer-eu-introduces-consumer-protection-guidance-for-in-game-virtual-curr); [PocketGamer.biz](https://www.pocketgamer.biz/new-eu-guidelines-demand-transparency-for-in-game-purchases); [Bird & Bird](https://www.twobirds.com/en/insights/2025/global/regulatory-spotlight-virtual-currency-vs-consumer-law-part-2)
- Industry bodies (EGDF and Video Games Europe) objected on 22 March 2025; the Commission held a stakeholder workshop on 3 June 2025, after which the CPC network would decide follow-up. — [Reed Smith](https://www.reedsmith.com/en/perspectives/2025/03/qas-on-the-eu-consumer-protection-authorities-joint-guidance-paper); [European Commission news, 3 June 2025](https://commission.europa.eu/news-and-media/news/european-commission-hosts-stakeholders-talks-application-cpc-networks-key-principles-games-virtual-2025-06-03_en)
- **NZ Consumer Guarantees Act:** gives automatic rights (repair, replacement or refund) when buying goods or services from a business in NZ; consumer guidance gives a faulty digital product as an example of a refund or replacement case. Some digital products have ongoing costs such as in-app or in-game purchases. — [Consumer Protection NZ: digital products](https://consumerprotection.govt.nz/help-product-service/digital-products/); [Consumer Protection NZ: CGA](https://consumerprotection.govt.nz/general-help/consumer-laws/consumer-guarantees-act)
- A NZ law firm says players are entitled to remedies for faulty games under the CGA, these cannot be overridden by the developer's terms, and blanket "no refunds" statements or arbitrary time limits may breach the Act. — [MinterEllison NZ: Play fair](https://minterellison.co.nz/insights/play-fair-what-new-zealand-law-means-for-game-developers)
- **NZ Fair Trading Act:** protects against unfair terms in standard form consumer contracts; once a court declares a term unfair, it is an offence to apply or rely on it; the Act cannot be contracted out of (except limited business-to-business cases). — [Commerce Commission: unfair contract terms](https://comcom.govt.nz/consumers/your-rights-as-a-consumer/unfair-contract-terms); [Consumer Protection NZ: Fair Trading Act](https://www.consumerprotection.govt.nz/general-help/consumer-laws/fair-trading-act/)

### Inferences
- Checklist for the store: show real-money prices (Play Billing does this in the purchase sheet); if a premium currency is ever added, show its real-money equivalent next to items, sell it in amounts that match item prices, and keep to one currency; no countdown timers or "last chance" pressure aimed at players who may be children; no purchase buttons that look like gameplay buttons; a clear "Restore purchases" path; terms that do not say "no refunds" (say refunds are handled under Google Play's policy and the player's statutory rights).
- The game's current gameplay-only credits are outside the CPC principles' scope.

### Gaps
- The full text of CPC principles 6 and 7 was not retrieved.
- Whether the EU's planned Digital Fairness Act (expected proposal 2026) has been published was not researched.
- How the CGA applies to in-game currency (goods, services or neither) was not found; no NZ case on app purchases was found. **[ASK A PROFESSIONAL]**

---

## 9. New Zealand tax and business registration

### Takeaway
Google is the GST-collecting party for app-store sales to NZ consumers, so a NZ developer selling through Google Play generally does not charge GST on those sales; registration is required only once taxable supplies reach NZ$60,000 in 12 months. All Play and AdMob earnings are taxable income for a NZ tax resident, filed on an IR3 as a sole trader. A W-8BEN in Google's tax centre stops the default 30% US withholding; an NZBN is optional.

### Cited Findings
- **Marketplace rule:** IRD guidance says an operator of a marketplace such as an app store may have to register and return GST on supplies made through it, instead of the underlying supplier; apps and games are "remote services". — [IRD: supplying remote services into NZ](https://www.ird.govt.nz/en/gst/gst-for-overseas-businesses/supplying-remote-services-into-new-zealand); [IRD: GST on remote services](https://www.ird.govt.nz/gst-on-remote-services)
- **[OLDER, 2015 policy commentary on the then-proposed rules]:** the non-resident marketplace operator is treated as the supplier to the NZ consumer; the transaction splits into developer-to-operator and operator-to-customer supplies; the developer's supply to the offshore operator would likely be zero-rated. The commentary uses an NZ GST-registered game developer selling through a non-resident app store as its worked example. — [IRD tax policy: electronic marketplaces](https://taxpolicy.ird.govt.nz/publications/2015/2015-commentary-rlwtgstossl/gst-cross-border-supplies-remote-services/electronic-marketplaces)
- **Threshold:** GST registration is required once turnover is NZ$60,000 or more in 12 months. — [IRD: non-resident businesses and GST](https://www.ird.govt.nz/international/international-tax-for-business/non-resident-businesses-and-gst); [business.govt.nz: Taxes for sole traders](https://www.business.govt.nz/news/tax-101-for-sole-traders/)
- **Income tax:** a self-employed person pays tax using their individual IRD number, on net profit, by filing an IR3 each year; NZ tax residents are taxed on worldwide income and may claim a credit for overseas tax paid. — [IRD: self-employed](https://www.ird.govt.nz/en/roles/self-employed); [IRD: tax for NZ tax residents](https://www.ird.govt.nz/international-tax/individuals/tax-for-new-zealand-tax-residents); [business.govt.nz sole trader checklist](https://www.business.govt.nz/business-stage-or-type/sole-traders/sole-trader-checklist)
- Self-employed people must pay ACC levies. — [Xero NZ: sole trader tax](https://www.xero.com/nz/guides/sole-trader-tax/)
- **NZBN:** IRD says an NZBN is not required for self-employed work but may help; it is free. — [IRD: self-employed](https://www.ird.govt.nz/en/roles/self-employed); [Xero NZ glossary](https://www.xero.com/nz/glossary/sole-trader/)
- **US tax form:** Google's tax centre generates the form from the payee's answers; W-8BEN is the form for a non-US individual beneficial owner and can claim treaty benefits; a treaty claim needs a foreign TIN (for NZ, the IRD number) or a US TIN; without a valid form, default withholding is generally 30% (or 24% backup). — [Google Payments: submit US tax info](https://support.google.com/paymentscenter/answer/10349995); [Google corporate suppliers: US withholding FAQ](https://support.google.com/corporate-suppliers/answer/10569666?hl=en); [AdMob tax help 14135099](https://support.google.com/admob/answer/14135099?hl=en); [IRS: Instructions for Form W-8BEN](https://irs.gov/instructions/iw8ben)
- The US-NZ treaty (1982) was amended by a 2008 protocol that reduces or eliminates source-country withholding on royalties. — [US Senate executive report 111-4](https://www.foreign.senate.gov/publications/download/executive-report-111-4-protocol-amending-tax-convention-with-new-zealand); [US Treasury: protocol text](https://home.treasury.gov/system/files/131/Treaty-NewZealand-Protocol-TE-11-6-2009.pdf)

### Inferences
- Below NZ$60,000 a year in total self-employed turnover, no GST registration is needed. Above it, the developer's supplies to Google (an offshore company) are likely zero-rated, so registration would mostly mean filing returns and claiming GST on NZ costs. **[ASK A PROFESSIONAL]** (an accountant) before reaching that level.
- Google Play app sales are generally paid by a Google entity outside the US, and US withholding usually concerns only the US-source portion of AdMob revenue. Filling the W-8BEN with the NZ treaty claim usually brings US withholding on ad revenue to the treaty rate or zero. **[ASK A PROFESSIONAL]** for the exact article and rate.
- Keep records of every Play and AdMob payout (in NZD at the date received), Google's fees, and costs (device, software, part of internet) for the IR3 return. Provisional tax applies once residual income tax exceeds the IRD threshold (not researched here).

### Gaps
- Could not read the current IRD marketplace pages in full; the enacted 2016 rules (s 60C of the GST Act) were inferred from the 2015 commentary.
- The exact US-NZ treaty royalty rate and how Google classifies AdMob income for NZ payees were not confirmed.
- Current provisional tax threshold and ACC levy rates were not checked.

---

## 10. What the privacy policy must add when ads and billing are introduced

### Takeaway
The privacy policy must move from "we collect nothing" to naming the ad SDK (Google AdMob) and billing (Google Play), the identifiers and data they process, the purposes, the consent and opt-out choices (UMP privacy options, US state opt-out, Android ad ID reset), children's handling, and international transfers. NZ's new IPP 3A (in force 1 May 2026) adds a duty to notify people when their data is collected indirectly.

### Cited Findings
- AdMob data processed by the SDK: IP address, app interactions, diagnostics, ad ID, app set ID. — [AdMob: Google Play data disclosure](https://developers.google.com/admob/android/privacy/play-data-disclosure)
- Google is a controller for some AdMob processing. — [AdMob help 9035987](https://support.google.com/admob/answer/9035987?hl=en-GB)
- **NZ Privacy Act IPP 3A [CURRENT from 1 May 2026]:** new notification duty when personal information is collected other than from the individual; applies only to information collected from 1 May 2026; requirements are similar to IPP 3. Its purpose includes keeping NZ's EU adequacy status. — [Ministry of Justice: IPP 3A in force](https://www.justice.govt.nz/about/news-and-media/news/new-privacy-information-principle-in/); [Privacy Commissioner: IPP3A](https://www.privacy.org.nz/focus-areas/ipp3a); [Privacy Amendment Act 2025](https://www.legislation.govt.nz/act/public/2025/53/en/latest/); [PwC NZ (2026)](https://www.pwc.co.nz/insights-and-publications/2026-publications/new-indirect-collection-notification-obligations-privacy-act-2025.html)
- Data safety answers and the privacy policy must agree; the developer is solely responsible for the form. — [AdMob: Google Play data disclosure](https://developers.google.com/admob/android/privacy/play-data-disclosure)

### Inferences
- Sections to add: who is responsible (the developer, with a contact method); the ad partner (Google AdMob) with a link to Google's "How Google uses information from sites or apps that use our services"; data types (ad ID, app set ID, IP address and approximate location, device info, ad interactions, diagnostics); purposes (serving and measuring ads, frequency capping, fraud prevention, personalization only with consent); legal bases for EEA/UK users (consent through the CMP; legitimate interests where TCF allows); how to change consent (in-game Privacy options button); US state rights (opt-out of sale/sharing, GPP); how to reset or delete the ad ID in Android settings; children (age question, no personalized ads below the age threshold, how a parent can make contact); purchases (Google Play processes payment; the developer receives only order details, not card data); retention; international transfers (Google, relay operators); and the multiplayer relays (what is sent, that third-party brokers can see IP addresses).
- Keep the policy reachable from the Play listing, inside the game (About screen, already present), and in the consent message.

### Gaps
- No single authoritative template for AdMob privacy policy wording was retrieved; AdMob's own policy requirements page was not read.
- Whether a NZ individual developer collecting only device identifiers through Google's SDK is "collecting" under IPP 3A (versus Google collecting) is not settled in the sources found. **[ASK A PROFESSIONAL]**
