# Free mobile game monetization: design patterns players accept (for a small offline casual physics game, 2024-2026)

Research scope note: searches used only generic terms and published game names. Two key hosts (gamerefinery.com and unity.com) could not be fetched from this session (blocked by the session's network policy), so GameRefinery and Unity material below comes from search-result snippets, not full-page reads. Many of the canonical case studies (Crossy Road, Rocket League, Fall Guys, Mario Kart Tour) are 2014-2022; they are marked by year. Several trend pieces on "pass fatigue" are low-quality blogs and are flagged as such.

## 1. Cosmetic-only monetization: what sells, price tiers, and currency structure

### Takeaway
Cosmetics sell when they are visible, express identity, and can also be earned through play; the best-known cosmetic-only free game (Crossy Road, 2014-15) priced each character at about $0.99 or 100 earned coins, kept ads opt-in, and made most money from ads. The 2025 regulatory direction (EU CPC principles, FTC v. HoYoverse) pushes against layered premium currencies and towards showing real-money prices, which favours direct real-money pricing or a single, clearly priced currency for a small game.

### Cited Findings
**What makes a cosmetic sell**
- Naavik's "Selling Cosmetics" series frames the player's character as "an extension of the self", and lists conditions that raise cosmetic value: visibility of the player's own character and items, visibility of other players, a strong thematic/aesthetic foundation, and celebrity appeal; visibility matters most when moment-to-moment play does not already show the item off (snippet only; full article not readable) — [Naavik, Selling Cosmetics part 1](https://naavik.co/deep-dives/selling-cosmetics-part1/); [Naavik, part 2](https://naavik.co/f2p-mobile/selling-cosmetics-part-2/)
- Meta's developer guidance: a cosmetic that only the player sees has less impact than one others can admire — [Meta Horizon monetization tips](https://developers.meta.com/horizon/resources/monetization-tips-iap/)
- Academic work on avatars found a "wardrobe effect": players create many looks but use one favourite consistently — [Univ. of Washington avatars paper](https://faculty.washington.edu/alexisr/avatars.pdf)

**Crossy Road (2014-2015) — the reference cosmetic-only free game**
- Purchases are new characters that are purely aesthetic and give no gameplay advantage; co-founder Andy Sum cited Dota 2's cosmetic-only model as the inspiration; the developers wanted every player "on a level playing field" — [PocketGamer, 2014/15](https://www.pocketgamer.com/crossy-road/crossy-road-uses-a-free-to-play-model-to-make-over-1m-without-going-the-dungeon/); [Red Bull interview](https://redbull.com/gb-en/crossy-road-hipster-whale-interview)
- Characters can be bought for about $0.99 each or won from a "Prize Machine" for 100 coins; coins come from play, opt-in video ads and periodic free gifts; seasonal characters (e.g. Festive Chicken) were given free at Christmas (fan wiki, may be dated) — [Crossy Road Wiki, Mummy](https://crossyroad.fandom.com/wiki/Mummy); [Festive Chicken](https://crossyroad.fandom.com/wiki/File:FestiveChickenGamePlay.png)
- Ads were opt-in and "completely unobtrusive"; the game earned over $1M from Unity Ads on iOS alone and reportedly over $6M from video ads in its first 90 days (figures vary by source) — [Unity blog, 2015](https://blog.unity.com/community/crossy-road-and-unity-ads); [Mobile Dev Memo case study](https://mobiledevmemo.com/crossy-road-a-case-study-in-mobile-ad-monetization/); [TouchArcade, Jan 2015](https://toucharcade.com/2015/01/14/crossy-road-earns-a-million-with-ads/)
- Note: the Prize Machine is a random draw paid with earned coins, which can return duplicates — [Prize Machine guide](https://dk390jyuckgat.cloudfront.net/1222584160-your-guide-to-crossy-road-the-prize-machine)

**Subway Surfers**
- All characters are cosmetic-only with no stat advantage; roster grew from 17 characters (2012) to 160+ (counts vary by source) — [8ration character breakdown](https://www.8ration.com/blogs/?p=12568); [Wikipedia](https://wikipedia.com/wiki/Subway_Surfers)
- "Season Hunt" is a tiered event track: complete tiers to unlock e.g. a board at tier 10 and a new character at tier 30 — [Google Play event listing](https://play.google.com/store/apps/eventdetails/4829575732841761725)
- 2013 analysis: monetization "very gentle"; the world tour changes the city monthly and adds characters; some boards leave the store next month — [Deconstructor of Fun, 2013](https://www.deconstructoroffun.com/blog//2013/02/monetizing-infinite-runner.html)

**Rocket League (Dec 2019) — moving from loot crates to a direct shop**
- Psyonix replaced paid random crates with "Blueprints" (you see the item before paying to build it) and a rotating Item Shop paid in Credits — [Game Developer](https://www.gamedeveloper.com/console/latest-i-rocket-league-i-update-replaces-loot-boxes-with-an-item-store)
- Launch prices were attacked: one Blueprint cost 2,000 credits; an item that had traded for about $2 cost about $14 in the shop. Psyonix roughly halved prices and refunded the difference to players who had paid the old price — [PC Gamer](https://www.pcgamer.com/rocket-league-players-arent-happy-with-loot-boxes-being-replaced-by-a-shop); [Nintendo Life](https://www.nintendolife.com/news/2019/12/rocket_league_dev_reduces_item_shop_and_blueprint_pricing_as_it_did_not_meet_community_expectations)

**Fall Guys (June 2022) — premium currency copied from Fortnite**
- Going free added "Show-Bucks" premium currency; most skins were 800 Show-Bucks while the smallest bundle was $7.99 for 1,000, a structure critics said copied Fortnite's V-Bucks "down to the quantities and the pricing". Earlier owners got a "Legacy Pack" plus the first pass free — [GameLuster opinion](https://gameluster.com/opinion-fall-guys-free-to-play-monetization-fall-from-grace/); [GamerJournalist](https://gamerjournalist.com/all-fall-guys-changes-on-free-to-play-release/)

**Hill Climb Racing 2 (driving physics, closest commercial analogue)**
- Store listings show Season Pass $4.99, Premium Pass+ $7.49, VIP subscription $9.99 and VIP Diamond $19.99, plus gem bundles; listing also discloses paid random items — [App Store listing](https://apps.apple.com/us/app/-/id1146465836)
- Fingersoft says VIP subscriptions have been "a cornerstone" of HCR2 monetization for years and that live content has run for almost the whole life of the game — [Global Games Forum on Fingersoft](https://www.globalgamesforum.com/news/from-organic-growth-to-live-services-how-fingersoft-masters-long-term-player-engagement)
- March 2025 patch added Diamond VIP and Premium+ with double mastery XP and more coins — [Fingersoft patch notes v1.65.0](https://fingersoft.com/news/2025/03/24/patch-notes-hcr2-v1-65-0)

**Currency structure (soft only / soft + hard / direct real money)**
- EU CPC Network "Key Principles on In-game Virtual Currencies" (21 March 2025): where items are bought with a purchasable currency, show the real-money price clearly; avoid mixing currencies and multi-step exchanges; avoid forcing players to buy unwanted leftover currency. Currencies earned only through gameplay are out of scope. Soft law, not binding, but used in the Star Stable investigation — [Reed Smith Q&A](https://www.reedsmith.com/en/perspectives/2025/03/qas-on-the-eu-consumer-protection-authorities-joint-guidance-paper); [Bird & Bird](https://www.twobirds.com/en/insights/2025/european-move-towards-protecting-users-from-harmful-practices-in-video-games-eu-consumer-protection); [PocketGamer.biz](https://www.pocketgamer.biz/new-eu-guidelines-demand-transparency-for-in-game-purchases)
- FTC v. HoYoverse (Genshin Impact, Jan 2025): $20M settlement; FTC alleged loot boxes were sold through "a confusing chain of currency bundles" that obscured real cost, misled about odds, and used limited-time promotions; settlement bars selling loot boxes to under-16s without parental consent — [FTC business guidance blog](https://ftc.gov/business-guidance/blog/2025/01/level-tips-businesses-ftcs-settlement-genshin-impact-developer-hoyoverse); [PocketGamer.biz](https://www.pocketgamer.biz/hoyoverse-agrees-to-20-million-settlement-with-ftc-over-loot-boxes)
- Mario Kart Tour (Sept 2022) removed its gacha "pipe" and replaced it with a "Spotlight Shop" selling specific drivers/karts for Rubies; coverage and players called it a welcome change — [GamesRadar](https://www.gamesradar.com/mario-kart-tour-ends-gacha-in-favor-of-a-fortnite-style-item-shop); [Kotaku](https://kotaku.com/mario-kart-tour-gacha-pipe-rubies-spotlight-shop-items-1849492461)

### Inferences
- For this game, trails, fire effects and tyre looks are the right product type because they are seen constantly on screen and on the shared result card; and in two-player they are seen by the other player (Naavik's "visibility of others").
- The simplest model consistent with 2025 EU/FTC direction is: keep credits soft-only (earned only, never sold), and sell a small number of cosmetic items or packs directly for real money at store-displayed prices. This avoids a second currency entirely, and avoids the "real price must be shown" and "leftover currency" problems.
- Crossy Road's $0.99 / 100-coin dual price is the template: every paid item also has an earnable route (or a clearly separate "paid-only" small set). Price tiers that fit a casual game: about $0.99-$1.99 single items, $2.99-$4.99 themed packs, one supporter pack around $4.99-$9.99 (inferred from Crossy Road, HCR2 pass price and hybridcasual no-ads pricing below, not from a single source).
- Rocket League shows launch prices are judged against what players think items are worth; starting low is safer than cutting later (Psyonix had to refund).

### Gaps
- No reliable 2024-2026 data on which cosmetic category (skins vs trails vs effects vs emotes) sells best in casual mobile games; I found none published.
- No published sales data for golf games or Rider-style (Ketchapp) games on cosmetics specifically.
- Could not read Naavik's cosmetics articles in full.

## 2. Season pass / battle pass in casual games, offline feasibility, and fatigue

### Takeaway
Passes are mainstream in casual mobile (GameRefinery: about two-thirds of tracked casual games run one), priced cheaply ($4.99-$8.99) with a free track that must feel worthwhile; but they are a recurring content commitment, can be defeated by changing the device clock offline, and 2025-2026 player commentary shows growing "pass fatigue".

### Cited Findings
- GameRefinery: around 66% of casual games in its live-events tracker feature a battle pass; one figure puts about 60% of US iOS top-grossing games vs 14% outside the top 20% (dates 2021-2024) — [GameRefinery battle pass trend](https://www.gamerefinery.com/battle-pass-trend-mobile-games/); [PocketGamer.biz on GameRefinery](https://www.pocketgamer.biz/data-and-research/72122/gamerefinery-mobile-games-battle-pass-trend/)
- GameRefinery March 2024: in one casual title both tracks gave the same prize types but premium gave far larger quantities; some premium passes also removed forced ads for the season — [GameRefinery March 2024 review](https://www.gamerefinery.com/mobile-game-market-review-march-2024/)
- Free track design: free players see premium rewards next to their own; if free rewards feel weak, players disengage before they could convert — [GameRefinery, 12 ways to improve battle passes](https://www.gamerefinery.com/12-ways-to-take-battle-passes-to-the-next-level-in-mobile-games/) (snippet only)
- Variants: Call of Duty: Mobile used rewarded ads to unlock premium-track rewards; a July-August 2026 bulletin describes a hybrid where spins earned in normal play give a free reward and add a premium reward to a second layer — [GameRefinery July-Aug 2026 review](https://www.gamerefinery.com/mobile-game-market-review-july-august-2026/)
- Hybridcasual: in Voodoo's Mob Control the cheap No Ads and Season Pass purchases make up most purchase volume (data.ai via AppMagic/Naavik) — [Naavik, Evolution of Hybridcasual](https://naavik.co/deep-dives/evolution-of-hybridcasual-deepdive/); [AppMagic Q2 2025 hybridcasual](https://appmagic.rocks/blog/q2hybridcasual-2025)
- Price points: Hill Climb Racing 2 Season Pass $4.99 / Premium Pass+ $7.49 — [App Store](https://apps.apple.com/us/app/-/id1146465836). Brawl Stars raised Brawl Pass from $6.99 to $8.99 and Brawl Pass Plus from $9.99 to $12.99 (announced Dec 2025, effective early 2026; regional prices vary) — [Supercell Brawl Stars blog](https://supercell.com/en/games/brawlstars/blog/news/new-power-brawl-pass-changes-and-a-new-starr-drop-2); [GamingonPhone](https://gamingonphone.com/news/brawl-stars-brawl-pass-update-brings-major-changes-keys-vault-price-adjustments)
- Subway Surfers' "Season Hunt" is a casual-game example of a tiered seasonal track with cosmetic rewards (board at tier 10, character at tier 30) — [Google Play event](https://play.google.com/store/apps/eventdetails/4829575732841761725)
- Fall Guys (2022) pass backlash: players said fame-based progression "doesn't motivate players to play better" and encourages AFK farming — [GamesRadar](https://gamesradar.com/fall-guys-fans-arent-happy-about-the-new-battle-pass-progression-system); [NME](https://www.nme.com/news/fall-guys-players-criticise-the-games-new-progression-system-3257143)

**Offline / device clock**
- Offline games that trust the device clock are easy to exploit by moving the clock forward; detecting rollback is possible by saving the last seen time, forward jumps are harder — [Unity Discussions thread](https://discussions.unity.com/t/how-can-i-detect-the-passage-of-time-even-when-the-game-is-closed/1692831); [Unreal forum](https://forums.unrealengine.com/t/android-prevent-change-device-time-daily-reward-cheat/454841)
- Real cases: Wuthering Waves players unlocked unreleased content by setting system clocks weeks ahead (patched); Pokémon GO coin farming via clock tampering — [PC Gamer](https://pcgamer.com/games/rpg/players-unlock-unreleased-content-in-live-service-game-ultimate-hacker-style-setting-their-system-clocks-forward-a-few-weeks)
- Mitigations used: fetch network time when online and store the offset; flag large backward jumps (Cell to Singularity's "Compromised Simulation" state); some games block players who change time — [Cell to Singularity wiki](https://cell-to-singularity.fandom.com/wiki/Compromised_Simulation); [Game Insight support](https://gameinsight.helpshift.com/hc/en/37-gi-web/faq/4014-i-ve-changed-my-time-settings-and-my-social-functions-are-now-restricted); [Unity Cloud Code server-time anti-cheat](https://docs.unity.com/en-us/cloud-code/scripts/use-cases/server-time-anti-cheat)

**Fatigue (2025-2026)**
- Commentary pieces describe passes in every genre and players asking whether the format is saturated; one claims players juggle 4-6 passes at once (unsourced) — [IDC Games blog](https://idcgames.com/en/blog/battle-pass-burnout-is-the-magic-over/); [Club386](https://www.club386.com/why-live-service-fatigue-growing-gamers/)
- PC Gamer opinion: "Battle passes make me never want to play a multiplayer game ever again"; PCWorld: passes make the writer play less — [PC Gamer](https://www.pcgamer.com/battle-passes-make-me-never-want-to-play-a-multiplayer-game-ever-again); [PCWorld](https://www.pcworld.com/article/398614/battle-passes-are-making-me-play-games-less-not-more.html)
- A roundup claims passes are about a fifth of mobile IAP revenue heading into 2026 (secondary figures, estimates vary; treat as unverified) — [ShaneTheGamer roundup](https://www.shanethegamer.com/research/battle-pass-statistics/)

### Inferences
- In a single-player offline game, clock cheating only lets a player get their own cosmetics sooner; it harms nobody else and is not worth fighting beyond a rollback check. The real risk is commercial: if the premium track is paid, a clock change lets players skip the time-gate they would otherwise pay to skip. The fix is to make pass progress come from play (XP per throw/goal), not from calendar days, so changing the clock gains little.
- A no-server pass is feasible if it is a "season" defined by content shipped in an app update (e.g. a permanent "Season 1" track of 30-50 tiers earned by XP from throws, goals, the daily challenge), with no hard expiry, rather than a calendar-timed pass. This also avoids FOMO (see section 7).
- Given fatigue, a small game's pass should be short, completable by a normal casual player, and never expire with paid rewards unclaimed.

### Gaps
- No primary 2025-2026 data on pass length (days) or tier count in casual games; GameRefinery pages could not be fetched.
- No published example of a fully offline (no server) battle pass in a commercial mobile game was found.
- Could not verify fatigue with hard engagement data; sources are opinion pieces.

## 3. Remove-ads and supporter packs ("pay once, support the developer")

### Takeaway
A "No Ads" purchase is the most common first purchase in hybridcasual games and, bundled with goodies, can be a large share of IAP revenue; but pure remove-ads conversion in older indie titles was tiny (0.08% in one case), so ads usually out-earn it unless the purchase also gives something players want.

### Cited Findings
- Color Block Jam (Rollic, 2024-25): any purchase removes interstitials and banners; the "No Ads" offer, a "Fail" offer and a $1.99 coin pack together are about 30% of monthly IAP revenue; new players get a long ad-free "honeymoon" with ads delayed until about level 15 — [AppMagic](https://appmagic.rocks/blog/q2hybridcasual-2025); [Gamesforum casual report, July 2025](https://investgame.net/wp-content/uploads/2025/07/Gamesforum-Intelligence-Casual-Gaming-Report.pdf)
- Voodoo: an "Ad-free Adventure" placement accounted for about 50% of IAP revenue in one title; no-ads priced $3-5 in Mob Control vs $9.99 in another game — [Naavik, Evolution of Hybridcasual](https://naavik.co/deep-dives/evolution-of-hybridcasual-deepdive/)
- A 2026 guide describes "No Ads" as typically a player's first IAP and the gateway to the second — [Innovecs Games 2026 guide](https://www.innovecsgames.com/blog/mobile-game-monetization/)
- Of top-100 downloaded games studied, half showed a pop-up offer to remove ads (often with other benefits); only seven offered a pure "No ads" purchase, six of them hyper/hybrid-casual; unclear statements of what is removed confuse players — [PocketGamer.biz](https://www.pocketgamer.biz/the-key-to-success-how-top-100-downloaded-games-implement-interstitial-ads-and-related-in-app-purchases); [Gamigion](https://www.gamigion.com/how-top-100-games-implement-interstitial-ads-and-iap/)
- Breakout Ninja (indie): $23,000 ad revenue vs $1,100 from a $1.99 remove-ads IAP, about 0.08% conversion — [Game Developer](https://gamedeveloper.com/business/-i-breakout-ninja-i-dev-highlights-the-waning-appeal-of-ad-removal-iaps)
- Tundra Games (2015): bundled remove-ads into a "VIP pack" with coin doubler and gold; $183 IAP vs $1,118 ads in the reported period — [Game Developer, Going Free post-mortem](https://www.gamedeveloper.com/business/going-free-post-mortem)
- Tiltagon dev: most free-game players never buy ad removal, so offer a rewarded-video alternative — [PocketGamer.biz](https://www.pocketgamer.biz/the-experimental-monetisation-of-tiltagon)
- Fall Guys (2022) "Legacy Pack" rewarded existing owners with exclusive cosmetics and the first pass when the game went free — [GamerJournalist](https://gamerjournalist.com/all-fall-guys-changes-on-free-to-play-release/)
- GameRefinery: some premium passes remove forced ads for the season — [GameRefinery March 2024](https://www.gamerefinery.com/mobile-game-market-review-march-2024/)

### Inferences
- This game has no forced ads today, so a "remove ads" purchase has nothing to remove. A "Supporter Pack" (one-off, e.g. $3.99-$6.99) giving an exclusive visible cosmetic set (gold rim, supporter trail), a credits bonus, and a "thank you" badge on the result card fits the Fall Guys Legacy Pack / Crossy Road spirit better than adding ads in order to sell their removal.
- A "Founder's pack" for players who installed before monetization went live (free, like Fall Guys' Legacy Pack) is a low-cost goodwill gesture; locally it can be granted to any save file created before the update version.
- If rewarded ads are added, the supporter pack can also auto-grant rewarded-ad rewards without watching (a common "ad-free" perk), which avoids players paying to remove something they chose.

### Gaps
- No 2024-2026 indie postmortem reporting "supporter pack" revenue specifically was found.

## 4. Rewarded-ad design players accept

### Takeaway
Rewarded ads work when they are strictly opt-in, placed at natural decision moments (after a run, on the result screen, in the shop) and capped; players uninstall over ads after every round and ads they cannot close. Google Play policy forbids interstitials during gameplay and requires full-screen non-opt-in ads to be closeable within 15 seconds.

### Cited Findings
- Rewarded ads are opt-in videos (typically 15-30 s) for an in-game reward; best triggers are moments of real desire or frustration (after a failed level, daily bonus, shop), not timers — [AppSamurai](https://appsamurai.com/blog/rewarded-ads-in-mobile-games-strategy-data-and-best-practices/) (vendor blog; its 45% revenue-share claim is unverified)
- Unity (Feb 2025): pick placements using engagement-rate data per placement location — [Unity, rewarded ad systems](https://unity.com/blog/rewarded-ad-systems) (snippet only)
- Pangle suggests for casual games a cap of about 5-8 ads per 20-50 minutes of play, spaced out — [Pangle](https://www.pangleglobal.com/resource/27805)
- CrazyGames: slower games where players happily watch for a hint/undo monetize rewarded ads well — [CrazyGames rewarded ads deep dive](https://docs.crazygames.com/resources/rewarded-ads-deep-dive/)
- Crossy Road (2014-15) gave coins for opt-in videos and periodic free gifts, and made most money from ads while staying "unobtrusive" — [Unity blog](https://blog.unity.com/community/crossy-road-and-unity-ads)
- Call of Duty: Mobile used rewarded ads to unlock premium pass rewards — [GameRefinery July-Aug 2026](https://www.gamerefinery.com/mobile-game-market-review-july-august-2026/)
- GameRefinery has an analysis on building better mechanics for rewarded ads (not readable here) — [GameRefinery](https://gamerefinery.com/how-to-build-better-mechanics-for-rewarded-in-game-ads)
- Google Play Disruptive Ads / Better Ads Experiences (effective 30 Sept 2022): no ads during gameplay or at the start of a level; full-screen interstitials not closeable after 15 s are banned (opt-in ads and ads after a score screen exempt); no fake dismiss buttons; no ads where users normally tap for something else; interstitials allowed at natural breaks — [Google Play policy 12271244](https://support.google.com/googleplay/android-developer/answer/12271244); [Google Play Disruptive Ads 9857753](https://support.google.com/googleplay/android-developer/answer/9857753); [TechCrunch](https://techcrunch.com/2022/07/28/google-announces-new-play-store-policies-around-intrusive-ads-impersonation-and-more/)
- Player sentiment: forum users report deleting games for ads after every level and after every lost life; one estimated spending about 50% of their time watching ads; complaints about ads with no X button (8 Ball Pool) — [Android Central forum](https://forums.androidcentral.com/threads/games-getting-ridiculous-with-ads.1039311); [Android Central, "Abusive ad practices have killed mobile gaming for me"](https://www.androidcentral.com/phones/abusive-ad-practices-have-killed-mobile-gaming-for-me); [SikayetVar](https://www.sikayetvar.com/en/8-ball-pool-us/8-ball-pool-shows-too-many-ads-without-exit-button-on-android)

### Inferences
- For a short-session throw game, the natural slots are: "double credits" button on the result screen (offered, never auto-played); one free daily spin/gift; one extra daily-challenge attempt per day; "retry this throw" only in casual modes, never in the daily challenge leaderboard-equivalent or two-player.
- Daily cap (e.g. 3-5 rewarded views/day) keeps ads from becoming the dominant way to earn credits and keeps the earned economy meaningful.
- Ad SDKs need a network; offline players simply don't see the button. Single-player must not lose anything core when offline (rule 18 of the project). Adding an ad SDK also adds tracking/consent (GDPR/UMP) and privacy-policy work; that is an inference, not sourced here.
- Never place an ad between aiming and launch, or between a throw and its result count-up; that is the moment Google's policy and player complaints both target.

### Gaps
- No 2025-2026 primary study on rewarded-ad frequency for very short sessions (under 1 minute per round); Unity's full article could not be fetched.
- Did not find r/AndroidGaming threads directly (Reddit not returned by search); used other forums instead.

## 5. Starter packs and limited-time offers: ethical vs manipulative, and effect on the soft economy

### Takeaway
Regulators in 2025 named limited-time pressure and obscured prices as harmful (FTC v. HoYoverse; EU CPC principles), so an ethical small game can sell a clearly priced, one-off starter/supporter pack that never expires on a countdown, and should not sell the soft currency at all if it wants earned credits to keep their meaning.

### Cited Findings
- FTC (Jan 2025) alleged HoYoverse's promotions implied desirable prizes were available only for a limited time, and that a confusing chain of currency bundles hid real cost — [FTC business blog](https://ftc.gov/business-guidance/blog/2025/01/level-tips-businesses-ftcs-settlement-genshin-impact-developer-hoyoverse); [Deceptive Design summary](https://www.deceptive.design/articles/genshin-impact-game-developer-will-be-banned-from-selling-lootboxes-to-teens-under-16-without-parental-consent-pay-a-20-million-fine-to-settle-ftc-charges)
- FTC also cites Epic's 2022 $520M settlement including dark-pattern allegations — [FTC business blog](https://ftc.gov/business-guidance/blog/2025/01/level-tips-businesses-ftcs-settlement-genshin-impact-developer-hoyoverse)
- EU CPC (March 2025): show real-money prices, avoid multi-currency exchanges and forcing unwanted leftover currency — [Linklaters](https://techinsights.linklaters.com/post/102k6t4/game-changer-eu-introduces-consumer-protection-guidance-for-in-game-virtual-curr); [Arthur Cox](https://www.arthurcox.com/insights/eu-consumer-protection-new-principles-for-virtual-currencies-in-video-games/)
- Color Block Jam's top IAPs include a "Fail" offer (shown after failing) and a $1.99 coin pack — [AppMagic](https://appmagic.rocks/blog/q2hybridcasual-2025)
- Rocket League 2019: inflated launch prices were read by players as deliberate anchoring so later cuts looked generous; Psyonix refunded the difference — [PC Gamer](https://www.pcgamer.com/rocket-league-players-arent-happy-with-loot-boxes-being-replaced-by-a-shop); [Wccftech](https://wccftech.com/rocket-league-blueprint-prices-slashed-backlash/)

### Inferences
- Ethical starter pack for this game: available permanently (or until bought), shown once after the player has finished a few throws and opened the garage, priced in the store's local currency, listing exactly what it contains, with no countdown. Rotating "featured" items can change weekly without a timer that says "gone forever".
- To protect earned credits: sell cosmetics (or packs) for money, not credits. If credits are ever sold, every credit-priced item effectively gets a money price, and earned credits feel cheap. Keeping a "paid-only" set small and distinct (e.g. supporter rim) while the 100-150 existing items stay earnable keeps the earned economy intact.
- Never retro-actively raise credit prices of existing items when monetization launches; players will notice in a game that already has a known economy.

### Gaps
- No sourced 2024-2026 data on how adding paid currency affected earned-currency perception in a specific casual game.

## 6. Economy balance and avoiding pay-to-win in casual two-player

### Takeaway
The accepted line in successful free games is "money buys looks, not power" (Crossy Road, Subway Surfers characters, Rocket League); boosts that change outcomes in head-to-head play are pay-to-win and draw backlash.

### Cited Findings
- Crossy Road: purchases cosmetic only, "level playing field" — [PocketGamer](https://www.pocketgamer.com/crossy-road/crossy-road-uses-a-free-to-play-model-to-make-over-1m-without-going-the-dungeon/)
- Subway Surfers characters give no stat advantage; but boards (which let a player survive a crash) were described in 2016 as the main paid feature — [Game World Observer 2016](https://gameworldobserver.com/2016/06/24/subway-surfers-gameplay-analysis); [8ration](https://www.8ration.com/blogs/?p=12568)
- Hill Climb Racing 2 VIP tiers sell double mastery XP and more coins (progression acceleration) — [Fingersoft v1.65.0 notes](https://fingersoft.com/news/2025/03/24/patch-notes-hcr2-v1-65-0)
- Brawl Stars: Supercell itself linked its 2023 removal of Boxes to a later decline in players; Starr Drops (random rewards) remain in the pass — [Supercell blog](https://supercell.com/en/games/brawlstars/blog/news/new-power-brawl-pass-changes-and-a-new-starr-drop-2)

### Inferences
- Since this game already removed boosts, the rule should be: nothing bought with money changes tyre physics, score, or medal thresholds. In two-player, cosmetics should be visible to the opponent (raises their value) but have identical physics.
- A paid credit multiplier ("VIP doubles credits") is not pay-to-win in a cosmetic-only economy, but it does devalue the time-to-earn for free players; a modest, permanent bonus in a supporter pack (e.g. +25%) is gentler than a doubler.
- The Subway Surfers "board" example shows how a "cosmetic-looking" item that saves a run becomes power; avoid any "retry/revive" purchase in two-player or the daily challenge.

### Gaps
- No source found on casual two-player games specifically (local/peer-to-peer) and monetization perception.

## 7. What to avoid, with backlash examples

### Takeaway
The best-documented backlashes are about hidden or inflated prices, random paid items, forced/unclosable ads and time-pressure; laws in Brazil (March 2026) and policy in the EU/US now target the same practices.

### Cited Findings
- **Paid loot boxes:** Brazil's Law 15.211 (ECA Digital), signed 17 Sept 2025, in force March 2026, bans paid loot boxes in games accessible to minors; free random rewards are exempt — [PocketGamer.biz](https://www.pocketgamer.biz/brazil-bans-loot-boxes-for-under-18s-in-online-child-safety-measure); [IAPP analysis](https://iapp.org/news/a/brazil-s-digital-eca-rethinking-monetization-and-design-in-games); [PC Gamer](https://www.pcgamer.com/gaming-industry/brazils-president-has-signed-a-ban-on-selling-loot-boxes-to-minors-as-part-of-a-larger-online-child-safety-law)
- Google Play (since 2019) requires disclosure of odds before purchase for randomized paid items — [Game Developer](https://gamedeveloper.com/business/games-on-the-google-play-store-now-required-to-disclose-loot-box-odds); [Google Play payments policy](https://play.google.com/about/monetization-ads/payments)
- Mario Kart Tour removed gacha in 2022 (welcomed); a 2023 lawsuit still targeted its earlier system as gambling-like — [GamesRadar](https://www.gamesradar.com/mario-kart-tour-ends-gacha-in-favor-of-a-fortnite-style-item-shop); [Nintendo Life](https://www.nintendolife.com/news/2023/05/mario-kart-tour-lawsuit-calls-out-immoral-lootbox-gacha-system)
- Rocket League (2019): shop prices far above previous trade values; refunds after backlash — [Kotaku](https://kotaku.com/rocket-league-replaces-loot-boxes-with-pricey-item-shop-1840244280)
- **Unclear prices / layered currency:** FTC v. HoYoverse $20M (2025); EU CPC 2025 principles; Fall Guys 800-skin vs 1,000-bundle mismatch (2022) — sources in sections 1 and 5
- **FOMO timers:** FTC named "limited time" promotions in HoYoverse complaint — [FTC](https://ftc.gov/business-guidance/blog/2025/01/level-tips-businesses-ftcs-settlement-genshin-impact-developer-hoyoverse)
- **Forced interstitials / fake X:** Google Play bans false dismiss buttons and unclosable interstitials; players report uninstalling over ads after every round — [Google Play policy](https://support.google.com/googleplay/android-developer/answer/9857753); [Android Central forum](https://forums.androidcentral.com/threads/what-makes-you-uninstall-a-mobile-game-immediately.1088060/)
- **Breaking a known product:** Fall Guys' 2022 switch to free drew "massive backlash" largely over delisting from Steam; owners were compensated with a Legacy Pack — [DualShockers](https://www.dualshockers.com/fall-guys-steam-removal-community-backlash/)
- **Offline:** Candy Crush's daily rewards reportedly do not work offline (forum observation, anecdotal) — [Unity Discussions](https://discussions.unity.com/t/how-can-i-detect-the-passage-of-time-even-when-the-game-is-closed/1692831)

### Inferences
- Energy systems: none of the sources found documents a specific casual-game energy backlash, but the player complaints about being blocked from play (ads after every life lost) point the same way; a throw-and-retry game whose core loop is "one more throw" would be directly harmed by an energy cap.
- The current cosmetic economy has no random paid items; keep any "mystery" draw (Crossy Road prize machine style) credits-only and never sold for money, to stay clear of Brazil's law and Google's odds rule.

### Gaps
- No sourced 2024-2026 backlash case specifically about energy systems in a casual game was found.
- No sourced Reddit thread data (Reddit not returned by search).

## 8. Ongoing work for a solo developer: static shop vs weekly rotation vs seasons

### Takeaway
Live content is what large casual games use to sustain revenue (Subway Surfers monthly world tour since 2013, HCR2 live events for its whole life), but it is a continuing team-scale commitment; for a solo developer a static shop plus a one-off supporter pack is the only option with near-zero upkeep, and a "season" is only sustainable if it ships as a content update with no expiry.

### Cited Findings
- Subway Surfers changes city monthly and adds characters; some boards rotate out the following month (2013 analysis) — [Deconstructor of Fun](https://www.deconstructoroffun.com/blog//2013/02/monetizing-infinite-runner.html)
- Fingersoft: live content has run for almost the whole life of HCR2 (team-scale effort) — [Global Games Forum](https://www.globalgamesforum.com/news/from-organic-growth-to-live-services-how-fingersoft-masters-long-term-player-engagement)
- Brawl Stars passes carry hundreds of rewards per year (348 Starr Drops across a year of passes), showing the content volume big studios put into a pass — [Supercell blog](https://supercell.com/en/games/brawlstars/blog/news/new-power-brawl-pass-changes-and-a-new-starr-drop-2)
- Solo-dev advice: solo developers underestimate workload; live balancing and online systems are scope that should be matched to resources; "no marketing department asking you to add a battle pass" — [DEV Community, 7 lessons for solo devs](https://dev.to/dominiquer/7-practical-lessons-for-solo-game-developers-3o52); [Microsoft Developer, 2026](https://developer.microsoft.com/en-us/games/articles/2026/06/from-solo-dev-to-systems-thinker-lessons-from-idle-not-idle-games/)

### Inferences
- Static shop (existing 100-150 items + a few paid packs): one-time build; upkeep only for store price changes.
- Weekly rotating "featured" items: can be fully offline and zero-upkeep if the rotation is a seeded function of the week number over the existing catalogue (the game already has a seeded daily challenge); no new art needed.
- Seasons: each needs new cosmetic sets (about 10-30 items per track based on Season Hunt tier counts) plus testing and an app update; realistic for a solo dev only every few months, and only if the track never expires.
- Ads: one-time SDK integration but continuing consent/privacy/SDK-update upkeep and Google Play policy compliance.

### Gaps
- No published solo-developer case study of running a mobile battle pass was found.
