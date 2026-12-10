# Tyre Roll: Play Store listing and release

Kept out of the APK: Gradle's `copyGame` copies only the game's own folders from `tyreroll/`.

- `play_store_icon_512.png` is the store icon (512 x 512).
- `play_store_feature_graphic_1024x500.png` is the feature graphic.

Their source and licence are listed in `tyreroll/CREDITS.md`, as part of the Tyre Roll art pack.

## A signed release for the Play Store (`.aab`)

1. Make an upload key once, on your own computer, and keep it out of git. `.gitignore` already covers `*.jks` and
   `keystore.properties`:

   ```
   keytool -genkeypair -v -keystore upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
   ```

2. Next to `settings.gradle.kts`, create `keystore.properties`:

   ```
   storeFile=/full/path/to/upload.jks
   storePassword=...
   keyAlias=upload
   keyPassword=...
   ```

3. Build the bundle:

   ```
   ./gradlew :tyreroll-android:bundleRelease
   ```

   The output is `tyreroll-android/build/outputs/bundle/release/tyreroll-android-release.aab`.

4. Upload it in the Play Console. Use Play App Signing; the upload key above is only the key you sign uploads with.

Release builds keep every `@JavascriptInterface` method through R8 (`tyreroll-android/proguard-rules.pro`): the page
calls the Android bridges by name.

Without `keystore.properties`, release builds are signed with the sideloading key. That keeps the phone's updates
installing over each other. The CI build uses it.

## Google Play Games Services (optional)

The ordinary build has no Play Games code. In the page, `window.TyreGames.available()` is false, and
`js/game/gameServices.js` does nothing.

To switch it on:

1. In the Play Console, set up Play Games Services for the app.
   - Note the project id.
   - Make one leaderboard per launch spot you want.
   - Make achievements for the medals.

2. In `tyreroll-android/src/main/res/values/strings.xml`, put the project id in `game_services_project_id`. Then add
   one string per leaderboard and achievement, named by the game's keys:

   ```xml
   <string name="leaderboard_spot_trig" translatable="false">CgkI...</string>
   <string name="achievement_medal_gold" translatable="false">CgkI...</string>
   <string name="achievement_medal_gold_trig" translatable="false">CgkI...</string>
   ```

   - Leaderboard keys are `spot_<site id>`.
   - Achievement keys are `medal_<bronze|silver|gold>` and `medal_<tier>_<site id>`.
   - A key with no string is skipped.

3. Build with the SDK in: `./gradlew -PplayGames=true -Pandroid.useAndroidX=true :tyreroll-android:bundleRelease`.

What it then does:

- Silent sign-in at start.
- After a run that counts (no ramps for fun): the spot's score goes to its leaderboard, and any medal won unlocks its
  achievements.
- The progress code (`js/game/progressCode.js`) is written to the cloud save, at most once a minute.
- On a fresh install, the cloud save is put back. It never overwrites a phone that already has progress.
