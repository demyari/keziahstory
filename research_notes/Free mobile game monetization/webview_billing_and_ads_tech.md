# In-app purchases and ads for an Android WebView-wrapped HTML/JS game (technical fact base, as of December 2026)

Scope: a Kotlin MainActivity hosting a WebView that loads local HTML/JS from APK assets. It already has an `addJavascriptInterface` bridge, has no backend server and must work offline. The developer is a solo developer in New Zealand.

Research conditions: developer.android.com could be fetched in full and is quoted directly below. The following hosts were blocked by this session's network policy and could not be fetched: developers.google.com, developers.google.cn, support.google.com, android-developers.googleblog.com, techcrunch.com and 9to5google.com. Findings that depend on those pages come from search-result snippets of the pages, which are labelled "(search snippet)". They should be re-checked against the live page before anything is built on them.

## 1. Play Billing Library: current version, deadlines, purchase flow, acknowledgement, restore, pending purchases

### Takeaway
The current version is Play Billing Library (PBL) 9.1.0, released 2026-06-18. The deadline that matters now: from August 31, 2026, new apps and updates had to use PBL 8 or later (the PBL 7 deadline), and an extension runs to November 1, 2026. The flow is: connect, query product details, call `launchBillingFlow` on the main thread with an Activity, receive `onPurchasesUpdated`, grant only in the PURCHASED state, then consume (consumables) or acknowledge (non-consumables and subscriptions) within 3 days. On launch and on resume, call `queryPurchasesAsync` to restore purchases and pick up purchases that were pending.

