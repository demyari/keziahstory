# Free mobile game monetization: models and benchmarks (2025-2026)

Scope: what earns money for a small, free, offline-capable casual 3D physics game on Android, made by a solo developer in New Zealand. The game already has earned credits, about 100-150 cosmetics bought with credits, a daily challenge and a goals list.

Method note: this research used web search summaries; full-page fetches failed for several hosts outside the session's allowed network (blog.playio.co, globalgamesforum.com, grishakof.com). Most numbers below therefore come from search-result excerpts of the named pages, not from a full reading of the original reports. Many benchmark pages are written by ad networks, mediation vendors or monetization consultancies and have a commercial interest. Figures disagree a lot between sources; the disagreement is recorded rather than averaged away. All searches used generic terms only.

## 1. Ads: rewarded video vs interstitial vs banner (eCPM, ARPDAU, retention), tolerated frequency, offline handling, and the hybrid-casual trend

### Takeaway
On Android, rewarded video pays the most per 1,000 views (roughly $7-25 in Tier-1, depending on source), interstitials are close behind or level, and banners pay well under $1.50. Interstitials are the format that costs retention; rewarded ads are opt-in and fit a cosmetics game best. Australia and New Zealand were the two highest-paying countries for Android rewarded video in Appodeal's late-2024 data. Hybrid-casual (ads plus purchases) is the only mobile segment whose purchase revenue grew strongly in 2025.

### Cited Findings