### Cited Findings
**Versions and dates**
- PBL 9.1.0 was released 2026-06-18. It added Billing Choice APIs (`getBillingChoiceInfoAsync`, `showBillingProgramInformationDialog`). — [PBL release notes](https://developer.android.com/google/play/billing/release-notes)
- PBL 9.0.0 was released 2026-05-19:
  - Blocked-Play-Store cases now return `BILLING_UNAVAILABLE` instead of `ERROR` (this needs AndroidX core 1.9 or later).
  - `DeveloperProvidedBillingDetails.getLinkUri()` is now nullable.
  - `targetSdkVersion` is 35.
  - In-app messaging for opt-in price increases. — [PBL release notes](https://developer.android.com/google/play/billing/release-notes)
- The 8.x line:
  - 8.3.0 (2025-12-23) added external payments APIs.
  - 8.2.0 (2025-12-09) added the external content links and external offers APIs and deprecated `enableExternalOffer`.
  - 8.1.0 (2025-11-06) added suspended subscriptions to `queryPurchasesAsync`, raised `minSdkVersion` to 23 and enabled pre-orders for one-time products.
  — [PBL release notes](https://developer.android.com/google/play/billing/release-notes)
- PBL 8.0.0 (2025-06-30):
  - "In-app items" are renamed "one-time products", which can now have multiple purchase options and offers.
  - `queryProductDetailsAsync` now returns unfetched products with a status code, which changes the listener signature.
  - Opt-in `enableAutoServiceReconnection()`.
  - Sub-response codes for `launchBillingFlow`, such as `PAYMENT_DECLINED_DUE_TO_INSUFFICIENT_FUNDS`.
  - Removed: `queryPurchaseHistory()`, `querySkuDetailsAsync()`, the no-argument `enablePendingPurchases()` and the `queryPurchasesAsync(String skuType, ...)` overload. — [PBL release notes](https://developer.android.com/google/play/billing/release-notes)
- The current integration guide uses `billing_version = "9.1.0"` in its Gradle snippets. — [Integrate PBL](https://developer.android.com/google/play/billing/integrate)

**Deprecation timeline.** Google states that "All versions of the Google Play Billing Library have a two-year deprecation cycle." — [Deprecation FAQ](https://developer.android.com/google/play/billing/deprecation-faq)

| Version | New apps and updates must have moved off it by | Extension deadline |
|---|---|---|
| PBL 6 | Aug 31, 2025 | Nov 1, 2025 |
| PBL 7 | Aug 31, 2026 | Nov 1, 2026 |
| PBL 8 | Aug 31, 2027 | Nov 1, 2027 |
| PBL 9 | Aug 31, 2028 | Nov 1, 2028 |

— [Deprecation FAQ](https://developer.android.com/google/play/billing/deprecation-faq)

- The PBL dependency only appears in APKs that require the `com.android.vending.BILLING` permission. A warning can appear if manifest merging strips the `com.android.play.billingclient.version` meta-data. — [Deprecation FAQ](https://developer.android.com/google/play/billing/deprecation-faq)

**Purchase flow**
- Google's "life of a purchase":
  1. Show products.
  2. Launch the purchase flow.
  3. "Verify the purchase on your server."
  4. Give the content.
  5. Acknowledge delivery, and for consumables, consume so the item can be bought again. — [Integrate PBL](https://developer.android.com/google/play/billing/integrate)
- Pending purchases must be enabled with `enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())`. "Your app must enable and support pending transactions for one-time products." With PBL 7 and later you can also enable pending purchases for subscription prepaid plans. — [Integrate PBL](https://developer.android.com/google/play/billing/integrate)
- "call the `launchBillingFlow()` method from your app's main thread". It takes `BillingFlowParams` built from a `ProductDetails` returned by `queryProductDetailsAsync`. — [Integrate PBL](https://developer.android.com/google/play/billing/integrate)
- The signature is `launchBillingFlow(android.app.Activity, BillingFlowParams)`, so it needs an Activity reference. — [PBL release notes (API link)](https://developer.android.com/google/play/billing/release-notes)
- New purchases arrive in two ways:
  - Through `onPurchasesUpdated` while the app runs with an active connection. This includes purchases made outside the app and pending purchases that complete.
  - Through `queryPurchasesAsync`, which Google recommends calling after every successful connection (at launch and on return to the foreground).
  
  This covers network loss mid-purchase, multiple devices, promo-code purchases made outside the app, and pending purchases that complete while the app is closed. — [Integrate PBL](https://developer.android.com/google/play/billing/integrate)
- "Your app should also call `queryPurchasesAsync()` in your app's `onResume()` method to handle purchases that have transitioned to the `PURCHASED` state while your app was not running." — [Integrate PBL](https://developer.android.com/google/play/billing/integrate)
- Acknowledgement "must be done **within three days so that the purchase isn't automatically refunded and entitlement revoked**". — [Integrate PBL](https://developer.android.com/google/play/billing/integrate)
- Use consume for consumables (`consumeAsync` on the client, or Purchases.products:consume on a server). Use acknowledge for non-consumables and subscriptions, after checking `isAcknowledged()`. — [Integrate PBL](https://developer.android.com/google/play/billing/integrate)
- Consumption can occasionally fail. Without a server, Google suggests the app "can wait until you receive a successful consumption response from Google Play before granting entitlement", while being careful "not to lose track of the purchases for which you have sent a consumption request". — [Integrate PBL](https://developer.android.com/google/play/billing/integrate)
- Pending purchases:
  - Grant "**only** when the state is `PURCHASED`".
  - "don't acknowledge it while a purchase is in `PENDING` state."
  - "The three-day acknowledgement window begins only when the purchase state transitions from 'PENDING' to 'PURCHASED'."
  - Pre-orders are in the PENDING state until release.
  
  — [Integrate PBL](https://developer.android.com/google/play/billing/integrate)
- Purchases made before install, for example promotions, should be delivered during the first-run flow, "since purchases are refunded after 3 days if your app has not processed the purchase." — [Integrate PBL](https://developer.android.com/google/play/billing/integrate)
- Subscriptions can be Active, Cancelled (access continues until expiry), In grace period, On hold, Paused or Expired. Since 8.1, suspended subscriptions are returned only when `includeSuspendedSubscriptions` is set, and they should not be granted. — [Integrate PBL](https://developer.android.com/google/play/billing/integrate); [PBL release notes](https://developer.android.com/google/play/billing/release-notes)
- Real-time Developer Notifications (RTDN) exist for server backends. They are not usable without a server. — [Integrate PBL](https://developer.android.com/google/play/billing/integrate)

### Inferences
- A new integration should target PBL 8.x at minimum, and preferably 9.x. PBL 7 is past its new-app deadline (Aug 31, 2026) and its extension ends Nov 1, 2026, which has already passed as of December 2026.
- PBL 8 removed `queryPurchaseHistory`, so "restore purchases" on a fresh install or a new device is `queryPurchasesAsync` alone. It returns only active subscriptions and non-consumed one-time purchases. Consumables that were already consumed cannot be restored this way. Any consumable currency balance is local save data that the developer must back up some other way.
- For a game with no server, non-consumable unlocks (cosmetics, "remove ads", a supporter pack) are the best fit. They are restorable through `queryPurchasesAsync` on any device signed into the same Google account. Consumables need a local ledger and are lost on uninstall unless saved elsewhere.

### Gaps
- Whether `queryPurchasesAsync` returns results with no network (from the Play Store's local cache) is not stated on the pages read. It should be tested on a device in airplane mode.
- Whether `queryProductDetailsAsync` (prices) works offline is not stated. It almost certainly needs network, so the store UI must handle "prices unavailable".

## 2. Driving the purchase flow from a WebView through a JavaScript bridge: security and threading

### Takeaway
`@JavascriptInterface` methods run on a background thread. Google calls `addJavascriptInterface` "legacy" and "Low" security: it has no origin checks and is exposed to every frame. The safe pattern is:
- The bridge only posts a request (a product ID string) to the UI thread.
- Kotlin calls `launchBillingFlow` with the Activity on the main thread.
- Kotlin reports results back to JS with `evaluateJavascript` on the UI thread, or through a `JavaScriptReplyProxy`.
- Granting is decided in Kotlin, never by JS calling something like `grant(item)`.

Google's recommended replacement is `addWebMessageListener` with allowed origin rules. Its callback runs on the main thread.

### Cited Findings
- `addJavascriptInterface` (legacy):
  - It is synchronous.
  - "The system calls methods on a background thread, requiring careful synchronization".
  - "By default, `addJavascriptInterface` is available to every frame within the WebView, including iframes. It lacks origin-based access control."
  - You "must not rely on methods like `WebView.getUrl()` for security verification".
  - Google: "We don't recommend using this method for modern applications unless you are targeting very old Android versions."
  
  — [Access native APIs with JSBridge](https://developer.android.com/develop/ui/views/layout/webapps/native-api-access-jsbridge)
- `addWebMessageListener` (recommended):
  - It requires a `Set<String>` of `allowedOriginRules`, and the WebView "only exposes the injected JavaScript objects to web pages loaded from that exact origin".
  - Each message carries a `sourceOrigin`.
  - "The listener callback runs on the application's main (UI) thread."
  - It replies through `JavaScriptReplyProxy`.
  - It needs WebView 82 or later and Jetpack Webkit 1.3.0 or later; check `WebViewFeature.isFeatureSupported(WEB_MESSAGE_LISTENER)`.
  - It must be registered before navigation.
  
  — [Access native APIs with JSBridge](https://developer.android.com/develop/ui/views/layout/webapps/native-api-access-jsbridge)
- `postWebMessage` cannot be used with `file:` or `data:` URIs unless the target origin is `"*"`, which "lets any page receive the message". — [Access native APIs with JSBridge](https://developer.android.com/develop/ui/views/layout/webapps/native-api-access-jsbridge)
- Origin rules cannot protect against XSS inside a trusted origin: "Consider applying validation to the message payloads before executing sensitive native platform operations." Other guidance: minimise surface area and enforce HTTPS origins. — [Access native APIs with JSBridge](https://developer.android.com/develop/ui/views/layout/webapps/native-api-access-jsbridge)
- Bridge type coercion pitfalls:
  - JS `undefined` passed to a `String` parameter becomes the literal string `"undefined"`.
  - JS objects become `null`.
  - Boxed types are not supported.
  - Array return values return `undefined` without running the method.
  
  Pass JSON strings and parse them in Kotlin. — [Access native APIs with JSBridge](https://developer.android.com/develop/ui/views/layout/webapps/native-api-access-jsbridge)
- Most WebView methods, including `evaluateJavascript` and `loadUrl`, must be called on the UI thread. From Android 17 QPR1 (API 37.1) they carry `@UiThread`, and Lint reports `WrongThread`. From a `@JavascriptInterface` callback, dispatch with `View.post()`, `runOnUiThread()` or `Dispatchers.Main`. — [Build web apps in WebView](https://developer.android.com/develop/ui/views/layout/webapps/webview)
- "don't use `addJavascriptInterface()` unless you wrote all of the HTML and JavaScript that appears in your `WebView`. Don't let the user navigate within your `WebView` to web pages that aren't your own." — [Build web apps in WebView](https://developer.android.com/develop/ui/views/layout/webapps/webview)
- `launchBillingFlow` must be called from the main thread. — [Integrate PBL](https://developer.android.com/google/play/billing/integrate)

### Inferences
- Ad SDKs that inject iframes or ad web content into the same WebView (the WebView API for Ads and H5 Games Ads, section 5) would put third-party frames next to an `addJavascriptInterface` object, which every frame can reach. If the game ever registers its WebView for ads, the bridge should move to `addWebMessageListener` with an origin rule, or carry only harmless requests.
- `addWebMessageListener` origin rules match http/https scheme, host and port, so they do not fit content loaded from `file:///android_asset/`. The usual answer is to serve the assets from a virtual HTTPS origin with Jetpack's `WebViewAssetLoader` (`https://appassets.androidplatform.net/...`) and use that as the allowed origin. This is from background knowledge; the pages fetched here do not cover `WebViewAssetLoader`. It still works offline, because assets come from the APK.
- A bridge design that suits the project rules (UI never owns state; range-check inputs):
  - JS calls `bridge.buy("cosmetic_id")`.
  - Kotlin validates the ID against a fixed allowlist, posts to the main thread and launches the flow.
  - On PURCHASED, Kotlin records the entitlement, acknowledges or consumes it, and then pushes `{productId, state}` to JS.
  - JS treats Kotlin's entitlement list as the source of truth and re-queries it on resume.
- A JS-side "purchase succeeded" signal must never be trusted alone. Anyone can call the bridge from the WebView devtools on a debuggable build, or from injected content.

### Gaps
- No official Google page specifically on "Play Billing from a WebView bridge" was found. The pattern above is put together from the general bridge and billing docs.

## 3. Verifying purchases with no server: Google's recommendation, local signature checks, risks, offline caching, refunds

### Takeaway
Google's documented recommendation is verification on a server:
- Send the `purchaseToken` to a backend.
- Check it for uniqueness.
- Call `Purchases.products:get` or `subscriptionsv2:get`.
- Then grant, and acknowledge from the server.

Client-side acknowledgement is allowed. Local RSA signature checking with the app's Play Console public key is technically possible but is not what current docs recommend. It is easy to bypass on rooted or patched devices (tools such as Lucky Patcher target exactly this). For a cosmetics-only, offline, solo-developer game this is a business risk to accept rather than a policy violation, as far as the sources show.

Without a server there is no access to the Voided Purchases API. In practice, refund handling means re-checking `queryPurchasesAsync` when online and removing entitlements that are no longer returned.

### Cited Findings
**What Google recommends**
- "Move sensitive logic to your backend … The more data and logic you have in a frontend device, the more vulnerable it is to being modified or tampered with." — [Fight fraud and abuse (security)](https://developer.android.com/google/play/billing/security)
- Verification steps:
  1. Send the purchaseToken to your backend.
  2. Check it does not match previous tokens.
  3. Call `Purchases.products:get` or `Purchases.subscriptionsv2:get`.
  4. Grant if legitimate.
  
  — [Fight fraud and abuse (security)](https://developer.android.com/google/play/billing/security)
- "while you can acknowledge or consume the purchase on the client side through your app, server side APIs provide additional protection against issues like poor network connectivity and malicious activity". Google's example: a user who loses connectivity during validation and does not return within three days is auto-refunded. — [Fight fraud and abuse (security)](https://developer.android.com/google/play/billing/security)
- "Don't use orderId to check for duplicate purchases … purchases made with promo codes don't generate an orderId." The purchaseToken is globally unique. — [Fight fraud and abuse (security)](https://developer.android.com/google/play/billing/security)
- "To prevent malicious users from redistributing your unlocked content, don't bundle it in your APK file. Instead … use a remote server to deliver your content." — [Fight fraud and abuse (security)](https://developer.android.com/google/play/billing/security)
- `setObfuscatedAccountId` and `setObfuscatedProfileId` help Google detect fraud before purchase. — [Fight fraud and abuse (security)](https://developer.android.com/google/play/billing/security)

**Refunds and voided purchases**
- Voided purchases are canceled (by the user, the developer or Google, including unacknowledged auto-cancels), charged back, or refunded with "revoke" checked in the Console.
- The Voided Purchases API reports them.
- Google suggests clawbacks, including a negative currency balance, strike systems, temporarily disabling purchases, and frequent polling of the API.

— [Fight fraud and abuse (security)](https://developer.android.com/google/play/billing/security)

**Local signature verification and its risks**
- The Play purchase signature is an RSA signature over the raw purchase JSON and can be checked with the public key from the Play Console. One developer reports that on a rooted device a forged purchase injected into the Play Store's local store, with a dummy signature, still unlocked their app. This is a single developer's account, not an independent test. — [GitHub issue (Felicity app)](https://github.com/Hamza417/Felicity/issues/190)
- Google's older (archived) in-app billing best practices:
  - Recommended "performing signature verification tasks on a server".
  - Warned against embedding the public key as a literal string, "because a hacker could swap in a different key".
  - Advised checking purchase state on each content access.
  
  — [Archived Google "Security and Design" page (MIT mirror)](https://stuff.mit.edu/afs/sipb.mit.edu/project/android/docs/google/play/billing/billing_best_practices.html) (older guidance, pre-PBL; mark as historical)
- A 2018 security write-up found Lucky Patcher modifies target apps to bind their billing service to Lucky Patcher, emulating Play billing. — [Security Boulevard (2018)](https://securityboulevard.com/2018/12/get-freebies-by-abusing-the-android-inapp-billing-api/) (older but still describes the attack class)

### Inferences
- Without a server, the realistic options in order of strength are:
  - (a) Trust `Purchase` objects returned by the Play Billing Library connection, checking `purchaseState == PURCHASED`, and optionally verify `getSignature()` over `getOriginalJson()` with the Play Console licence key, stored obfuscated rather than as a literal.
  - (b) Add Play Integrity API checks. These still need a server to decrypt and verify verdicts securely, so they are only a partial step without one. Not researched in depth here.
  - (c) Accept that a small share of players on rooted or patched devices will unlock cosmetics for free.
  
  For a free game selling cosmetics with no competitive or economic effect on other players, option (a) plus acceptance (c) is the usual solo-developer trade-off. All cosmetic content ships in the APK, so it is extractable whatever is done.
- Offline entitlement caching:
  - When a purchase is processed, store the product ID and purchaseToken in local storage (SharedPreferences on the Kotlin side, mirrored to the JS save).
  - Grant from the cache when offline.
  - When the Billing connection succeeds (online), reconcile: add anything returned by `queryPurchasesAsync` that is not cached, and treat cached non-consumables that are no longer returned as possibly refunded or revoked.
  - Be lenient, for example only remove after several consecutive successful queries that omit the item. This avoids taking away items because of a transient empty result.
  
  This is a design inference. Whether refunded one-time purchases disappear from `queryPurchasesAsync` should be tested with a license tester and a Console refund with "revoke".
- The Voided Purchases API and `Orders:refund` are Google Play Developer API endpoints that need service-account credentials. Putting those credentials in an APK would expose them, so they need a server.
- The three-day rule matters most offline. Acknowledge as soon as the purchase is seen in the PURCHASED state, which by definition happens while Play is reachable. Then re-attempt acknowledgement of any `!isAcknowledged()` purchase on every connection.

### Gaps
- No current (2025–2026) official Google statement was found that explicitly endorses or forbids client-only verification. The current security page simply describes server verification as what "you should do".
- Play Integrity API requirements for no-server apps were not researched (time budget).

## 4. Taking payment on the web (Stripe, PayPal) instead of Play Billing; 2025–2026 policy changes; does any of it apply in New Zealand?

### Takeaway
For digital goods in a Google Play app, such as cosmetics, in-game currency or remove-ads, Play Billing remains required unless the developer enrols in an official program available in the user's country:
- US: court-ordered changes, alternative billing and external links.
- UK and EEA: the billing choice program from June 30, 2026.
- Japan and Australia: scheduled for September 30, 2026.
- South Korea, India and others: older programs.

No source names New Zealand. Search snippets of Google's rollout table put "Rest of World" at September 30, 2027, so as of December 2026 a New Zealand developer selling to New Zealand users should assume Play Billing only. A WebView quietly opening a Stripe or PayPal checkout for in-game items would violate Play's payments policy outside an enrolled program. Even inside a program, the external transactions must be reported to Google and carry a service fee.

### Cited Findings
**Programs and the Billing Library versions they need**
- Billing choice program:
  - Lets you "integrate your own billing system or guide users to your website for purchases using external web links".
  - Users must be given a choice between Google Play Billing and the alternative.
  - Needs enrolment, Play Console settings and PBL 9.1 or later.
  - "All alternative billing transactions (including transactions from external links) must be securely reported to Google Play" with an external transaction token.
  
  — [Billing choice program](https://developer.android.com/google/play/billing/billingchoice)
- The external payments program (PBL 8.3 or later) is currently described for users in Japan. It requires a "side by side choice of making the purchase with Google Play Billing or completing the purchase on the developer's website". — [External payments](https://developer.android.com/google/play/billing/externalpaymentlinks)
- Alternative billing with user choice (PBL 5.2 or later) and alternative billing only (PBL 6.2.1 or later) are available "in eligible regions" after enrolment. Manual reporting is "being sunset". — [Alternative billing](https://developer.android.com/google/play/billing/alternative)

**Fees and rollout from June 30, 2026 (search snippets)**
- Google separates a service fee from a billing fee from June 30, 2026, beginning with the US, EEA and UK.
- The billing fee there is 5%, and "We'll announce billing fee details for other markets soon."
- "Regardless of billing method, the service fee starts at 10% on your first $1M (USD) in annual earnings."

— [Android Developers Blog, "play-expanded-billing" (June 2026)](https://android-developers.googleblog.com/2026/06/play-expanded-billing.html) (search snippet; page blocked)

- Rollout table (search snippets):
  - A Play Console help page's rollout table lists "Rest of World" at September 30, 2027. The snippet was garbled. — [Play Console Help 16954621](https://support.google.com/googleplay/android-developer/answer/16954621?hl=en-en) (search snippet)
  - Australia and Japan: September 30, 2026. UK and EEA: June 30, 2026. — [Play Console Help: enrolling in the billing choice program](https://support.google.com/googleplay/android-developer/answer/17161464?hl=en) (search snippet)
  - Corroborated by [gHacks (June 25, 2026)](https://www.ghacks.net/2026/06/25/google-play-billing-choice-program-goes-live-june-30-with-lower-developer-fees-and-third-party-billing/) (search snippet).
- Press coverage of the Epic–Google settlement in March 2026 reports a 20% service fee on in-app purchases (10% on subscriptions), plus 5% if Google's billing is used. Outlets disagree on the headline structure, with some leading with the 10%-on-first-$1M tier. — [TechCrunch (Mar 4, 2026)](https://techcrunch.com/2026/03/04/google-settles-with-epic-games-drops-its-play-store-commissions-to-20) (search snippet); [AlternativeTo (Mar 2026)](https://alternativeto.net/news/2026/3/google-and-epic-settlement-ends-30-play-store-fees-and-eases-third-party-app-store-rules) (search snippet)
- One secondary source says US alternative billing and external-link fees began on October 1, 2026, and that external content link download reporting moved to February 1, 2027. Another source gives a conflicting date. — [RefundHalt blog](https://refundhalt.com/blog/google-play-us-alternative-billing-refunds); [Kanopy Labs blog](https://kanopylabs.com/blog/google-play-us-external-links-alternative-billing-fee-reporting) (search snippets; secondary)

**US court-ordered changes (Epic v. Google)**
- The injunction took effect in late October 2025, after the Supreme Court denied Google's stay.
- It requires Google to allow apps from Play to offer alternative payment options and external links in the US, and core restrictions run to November 1, 2027.
- One November 2025 filing mentions a modified injunction to June 30, 2032. This conflict is unresolved.
- A July 2026 report says the injunction remains in place alongside the separately agreed fee changes.

— [Engadget](https://engadget.com/big-tech/supreme-court-denies-googles-request-to-pause-play-store-changes-while-it-appeals-epic-case-121502132.html); [Android Authority](https://www.androidauthority.com/epic-vs-google-supreme-court-denies-stay-3604766); [MacRumors (Jul 15, 2026)](https://www.macrumors.com/2026/07/15/google-third-party-app-stores/); [PocketGamer.biz](https://www.pocketgamer.biz/epic-wins-again-us-court-forces-google-play-to-open-to-alternative-payments-and-what-it-means-for-developers-worldwide) (all search snippets)

### Inferences
- New Zealand: no source places New Zealand in an earlier wave, so it most likely falls under "Rest of World" (September 30, 2027). Until then, New Zealand-distributed apps follow the standard payments policy: Play Billing for in-app digital goods. This is an inference from the absence of New Zealand in the snippets, not a stated fact.
- Even where programs apply, the developer must:
  - enrol;
  - integrate PBL APIs that show Google's choice screen;
  - report every external transaction with a token, which effectively needs a backend;
  - pay a service fee.
  
  For a solo developer with no server, the program overhead likely outweighs the fee saving at small volumes. The new 10%-on-first-$1M service fee, as it rolls out, already reduces the Play Billing cost.
- A "support the developer" link in the app that opens Ko-fi or a website in the browser for donations would need checking against the payments policy's rules on donations and tips. This was not verified, because support.google.com was blocked.

### Gaps
- The text of the Play payments policy (support.google.com/googleplay/android-developer/answer/9858738), including its exceptions for donations and tips, could not be fetched. The network blocked it.
- The full official rollout table and New Zealand's exact position could not be read, because both the blog and the help page were blocked. Re-check before acting.
- Whether the service-fee rate change (10% on the first $1M) already applies in New Zealand before the "Rest of World" date is unclear. Before the change, the long-standing tier was 15% on the first $1M (background knowledge, not re-verified here).

## 5. Ads inside the WebView: the WebView API for Ads (`registerWebView`) and H5 Games Ads (Ad Placement API: `adBreak` / `adConfig`)

### Takeaway
There are two Google routes for ads in web content, and both need the Google Mobile Ads (GMA) SDK in the app plus network at ad time:
- The **WebView API for Ads**: call `MobileAds.registerWebView(webView)` on the main thread, with JavaScript, DOM storage and third-party cookies enabled and a manifest meta-data entry. It lets AdSense, Ad Manager and H5 Games Ads tags inside the WebView be served as app inventory.
- **H5 Games Ads** (Ad Placement API): the game page loads the AdSense tag and calls `adBreak({type:'next'|'reward', ...})`. In an Android app it also passes AdMob ad unit IDs (`data-admob-interstitial-slot`, `data-admob-rewarded-slot`), so ads are served through AdMob. It supports interstitials and rewarded ads, and it requires an approved AdSense account in a by-application beta.

The catch for this project is that the AdSense tag script must be loaded from Google's servers into the game page. That conflicts with the project rule that nothing loads from a CDN at run time, and adds third-party frames next to the JS bridge.

### Cited Findings
**H5 Games Ads in an app**
- You can monetize H5 games with app ads when the game is hosted in a mobile app's WebView. This is "Android support only", for apps linked with the Google Mobile Ads SDK. — [AdSense Help: add the AdSense code to your game page](https://support.google.com/adsense/answer/9955214) (search snippet)
- "To support mobile apps, you must register the WebView displaying your game with the Google Mobile Ads SDK and pass AdMob ad units via tag parameters." — [Ad Placement API docs](https://developers.google.com/ad-placement/docs/example) (search snippet)
- "Your AdSense property code should always be passed with the data-ad-client parameter and at least one of data-admob-interstitial-slot or data-admob-rewarded-slot must be specified." — [Ad Placement API / AdSense Help](https://support.google.com/adsense/answer/9955214) (search snippet)
- The registration example enables JavaScript and DOM storage, turns off the media-playback user-gesture requirement, and calls `MobileAds.registerWebView(webView)`. — [AdSense Help 9955214](https://support.google.com/adsense/answer/9955214) (search snippet)
- Formats are interstitial (a full-screen ad at a publisher-defined break) and rewarded. A rewarded ad's readiness can be checked before prompting the player. — [Ad Manager Help: Manage H5 Games Ads](https://support.google.com/admanager/answer/14637831?hl=en); [AdSense H5 Games Ads](https://adsense.google.com/start/h5-games-ads/) (search snippets)
- `adBreak()` uses `type: 'next'` for interstitials and `type: 'reward'` for rewarded ads, with `beforeAd` and `afterAd` callbacks to pause and resume the game. Testing uses `data-adbreak-test="on"`. — [h5ads-docs (GitHub, third party)](https://github.com/jeffryafandi/h5ads-docs); [AdSense Help 9955214](https://support.google.com/adsense/answer/9955214) (search snippets)
- Eligibility: H5 Games Ads is by application (beta), needs an approved AdSense account, and "approval is not guaranteed". — [Ad Placement API: sign up for beta](https://developers.google.com/ad-placement/docs/beta?hl=hi); [AdSense Help 9959170](https://support.google.com/adsense/answer/9959170?hl=en) (search snippets)

**WebView API for Ads**
- It needs GMA SDK 20.6.0 or later, API 21 or later and a `<meta-data>` tag in the manifest. "You must call `MobileAds.registerWebView()` on the main thread", and each WebView that could show ads is registered. — [Integrate the WebView API for Ads](https://developers.google.com/admob/android/browser/webview/api-for-ads) (search snippet; page blocked)
- The next-gen SDK sample calls `CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true)` before registering. If there is no AdMob app ID, initialise with `InitializationConfig.WEBVIEW_APIS_FOR_ADS_APPLICATION_ID`. — [Next-gen: WebView API for Ads](https://developers.google.com/admob/android/next-gen/browser/webview/api-for-ads) (search snippet)
- A Cordova plugin implementing WebView API for Ads exists. One vendor warns an account "may be banned from mis-configuration". — [admob-plus PR #539](https://github.com/admob-plus/admob-plus/pull/539); [admob-plus WebView Ad docs](https://admob-plus.github.io/docs/cordova/ads/webview) (search snippets)
- A third-party blog says the H5 game ad formats are application-gated. Treat this as commentary. — [Forestry Games blog](https://shop.forestrygames.com/blog/google-h5-games-ads-is-application-only-model-for-a-no) (search snippet)

### Inferences
- The H5 route has the attraction of one integration (`adBreak`) shared between the Android app and the web build. It needs:
  - (1) AdSense approval for H5 Games Ads, probably for a site domain you control (see section 10);
  - (2) the AdSense script loaded from the network into the game page;
  - (3) the GMA SDK in the APK in any case.
- It is unclear whether H5 Games Ads accepts a page loaded from `file:///android_asset/` or from a `WebViewAssetLoader` origin. AdSense usually ties ad serving to a verified site domain. This is a significant risk for an app whose content is local.
- With no network, `adBreak` simply does not show an ad. The Ad Placement API's `adBreakDone` callback reports a status such as not-ready. This is from background knowledge of the API, not re-verified here.

### Gaps
- No source confirmed whether H5 Games Ads or the WebView API for Ads work with content loaded from local assets (file:// or `loadDataWithBaseURL` or `WebViewAssetLoader`). The official docs on developers.google.com were blocked.
- The exact manifest meta-data key for the WebView API for Ads was not captured, because the docs page was blocked.

## 6. The alternative: native AdMob rewarded and interstitial ads triggered from JS through the bridge, plus mediation (AppLovin MAX, Unity LevelPlay)

### Takeaway
The most common and best-documented pattern for hybrid apps:
- Kotlin loads `RewardedAd` and `InterstitialAd` with the GMA SDK.
- JS asks through the bridge whether an ad is ready and to show it.
- Kotlin shows it full-screen over the WebView on the main thread.
- Kotlin calls back into JS with the outcome: earned reward, dismissed, or failed.

No ad code runs inside the game page, so the game's "no CDN" rule stays intact for game code. The SDK still needs network for ads. Mediation (AppLovin MAX or Unity LevelPlay) works the same way, natively in Kotlin, but adds SDK weight and setup that a small solo game probably does not need at first.

### Cited Findings
- Bridge methods run on a background thread, so showing a full-screen ad (which needs the Activity and the UI thread) must be dispatched to the main thread. `evaluateJavascript` callbacks to JS must also be on the UI thread. — [Build web apps in WebView](https://developer.android.com/develop/ui/views/layout/webapps/webview); [JSBridge](https://developer.android.com/develop/ui/views/layout/webapps/native-api-access-jsbridge)
- GMA SDK (classic) versions:
  - The newest listed is 25.5.0 (2026-09-17), which raised the minimum Android API level to 24.
  - 25.0.0 (February 2026) was a major release with breaking changes.
  
  — [GMA Android release notes](https://developers.google.com/admob/android/rel-notes) (search snippet)
- The GMA Next-Gen SDK is at 1.7.0 (2026-11-18). By default it collects coarse location for ad requests when the user has granted `ACCESS_COARSE_LOCATION`. — [Next-gen release notes](https://developers.google.com/admob/android/next-gen/rel-notes) (search snippet)
- AppLovin MAX is reported at more than 50% mediation market share in a 2025 dataset. AppLovin's own network is reportedly not available as a bidder on LevelPlay. AppLovin has been criticised for requiring MAX mediation to run ROAS campaigns. — [PocketGamer.biz: nine facts about mediation 2025](https://www.pocketgamer.biz/nine-facts-about-the-mediation-space-in-2025); [RevenueFlex comparison (vendor blog)](https://revenueflex.com/blog/unity-ads-vs-applovin-max-mediation-comparison/) (search snippets)
- Unity LevelPlay publishes an Android SDK with mediation adapters for networks including AppLovin. — [Unity LevelPlay Android mediation networks](https://docs.unity.com/en-us/grow/levelplay/sdk/android/mediation-networks) (search snippet)

### Inferences
- Bridge contract sketch:
  - JS calls `ads.isRewardedReady()` and `ads.showRewarded(placementId)`.
  - Kotlin answers with `window.__ads.onResult({placement, outcome: "earned"|"dismissed"|"failed"|"unavailable"})`.
  - The reward is granted on `OnUserEarnedRewardListener` in Kotlin, not on JS dismissal.
  - The game pauses audio and gameplay on show (this ties into the existing audio-focus bridge) and resumes on dismiss.
  - The AudioContext resume on the next gesture is needed (project rule 17).
- AdMob alone, with optional AdMob mediation later, is the simplest start for a solo developer. MAX and LevelPlay pay off at scale through bidding competition, but add SDK size, more consent and data-safety declarations, and more adapters to keep up to date.

### Gaps
- No primary AppLovin or Unity page was fetched for WebView or hybrid-app specifics or current SDK versions, because of time and blocked hosts.
- No data was found on fill rates or eCPM for New Zealand traffic.

## 7. SDK size, permissions (AD_ID) and the app-ads.txt requirement

### Takeaway
- The GMA SDK merges the `com.google.android.gms.permission.AD_ID` permission into the app manifest automatically (since 20.4.0). Apps that should not use the advertising ID must remove it explicitly.
- Ads mean declaring ads and advertising-ID use in Play's Data safety form and the Ads declaration. That is background knowledge, not re-verified here.
- AdMob limits ad serving until the app is verified with an `app-ads.txt` file on the developer website linked from the Play listing. Crawling can take 24 hours or longer.

### Cited Findings
- From classic SDK 20.4.0 the SDK's manifest declares `com.google.android.gms.permission.AD_ID`, which build tools merge. Apps that should not access the advertising ID must remove it explicitly. — [Google Play services release notes](https://developers.google.com/android/guides/releases); [GMA Android release notes](https://developers.google.com/admob/android/rel-notes) (search snippets)
- Apps "won't be able to fully serve ads until they're verified with an app-ads.txt file and approved after the app readiness review", and "eventually all AdMob publishers will be required to verify their apps with an app-ads.txt file". — [AdMob Help](https://support.google.com/admob/answer/9363762) (search snippet)
- The developer website "must be linked in your store listings in Google Play … in order for AdMob and other ad platforms to establish your app's ownership". Crawling and verification can take up to 24 hours, and one forum reply says up to a month for low-traffic sites. — [AdMob Help 9776740](https://support.google.com/admob/answer/9776740); [Google Groups thread](https://groups.google.com/g/google-admob-ads-sdk/c/cyJ3jnsWMKw) (search snippets)
- The file must follow the IAB Tech Lab format and include the AdMob publisher ID. Status is shown under Apps > View all apps > app-ads.txt in AdMob. — [AdMob Help 9788846](https://support.google.com/admob/answer/9788846) (search snippet)
- A Google Groups support reply said app-ads.txt is "not strictly required" for ads to show. This conflicts with the Help Center, which is more authoritative and more recent. — [Google Groups](https://groups.google.com/g/google-admob-ads-sdk/c/v9WGuqldJ3M) (search snippet)

### Inferences
- The project already has a GitHub Pages site for the web build. app-ads.txt must sit at the root of the developer website domain listed in Play. A `username.github.io` user site serves its root from the `username.github.io` repository, while a project site (`username.github.io/repo/`) does not serve the domain root. A custom domain avoids this. This is background knowledge, not verified in this session.
- Adding ads changes the app's privacy story:
  - The GMA SDK adds the `INTERNET`, `ACCESS_NETWORK_STATE` and `AD_ID` permissions.
  - Consent for EEA and UK users is needed (Google's UMP SDK and a certified CMP).
  - The Data safety form and the privacy policy must be updated.
  - The existing About and privacy screen text would need revising.
  
  The permission list and UMP requirement are from background knowledge and were not re-verified here.
- SDK size: the GMA SDK and its Play services dependencies typically add a few MB to an APK. No 2026 figure was found.

### Gaps
- No current measured APK size increase for GMA 25.x or the Next-Gen SDK was found.
- Whether the Next-Gen SDK declares AD_ID itself was not confirmed.
- The UMP and consent requirements were not fetched (blocked).

## 8. Offline behaviour: what happens when an ad cannot load, and the usual player-facing patterns

### Takeaway
With no network, ad loads fail (AdMob `onAdFailedToLoad` with a network error; `adBreak` reports not-ready), and nothing is shown. The established pattern:
- Preload ads.
- Show the rewarded button only when an ad is ready, or show it disabled with a clear "no video available right now" message.
- Retry loading with a back-off delay rather than in a loop.
- Never block offline play.

Whether to grant the reward anyway when offline is a design choice. No source found recommends it, but nothing found forbids giving players something for free. Interstitials should simply be skipped when not loaded.

### Cited Findings
- Meta's Instant Games rewarded-ads sample shows the button only when an ad is ready, and hides it otherwise. On a failed load it schedules a reload after a fixed wait, with a longer wait (30 or 60 seconds) when the platform reports too many requests. It tells the player "Ad not available right now. Please try again later." — [Meta Instant Games: rewarded ads](https://developers.facebook.com/documentation/games/monetize/in-app-ads/rewarded-ads) (search snippet)
- Ad-network guidance advises handling technical failures gracefully by telling users when ads aren't available. — [Applixir blog](https://www.applixir.com/?p=2993) (search snippet)
- Preload the next rewarded ad when the previous one is dismissed. — [Construct forum thread](https://www.construct.net/en/forum/construct-3/how-do-i-8/best-practice-show-rewarded-149674) (search snippet; forum)
- A 2026 hybrid-monetization whitepaper describes some games blocking offline play for players without a No Ads purchase. It notes the trade-off: this protects ad revenue but frustrates players on flights or in poor-signal areas. — [AdHybrid monetization whitepaper (Mar 2026)](https://investgame.net/wp-content/uploads/2026/03/2026-03-26-st-adhybrid-monetization_wp.pdf) (search snippet)
- Unity's rewarded-ad guidance covers placement and opt-in design. — [Unity blog: rewarded ad systems](https://unity.com/blog/rewarded-ad-systems) (search snippet)

### Inferences
- For this project (offline single-player must always work; every visible change gets an answer within 100 ms):
  - The rewarded offer (for example "double credits") should be visibly unavailable offline, with a reason, rather than silently missing.
  - Tapping it offline should give an immediate visual and audible "not available offline" response, not a spinner that never ends.
  - Interstitials, if used, must never delay the game's restart while waiting for a load. Show one only if already loaded.
- Granting the reward when no ad is available is generous and harmless for a cosmetics-only economy. It does weaken the reason to watch ads, which is a design decision for the user.

### Gaps
- No official AdMob statement on offline reward-granting practice was found.

## 9. Testing: test ad units, license testers, internal testing tracks

### Takeaway
- Billing:
  - Add Google accounts as license testers. They can sideload debug builds whose package name matches the Play app, and use test payment methods: always approves, always declines, slow cards that approve or decline after a few minutes (for pending purchases), and approves-then-charges-back.
  - Test-track builds need publishing to a track and tester opt-in.
  - Unacknowledged tester purchases auto-refund after 3 minutes (versus 3 days), which makes the acknowledgement path quick to test.
  - The Play Billing Lab app changes the Play country and speeds up subscription states.
- Ads: use Google's demo ad unit IDs, or register test device IDs. Never click live ads during development.

### Cited Findings
**Play Billing**
- License testers can bypass the check that Play Billing works only for apps "signed and uploaded to Google Play". This means "you can sideload apps for testing, even for apps using debug builds with debug signatures". The package name must match, and the account must be a license tester. — [Test PBL integration](https://developer.android.com/google/play/billing/test)
- Test purchases show a notice in the purchase dialog. Taxes are not computed. — [Test PBL integration](https://developer.android.com/google/play/billing/test)
- Test tracks:
  - Publish to a test track (availability "can take a few hours") and testers opt in.
  - "Users incur actual charges for their test track purchases unless the user is a license tester."
  - Draft and internal-track apps have daily spend limits.
  
  — [Test PBL integration](https://developer.android.com/google/play/billing/test)
- For license testers, an unacknowledged purchase "will be refunded after 3 minutes". The Orders tab shows refunded orders. — [Test PBL integration](https://developer.android.com/google/play/billing/test)
- To buy the same non-consumable again, refund and revoke it in the Play Console. — [Test PBL integration](https://developer.android.com/google/play/billing/test)
- Pending-purchase testing uses "Slow test card, approves after a few minutes" and "Slow test card, declines after a few minutes". Chargebacks use "Test card, approves then charges back". — [Test PBL integration](https://developer.android.com/google/play/billing/test)
- Play Billing Lab:
  - Changes the Play country.
  - Repeats trials.
  - Speeds up subscription states.
  - Tests out-of-app purchases: featured products on the Play listing, purchase recommendations, Play Games Rewards and Gemini "agentic commerce".
  
  Configurations expire after 2 hours. — [Test PBL integration](https://developer.android.com/google/play/billing/test)
- Promo codes: 500 per quarter across managed products. Test redemption before install, while running and in multi-window mode. — [Test PBL integration](https://developer.android.com/google/play/billing/test)
- Test subscriptions renew every 5 minutes (monthly) and at most six times. — [Test PBL integration](https://developer.android.com/google/play/billing/test)

**Ads**
- The Android demo rewarded-interstitial unit is `ca-app-pub-3940256099942544/5354046379`. Google lists demo IDs for banner, interstitial and rewarded too. — [AdMob Android: enable test ads](https://developers.google.com/admob/android/test-ads) (search snippet)
- To use test devices, read the device ID from Logcat ("Use RequestConfiguration.Builder.setTestDeviceIds(...)") and set it with `MobileAds.setRequestConfiguration`. Test ads carry a "Test Ad" label. Mediated ads do not show the label, and mediation testing requires the test-device approach. — [AdMob Android: enable test ads](https://developers.google.com/admob/android/test-ads) (search snippet)
- H5 Games Ads uses `data-adbreak-test="on"` for test placements. — [AdSense Help 9955214](https://support.google.com/adsense/answer/9955214) (search snippet)

### Inferences
- The out-of-app purchase paths mean the app must deliver purchases it did not start: Play listing featured products, Play Games Rewards and Gemini. Without a server, these are delivered only when `queryPurchasesAsync` runs on app start or resume, which is what section 1 already requires.
- The project's headless Chromium checks cannot exercise any of this. Billing and native ads can only be checked on a real device with a license-tester account. Per the project rules these would be NOT VERIFIED until the user checks them on the phone.

### Gaps
- The full list of other AdMob demo IDs (interstitial, rewarded, app ID) was not captured verbatim because the page was blocked. Commonly cited values from memory, to be verified before use:
  - App ID: `ca-app-pub-3940256099942544~3347511713`
  - Interstitial: `ca-app-pub-3940256099942544/1033173712`
  - Rewarded: `ca-app-pub-3940256099942544/5224354917`

## 10. Making money from the web build on GitHub Pages

### Takeaway
Options for a static HTML5 game on GitHub Pages:
- **H5 Games Ads.** AdSense with the Ad Placement API, interstitial and rewarded. It needs an approved AdSense account and H5 Games Ads beta approval, plus a site you control. Anecdotal reports say `*.github.io` subdomains get rejected, so a custom domain is the safer route.
- **Distribution through web-game portals** (CrazyGames, Poki, GameDistribution, itch.io), which handle ads and pay a revenue share.
- **Donations or tips** (Ko-fi and similar) through a plain outbound link.

All ad options load scripts from the network on the web build. That is inherent, and it conflicts with the game's "nothing from a CDN" rule unless ads are isolated, for example loaded only on the web build and only after the player chooses.

### Cited Findings
- H5 Games Ads is by application (beta) and needs an approved AdSense account. "account approval is not guaranteed". — [AdSense Help 9959170](https://support.google.com/adsense/answer/9959170?hl=en); [Ad Placement API beta sign-up](https://developers.google.com/ad-placement/docs/beta?hl=hi) (search snippets)
- A DEV Community post reports AdSense rejecting `*.github.io` (and similar platform subdomain) sites without a custom domain. This is anecdotal; there is no official rule. — [DEV Community](https://dev.to/morinaga/why-google-adsense-will-not-approve-a-vercelapp-site-110b) (search snippet)
- A secondary source says Google checks that a site actually hosts playable H5 games. — [Playgama business FAQ](https://playgama.com/blog/business-faqs/why-did-adsense-reject-my-gaming-site/) (search snippet; vendor)
- Portal revenue shares, all from vendor-affiliated sources with inconsistent figures:
  - itch.io default 90% to the developer.
  - CrazyGames jam terms: 60% of in-game ad revenue and 70% of in-game purchases.
  - Poki reported as 50%, or negotiated per title.
  - Playgama Bridge claims 80% when publishing one build to multiple portals.
  
  — [Playgama: Poki vs CrazyGames vs GameDistribution](https://playgama.com/blog/business-faqs/poki-vs-crazygames-vs-gamedistribution-revenue-share/); [Cinevva guide](https://app.cinevva.com/guides/web-game-monetization) (search snippets)
- A well-performing casual game on a major portal is estimated to clear US$200–2,000 a month. Non-exclusive portal licences are typically US$300–800 and exclusive licences US$5,000 or more. These are vendor estimates. — [Cinevva guide](https://app.cinevva.com/guides/web-game-monetization); [Playgama: 10 ways to monetize HTML5 games](https://playgama.com/blog/?p=13664) (search snippets)
- Poki published a "State of Web Gaming 2026" report (June 25, 2026). — [Poki blog](https://poki.com/blog/state-of-web-gaming-report-2026) (search snippet; not read)

### Inferences
- The web build's main audience is iPhone players (it was built "for iPhone"). Web ads in mobile Safari work, but rewarded inventory on the web is thinner than in apps.
- A Ko-fi or "support the developer" link on the web build has no platform-policy constraint, because there is no app store. It is the lowest-effort option.
- Portals usually require their own SDK (CrazyGames SDK, Poki SDK) for ads. That means a portal-specific build, not the GitHub Pages build.

### Gaps
- No primary source was found for Ko-fi or itch.io pay-what-you-want terms. They were not searched in depth.
- No official AdSense statement on `github.io` eligibility was found.
- Each portal's current SDK and licensing terms need checking on the portal's own developer pages.