**eCPM by format (Android)**
- Ranking: Appodeal's Q4 2024 report found rewarded video had the highest eCPM on both platforms and banners the lowest. — [Appodeal, The Latest eCPM Report 2025 (PDF)](https://appodeal.com/wp-content/uploads/2025/03/Appodeal-The-Latest-eCPM-Report-2025.pdf)
- TopOn's H1 2025 report: Android rewarded video eCPM of $6.70 was a three-year low (global average, all regions). — [TopOn H1 2025 Global Mobile Games Monetization Report (PDF)](https://mores.toponad.com/reports/TopOn%20Global%20Mobile%20Games%20Monetization%20Report%20_%202025%20H1.pdf)
- Tier-1 ranges given by Nexd: Android rewarded video $12-25, Android video interstitials $5-11, Android banners $0.50-1.50. — [Nexd](https://www.nexd.com/blog/what-are-mobile-interstitial-ads-and-how-do-they-work/)
- Playio (2026 benchmark post, citing Appodeal): roughly $9.0 for Android rewarded video and roughly $9.6 for Android interstitials in North America. — [Playio, 2026 Mobile Game eCPM Benchmarks](https://blog.playio.co/mobile-game-ecpm-benchmarks-2026) (search excerpt only; page could not be fetched)
- US Android interstitial about $11 and US Android banner about $0.60 eCPM. — [BidsCube, 2025](https://bidscube.com/blog/2025/07/28/how-much-do-mobile-games-make-per-ad/); Yango gives $14.08 US Android interstitial and $0.68 US Android banner — [Yango Ads](https://yango-ads.com/blog/mobile-banner-ads)
- Trend conflict: Bidlogic reports Android interstitial and rewarded eCPMs rising +3.6% to +23.65% across Q1-Q2 2025 — [Bidlogic](https://bidlogic.io/2025/07/25/ecpm-growth-in-mobile-apps-q1-q2-2025-analysis-and-insights/); Playio, citing Bidlogic Q3 to Q4 2025, reports Android rewarded US +24.19%, UK +23.29% (Q4 seasonal peak) — [Playio](https://blog.playio.co/mobile-game-ecpm-benchmarks-2026); TopOn reports Android eCPM declining through H1 2025 — [TopOn](https://mores.toponad.com/reports/TopOn%20Global%20Mobile%20Games%20Monetization%20Report%20_%202025%20H1.pdf).
- AppLovin publisher benchmarks are quoted at $15-40 eCPM in Tier-1 gaming markets, higher than most other sources (secondary citation, treat as an upper bound). — summarised via search on [Coinis, Rewarded Video glossary](https://coinis.com/glossary/rewarded-video)

**Australia / New Zealand**
- Appodeal September 2024 benchmarks (as reported by Moonetix): Australia ranked first worldwide for Android rewarded video at $16.74 eCPM, New Zealand second at $13.47. — [Moonetix, Highest CPM Countries 2026](https://moonetix.com/academy/monetization/highest-cpm-countries)
- Appodeal July-September 2024 averages (as reported by Relaydle): Australia $15.83 Android rewarded vs US $13.89. — [Relaydle](https://relaydle.com/blog/ecpm-by-country)
- Australia $15.44 rewarded video (measured data per the site). — [Ad Revenue Calculator, eCPM by country](https://www.appadrevenue.com/guides/mobile-ad-ecpm-by-country)
- A site citing Appodeal's 2025 report gives Australia $15.00 Android rewarded video, and warns these are gaming benchmarks, not guaranteed AdMob rates. — [dipakbadaila.com.np](https://dipakbadaila.com.np/google-admob-rates/)
- No 2025-2026 NZ-specific figure found; the only NZ number is the 2024 $13.47 above.

**Blended ARPDAU from ads**
- One vendor calculator uses a blended eCPM of about $2.27 for a global casual audience and shows 10,000 daily users earning about $19,734/month (an assumption in a vendor tool, not measured data; implies about $0.066 ARPDAU). — [Ad Revenue Calculator, AdMob calculator](https://www.appadrevenue.com/admob-revenue-calculator)
- Earnings formula: per-user earnings = impressions per user x eCPM / 1,000; AdMob pays per impression, not per user or install. — [scienceofapps.com, AdMob Earnings](https://scienceofapps.com/blog/admob-earnings/)
- Hypercasual ARPDAU $0.03-0.08 vs hybrid-casual $0.15-0.50 (one source); hybrid-casual $0.08-0.15 for a 30-35% D1 title (another); casual hybrid $0.08-0.25 (a third). — [Playio, ARPDAU benchmarks](https://blog.playio.co/arpdau-benchmarks-mobile-games); [Game Growth Advisor, Hybrid Casual 2026](https://gamegrowthadvisor.com/blog/2026-04-16-hybrid-casual-game-design-strategy-2026/); [Galaxy4Games, Monetization Trends 2026](https://galaxy4games.com/en/knowledgebase/blog/mobile-game-monetization-trends-2026-what-publishers-and-studios-should-track) (which range belongs to which page was not separable from the search summary)
- Appodeal's 2025 Mobile Casual report: hypercasual ARPU averages $0.86 (low). — [App Developer Magazine, Mobile Casual Benchmarks Report 2025](https://appdevelopermagazine.com/mobile-casual-benchmarks-report-2025/)

**Retention impact and tolerated frequency**
- AppsFlyer (2023): apps showing more than one interstitial per two minutes of session time saw D7 retention drop by as much as 20% (seen second-hand via a glossary page). — [MWM glossary, Interstitial](https://mwm.ai/glossary/interstitial)
- A blog attributes to a 2025 Deloitte / Google AdMob survey of 7,000 gamers that titles which pushed the first ad to 60-90 seconds into play saw D1 retention improve 5-8% with no meaningful revenue loss (not verified against the original). — summarised via search; source list included [AdReact](https://adreact.com/blog/interstitial-ad-best-practices-mobile-games/) and [Monetization Guy](https://monetizationguy.com/articles/balancing-ad-revenue-and-user-experience-mobile-apps)
- Practitioner caps: about one interstitial every 2-4 minutes, only at natural breaks; others say no more than one per 3-5 minutes. — [AdReact](https://adreact.com/blog/interstitial-ad-best-practices-mobile-games/); [Sett.ai](https://www.sett.ai/glossary/interstitial-ads/)
- Per-session caps for casual: 2-4 interstitials per session, with D7 measurably declining above 4 (one source); 4-6 per session (another). These are operator experience, not controlled studies. — [Monetization Guy, Operator's Framework](https://monetizationguy.com/articles/balancing-ad-revenue-and-user-experience-mobile-apps); [Monetization Guy, first-time setup](https://monetizationguy.com/articles/mobile-game-ads-first-time-setup)
- App-open ads: only anecdotal reports of retention drops; no controlled study found by that author. — [Monetization Guy, App Open Ads](https://monetizationguy.com/articles/app-open-ads-when-they-pay-off-and-when-they-hurt-retention)
- A developer A/B test: removing interstitials for paying players and for the first 10 levels raised first-week revenue per player by 60% (test still being re-run). — [Grishakof, How much do mobile games make](https://grishakof.com/blog/en/guides/how-much-do-mobile-games-make/) (search excerpt; page not reachable)

**Offline: ads cannot show without a connection**
- No connection means no rewarded video, so no extra life, free chest or doubler; offline players have reported games freezing while trying to show a rewarded ad or reach a server. — [robscashsort, How to stop ads in mobile games](https://robscashsort.com/blog/how-to-stop-ads-in-mobile-games); [Lilach Bullock, offline iPhone games](https://www.lilachbullock.com/free-offline-game-apps-iphone-no-wifi/)
- One offline game shows ads only between games, so a missing connection just means no ad; another keeps rewarded ads optional for bonus currency. — [imho.run, offline games with no ads declared](https://imho.run/mobile/offline); [Arena2Play](https://www.arena2play.com/2026/01/best-offline-android-games-with-no-ads.html)
- A loaded AdMob ad expires after about an hour; Google's Unity guide says to clear the cache and reload hourly, and the Android preloading API refreshes ads automatically before they expire. A preloaded ad therefore cannot be banked for a long offline session. — [Google AdMob Unity rewarded docs](https://developers.google.com/admob/unity/rewarded); [AdMob Android ad preloading](https://developers.google.com/admob/android/ad-preloading?hl=en); [AdMob SDK forum](https://groups.google.com/g/google-admob-ads-sdk/c/yRwObJ0gHDQ)

**Hybrid-casual trend**
- Sensor Tower: 2025 mobile game IAP revenue $81.75B (+1.3%), downloads 50.41B (-7.2%); hybrid-casual is the only segment with meaningful IAP growth (+20% YoY); D7 retention of the top-25 casual games has been declining since early 2022. — [GameDevReports summary of Sensor Tower State of Gaming 2026](https://gamedevreports.substack.com/p/sensor-tower-state-of-gaming-2026)
- H1 2026: worldwide mobile game IAP about $40B (-2% YoY), downloads -12% to 24B. — [Sensor Tower H1 2026 Gaming Market Index](https://sensortower.com/blog/h1-2026-digital-gaming-market-index); a secondary blog citing Sensor Tower puts hybrid-casual +23% in H1 2026 — [Genzopia, Mobile Gaming Statistics 2026](https://www.genzopia.com/blog/mobile-gaming-statistics-2026)
- Sensor Tower State of Gaming 2026 revenue split (as reported): Action & Strategy 81.9% IAP / 18.1% ads; Lifestyle & Puzzle 59.0% IAP / 41.0% ads. — [Global Games Forum](https://www.globalgamesforum.com/features/state-of-gaming-heres-what-the-mobile-data-actually-says) (search excerpt)
- Hybrid-casual size conflict: Sensor Tower (via Genzopia) $4.2B IAP in 2025, +20%; AppMagic estimate (same page) $390M to $733M (+88%) — methodologies differ by an order of magnitude. — [Genzopia, Hyper-Casual Statistics 2026](https://www.genzopia.com/blog/hyper-casual-games-statistics-2026)
- Hybrids take about 20-50% of revenue from IAP while still using ads for non-payers (Q1 2025). — [Gamigion, 2025 Hybridcasual Market Overview](https://www.gamigion.com/2025-hybridcasual-market-overview-with-real-data/)
- Supercent's Pizza Ready and Outlets Rush reported at about 70% ads / 30% IAP. — [Game Growth Advisor](https://gamegrowthadvisor.com/blog/2026-04-16-hybrid-casual-game-design-strategy-2026/) (the same page retracted another unsourced split, "15-25%", so treat its figures carefully)
- Casual: ads 60-70% of revenue with modest IAP (Gamesforum Intelligence, 2025). — [Gamesforum Casual Gaming Report (PDF)](https://investgame.net/wp-content/uploads/2025/07/Gamesforum-Intelligence-Casual-Gaming-Report.pdf)
- Moloco (2025 releases): 190,000 new mobile games launched in 2025, only 2,500 passed 500,000 downloads in year one; 58% of new IAP games show ads to non-payers. — [GameDevReports summary of Moloco](https://gamedevreports.substack.com/p/moloco-how-the-best-mobile-games)
- TopOn H1 2025: even in midcore/hardcore, non-paying users now contribute 15-20% of revenue through ads. — [TopOn (PDF)](https://mores.toponad.com/reports/TopOn%20Global%20Mobile%20Games%20Monetization%20Report%20_%202025%20H1.pdf)

### Inferences
- For this game, rewarded video is the natural fit: it is opt-in, pays the most per view, and AU/NZ are among the best-paying countries for it. A rewarded "double the credits from this run" or "free spin on a cosmetic" after a run fits the existing credits economy without gating play.
- Interstitials earn similar eCPM but hurt retention; if used at all, they belong only between runs, after the first minutes of play, at most one every 2-4 minutes and a few per session, and switched off for anyone who has paid.
- Banners pay so little (under about $1.50 eCPM) that they are probably not worth the screen space and touch-target cost in a 3D game.
- Offline: every ad offer must be hidden when no ad is loaded, never block a run, and the game must play normally with no ad network at all. Offline play earns nothing from ads; purchases (which Google Play can queue and acknowledge later) are the only revenue that does not depend on a live connection at the moment of play. Including an ad SDK also adds network code to an app whose rules say it must run with no network; that conflict is the developer's call.
- The hybrid model (ads for non-payers, purchases for payers) is now the default even for small casual titles.

### Gaps
- No primary 2025-2026 Android eCPM for New Zealand; Australian figures are 2024 Appodeal data reported second-hand.
- No controlled, primary study on interstitial frequency vs retention was reachable; the AppsFlyer 2023 and Deloitte/AdMob 2025 figures were seen only through secondary pages.
- No primary measure of rewarded-video views per daily user for casual games; ARPDAU ranges conflict and mix ad-only with blended figures.
- How AdMob behaves on a device that is offline for days (beyond the one-hour expiry) was not researched in depth.

## 2. In-app purchases: cosmetics, remove ads, starter packs, premium currency vs direct price, season pass, subscriptions/VIP, supporter packs and tip jars

### Takeaway
Purchase data for small casual games is thin and mostly vendor-blog quality. The best-supported points: a remove-ads purchase sells best in a player's first week (7% early vs 0.9% after three weeks in one Unity report), first purchases are usually $1-5, season passes are widespread in top-grossing games, and there is almost no published revenue data on supporter packs or tip jars in free mobile games.

### Cited Findings

**Remove ads**
- Unity report (about 810 days old at search time, so roughly 2024): players are more likely to pay to remove ads early in their first week (7%) than three weeks in (0.9%); overall IAP conversion 1.83% of mobile gamers. — [Unity, In-App Purchases guide](https://unity.com/resources/in-app-purchases-guide) and [PocketGamer.biz, Less than 2% of mobile gamers make an in-app purchase](https://www.pocketgamer.biz/less-than-2-of-mobile-gamers-make-an-in-app-purchase/) (search summary; which page holds which figure was not separable)
- Other estimates, none with a stated dataset: 4-7% of players eventually buy ad removal, usually priced $3-10 — [Sagum, 2026](https://sagum.com/2026/02/26/the-dark-genius-of-mobile-game-advertising-how-apps-engineered-the-perfect-money-machine/); 1-2% pay to remove ads — [VectorBlog](https://blog.vectorwavesapps.com/article/7-monetization-models-for-mobile-games); 11% iOS / 7% Android — [Fungies.io](https://fungies.io/how-to-effectively-monetize-your-player-base-in-mobile-games/) (no methodology, treat as unverified); 3-5% in puzzle games — via search on [igvend](https://igvend.com/en/blog/mobile-game-monetization-how-mobile-games-make-money).
- A developer reports that a higher-priced remove-ads variant also raised ad income by 70% compared with the cheaper variant. — [Grishakof](https://grishakof.com/blog/en/guides/how-much-do-mobile-games-make/) (search excerpt)

**Starter packs and first purchase price**
- Best-converting starter bundles about $0.99-2.99; the aim is to get past the first-purchase hurdle. — [generalistprogrammer, 2025 guide](https://generalistprogrammer.com/tutorials/mobile-game-monetization-complete-revenue-strategy-guide-2025)
- Unity data (via Medium, 2024): most first purchases are between $1.01 and $5. — [Medium/myappfree, Top IAP Trends 2024](https://medium.com/myappfree/top-iap-trends-in-mobile-gaming-for-2024-beyond-e75ce50cba40)
- Deconstructor of Fun survey (2024): 59.2% of respondents would price a starter pack under $5; the author argues this may be too low. — [Deconstructor of Fun, Pricing Starter Packs](https://www.deconstructoroffun.com/blog/2024/4/8/free-to-play-starter-pack-pricing-when-conversion-is-king-we-may-price-too-low)
- Opinion: a $0.99 pack can anchor high spenders to a low price ceiling. — [Melany Alaz Substack](https://melanyalaz.substack.com/p/your-099-starter-pack-is-the-most)

**Premium currency vs direct price**
- One guide claims games with earned premium currency see 20-30% higher first-purchase conversion; no source given. — [generalistprogrammer](https://generalistprogrammer.com/tutorials/mobile-game-monetization-complete-revenue-strategy-guide-2025)
- No source found that compares currency bundles with direct-price items head to head.

**Season / battle pass**
- Sensor Tower State of Mobile Gaming 2023: 41% of top-grossing games had season passes (2023 figure). — via [GameAnalytics, Battle Passes](https://www.gameanalytics.com/blog/battle-passes-mobile-gaming) and [Mistplay, subscription monetization](https://business.mistplay.com/resources/mobile-game-subscription-monetization)
- Battle passes use a free and a paid track; VIP subscriptions are a different model (passive perks such as no ads, daily bonuses, shop discounts). — [Naavik, VIP Subscriptions](https://naavik.co/f2p-mobile/vip-subscriptions-recurring-revenue-revolution/); [Adrian Crook](https://adriancrook.com/subscription-models-for-mobile-games/)
- Subscriptions cited at 36% of mobile gaming revenue in 2022 with a $11B projection for 2025 (secondary blog citing older data; unreliable). — [Udonis](https://www.blog.udonis.co/mobile-marketing/mobile-games/subscription-monetization)

**Supporter packs and tip jars**
- itch.io (2015): a developer described the "support a developer" option as a tip jar and reported receiving one $10 tip. — [itch.io forum post](https://itch.io/post/4225/view-in-topic)
- Steam community (2021): indie developers sell optional cosmetic "supporter pack" DLC, and commenters say players like buying it to support a game they love (anecdote, no revenue data). — [Steam Community discussion](https://steamcommunity.com/discussions/forum/10/3092275748083420918)

**Store fee (affects all purchases)**
- Google Play's 2026 changes set the service fee at 10% on a developer's first $1M of annual earnings (previously 15%), live from June 30, 2026 in the US, UK and EEA; rollout to other markets is staggered and program conditions apply. — [Android Developers Blog, June 2026](https://android-developers.googleblog.com/2026/06/play-expanded-billing.html?hl=es_CL); [gHacks](https://www.ghacks.net/2026/06/25/google-play-billing-choice-program-goes-live-june-30-with-lower-developer-fees-and-third-party-billing/); [Google Play service fees help page](https://support.google.com/googleplay/android-developer/answer/112622)

### Inferences
- With credits already earned by play and 100-150 cosmetics, the lowest-friction purchases are: (a) a credits pack sold for real money (premium currency that is the same as the earned one), (b) a few cosmetics or bundles sold only for money, (c) a one-time "supporter pack" that unlocks an exclusive cosmetic set plus a credit bonus, and (d) remove-ads if ads are added. A one-time unlock fits an offline single-player game better than a subscription or season pass, which need regular new content and a server-side clock.
- Because a remove-ads purchase sells mostly in the first week, it should be visible early and, if the game only uses rewarded ads, should mean "get the reward without watching" rather than "remove ads the player never sees".
- A season pass is a poor fit for a solo developer: it is a content treadmill and the evidence for it comes from top-grossing games with live teams. The existing daily challenge and goals list already provide the free side of that loop.
- For a New Zealand developer, which fee tier applies depends on when the 2026 rollout reaches NZ; it is 15% or 10% of purchase revenue either way under $1M.

### Gaps
- No reliable 2025-2026 data on remove-ads price points and take-up from a primary dataset.
- No data comparing a premium currency with direct pricing.
- No published revenue numbers for supporter packs or tip jars in free mobile games (only anecdotes from PC/itch.io).
- No 2025-2026 figure for season-pass adoption among casual (not top-grossing) games.
- The date at which the 10% Google Play tier applies in New Zealand was not confirmed.

## 3. Payer conversion, ARPPU and ARPDAU for casual and hyper-casual on Android (2025-2026), with Tier-1 / AU-NZ where available

### Takeaway
Roughly 1-2% of players ever pay in a typical free mobile game; casual games treat 0.5-1% as acceptable. GameAnalytics' live hub puts median ARPPU at about $10.46 (75th percentile $24.84), all genres. Ad-only hyper-casual earns a few cents per daily user; hybrid titles earn several times more.

### Cited Findings
- GameAnalytics Benchmarks Hub (live, games with at least 10,000 MAU, rebuilt monthly): median ARPPU about $10.46, 75th percentile about $24.84; no genre split in the excerpt. — [GameAnalytics Benchmarks Hub](https://www.gameanalytics.com/benchmarks-hub)
- Casual puzzle ARPPU $8-15 monthly vs mid-core strategy $40-90, attributed to GameAnalytics 2025 by a glossary site; not confirmed on GameAnalytics' own pages. — [Coinis, ARPPU glossary](https://coinis.com/glossary/average-revenue-per-paying-user)
- Daily payer conversion 0.8-1.2% among top-15% games (GameAnalytics, June 2018-May 2019 data; dated). — [Playio, ARPPU in mobile games](https://blog.playio.co/arppu-mobile-games)
- Most casual genres consider 0.5-1% payer conversion acceptable. — [Juego Studio, ARPDAU Benchmarks by Genre](https://www.juegostudio.com/blog/arpdau-benchmarks-by-game-genre)
- General IAP conversion benchmarks of about 1.6-2%. — [AppAgent](https://appagent.com/blog/mobile-game-ad-monetization/); Unity: 1.83% (see section 2).
- A guide states that no reliable published payer-conversion figure exists for casual puzzle games. — via [Game Growth Advisor](https://gamegrowthadvisor.com/blog/2026-04-16-hybrid-casual-game-design-strategy-2026/)
- ARPDAU: hypercasual $0.03-0.08; hybrid-casual $0.15-0.50 or $0.08-0.15; casual hybrid $0.08-0.25 (sources disagree; see section 1). — [Playio](https://blog.playio.co/arpdau-benchmarks-mobile-games); [Game Growth Advisor](https://gamegrowthadvisor.com/blog/2026-04-16-hybrid-casual-game-design-strategy-2026/); [Galaxy4Games](https://galaxy4games.com/en/knowledgebase/blog/mobile-game-monetization-trends-2026-what-publishers-and-studios-should-track)
- Retention context: Adjust 2025 all-genre D1 average 27%, with hypercasual and hybrid-casual tied highest at 27%; top hypercasual titles aim for about 40% D1 / 10% D7 (Voodoo / GameAnalytics via Genzopia); a Sensor Tower table gives top-25 D7 of 16.08% hybrid-casual and 13.25% hypercasual. — [Innovecs, Retention Benchmarks 2026](https://www.innovecsgames.com/blog/mobile-game-retention-benchmarks/); [Genzopia](https://www.genzopia.com/blog/hyper-casual-games-statistics-2026)
- Market concentration: Sensor Tower data (cited second-hand) says all games outside the top 1% shared 7.5% of IAP revenue in 2025. — via [oceanviewgames](https://oceanviewgames.co.uk/blog/posts/monetise-your-game) / [mutop100](https://www.mutop100.com/guides/how-to-make-money-from-a-mobile-game) (search summary)

### Inferences
- For planning, assume 0.5-2% of installs ever buy something and a typical payer spends a few dollars (a small cosmetic game will sit below the GameAnalytics median of $10.46, which includes games built around spending).
- Tier-1 and AU/NZ players pay more for both ads and purchases, but no AU/NZ-specific conversion or ARPPU figure was found.

### Gaps
- No 2025-2026 payer-conversion or ARPPU figures split by Android vs iOS, by casual sub-genre, or for AU/NZ.
- No primary GameAnalytics genre-filtered numbers were reachable (the hub needs interactive filtering).

## 4. Case studies: successful casual/physics games and cosmetics-only shops; indie and solo examples

### Takeaway
The best-documented cosmetics-first success is Crossy Road (2014-2015): purchases were cosmetic only, and rewarded video ads (opt-in, no energy timers) were a major share of early revenue. Hard 2025-2026 numbers from solo-developer free mobile games with cosmetics or supporter packs were not found.

### Cited Findings
- Crossy Road (launched late 2014): characters were cosmetic only and gave no gameplay advantage; players spent earned coins in a gumball-style prize machine; rewarded video ads appeared only at random moments and there was no energy mechanic or time gate. — [Mobile Dev Memo, Crossy Road case study](https://mobiledevmemo.com/crossy-road-a-case-study-in-mobile-ad-monetization/)
- Crossy Road grossed over $1M from video ads (Unity Ads) about 20 days after launch (2015). — [TouchArcade, Jan 2015](https://toucharcade.com/2015/01/14/crossy-road-earns-a-million-with-ads/); [Game Developer](https://www.gamedeveloper.com/business/how-i-crossy-road-i-made-1-million-from-video-ads)
- About $10M in the first 90 days, roughly $3M of it from video ads (developer claims, 2015). — [Mobile Dev Memo](https://mobiledevmemo.com/crossy-road-a-case-study-in-mobile-ad-monetization/)
- Supercent hybrid-casual titles: about 70% ads / 30% IAP. — [Game Growth Advisor](https://gamegrowthadvisor.com/blog/2026-04-16-hybrid-casual-game-design-strategy-2026/)
- A 2025 launch with $6k/day IAP revenue alongside interstitial, rewarded and banner ads (newsletter case note; title not needed here). — [Felix Braberg, Mobile Ad Monetization Newsletter](https://felixbraberg.substack.com/p/the-mobile-ad-monetization-newsletter-57a)
- A solo/indie developer's own test: removing interstitials for payers and for the first 10 levels raised week-one revenue per player 60%; a pricier remove-ads variant raised ad revenue 70% compared with the cheaper one. — [Grishakof](https://grishakof.com/blog/en/guides/how-much-do-mobile-games-make/) (search excerpt)
- Tip jar anecdote: one $10 tip (itch.io, 2015). — [itch.io](https://itch.io/post/4225/view-in-topic)

### Inferences
- The Crossy Road pattern (earned coins, cosmetic characters, random-chance prize machine, opt-in rewarded video for more coins, no energy) maps closely onto this game's existing credits and cosmetics; it is the closest known model, though from 2015 and at a scale a solo game will not reach.
- A random prize machine is a loot-box-like mechanic; if added, the odds should be shown and it should never be sold directly for money (an inference about regulatory and player-trust risk; not researched here).

### Gaps
- No 2025-2026 physics-game or cosmetics-only mobile case study with revenue numbers was found.
- No verified solo-developer free mobile game postmortem with installs, ad revenue and supporter-pack revenue for 2025-2026. One roundup's "$2.1M yearly revenue" indie claim was judged unreliable and left out.

## 5. Realistic revenue for an indie game at 1k, 10k and 100k installs: ads vs purchases

### Takeaway
At small scale both ads and purchases earn little: a back-of-envelope estimate built from the benchmarks above gives roughly tens to a few hundred US dollars per 1,000 installs over a game's life, scaling roughly linearly. Purchases from a cosmetic shop and supporter pack are likely to be in the same range as rewarded ads, and they are the only income that does not need a live connection at the moment of play.

### Cited Findings
- Ad earnings scale with impressions, not installs; install counts only matter through daily users. — [scienceofapps](https://scienceofapps.com/blog/admob-earnings/); [Ad Revenue Calculator](https://www.appadrevenue.com/admob-revenue-calculator)
- Benchmarks used below: D1 about 27% (Adjust 2025) — [Innovecs](https://www.innovecsgames.com/blog/mobile-game-retention-benchmarks/); hypercasual ad ARPDAU $0.03-0.08 — [Playio](https://blog.playio.co/arpdau-benchmarks-mobile-games); Tier-1 Android rewarded eCPM about $9-16 (Appodeal-based, AU $15-17) — [Moonetix](https://moonetix.com/academy/monetization/highest-cpm-countries); payer conversion 0.5-2% — [Juego Studio](https://www.juegostudio.com/blog/arpdau-benchmarks-by-game-genre), [AppAgent](https://appagent.com/blog/mobile-game-ad-monetization/); median ARPPU $10.46 — [GameAnalytics](https://www.gameanalytics.com/benchmarks-hub); Google Play fee 10-15% under $1M — [Google Play help](https://support.google.com/googleplay/android-developer/answer/112622)
- Discoverability: of 190,000 new games in 2025, only 2,500 passed 500,000 downloads in their first year. — [GameDevReports / Moloco](https://gamedevreports.substack.com/p/moloco-how-the-best-mobile-games)

### Inferences
(All arithmetic below is the researcher's own estimate from the cited benchmarks, not a sourced figure.)
- Lifetime active days per install: with D1 27%, D7 about 10% and D30 about 3%, one install gives roughly 5-6 days of play over the first three months.
- Rewarded-only ads: about 1-2 rewarded views per daily player at a Tier-1/AU-NZ eCPM of about $10-15 gives about $0.01-0.03 per daily player, so about $0.05-0.18 per install. Adding capped interstitials between runs could bring it toward the hypercasual $0.03-0.08 ARPDAU, about $0.17-0.46 per install, at some retention cost.
- Purchases: 0.5-2% of installs paying about $3-10 each, minus a 10-15% store fee, gives about $0.01-0.18 per install.
- Rough lifetime totals (USD, before tax):
  - 1,000 installs: ads about $50-450; purchases about $15-180.
  - 10,000 installs: ads about $500-4,600; purchases about $150-1,800.
  - 100,000 installs: ads about $5,000-46,000; purchases about $1,500-18,000.
  The low end assumes rewarded-only ads and a mostly offline or non-Tier-1 audience; the high end assumes interstitials and a Tier-1/AU-NZ audience. A large share of play happening offline cuts ad revenue in proportion.
- At 1k installs, revenue is mostly symbolic; the decision there is about player goodwill and setting up the systems, not income. At 100k installs, adding rewarded ads plus a small purchase range is worth the integration work.
- Integration cost to weigh: an ad SDK brings consent (GDPR/UMP) screens, network code, privacy-policy and Data safety form changes, and an AdMob account; a Play Billing purchase brings a merchant account and tax handling. These costs were not researched in detail.

### Gaps
- No primary 2025-2026 postmortem from a solo developer reporting ad and purchase revenue at 1k/10k/100k installs was found.
- No sourced figure for rewarded views per daily player in casual games, or for D30 retention for casual games, so the estimates above rest on assumptions stated in the inference.
- AdMob payout thresholds, NZ tax treatment (GST on digital sales, income tax) and Google's merchant requirements for NZ were not researched.
