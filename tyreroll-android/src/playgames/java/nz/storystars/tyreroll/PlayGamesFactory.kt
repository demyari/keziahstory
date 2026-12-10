package nz.storystars.tyreroll

import android.app.Activity
import com.google.android.gms.games.PlayGames
import com.google.android.gms.games.PlayGamesSdk
import com.google.android.gms.games.SnapshotsClient
import com.google.android.gms.games.snapshot.SnapshotMetadataChange

/**
 * Google Play Games Services v2 (built only with -PplayGames=true, and used only when
 * R.string.game_services_project_id is set; the manifest's com.google.android.gms.games.APP_ID points at it).
 */
object PlayGamesFactory {
    fun create(activity: Activity, send: (String, String) -> Unit): PlayGamesBackend? {
        PlayGamesSdk.initialize(activity)
        return Backend(activity, send)
    }

    private class Backend(private val activity: Activity, private val send: (String, String) -> Unit) : PlayGamesBackend {
        private var signedIn = false

        override fun signIn() {
            PlayGames.getGamesSignInClient(activity).isAuthenticated.addOnCompleteListener { t ->
                signedIn = t.isSuccessful && t.result?.isAuthenticated == true
                send("signedIn", if (signedIn) "1" else "0")
            }
        }

        override fun submitScore(id: String, score: Long) {
            if (signedIn) PlayGames.getLeaderboardsClient(activity).submitScore(id, score)
        }

        override fun unlock(id: String) {
            if (signedIn) PlayGames.getAchievementsClient(activity).unlock(id)
        }

        override fun save(code: String) {
            if (!signedIn) return
            val snaps = PlayGames.getSnapshotsClient(activity)
            snaps.open(SAVE_NAME, true, SnapshotsClient.RESOLUTION_POLICY_MOST_RECENTLY_MODIFIED).addOnSuccessListener { r ->
                val snap = r.data ?: return@addOnSuccessListener
                snap.snapshotContents.writeBytes(code.toByteArray(Charsets.UTF_8))
                snaps.commitAndClose(snap, SnapshotMetadataChange.Builder().setDescription("Tyre Roll progress").build())
            }
        }

        override fun load() {
            if (!signedIn) { send("snapshot", ""); return }
            val snaps = PlayGames.getSnapshotsClient(activity)
            snaps.open(SAVE_NAME, true, SnapshotsClient.RESOLUTION_POLICY_MOST_RECENTLY_MODIFIED)
                .addOnSuccessListener { r ->
                    val snap = r.data
                    val text = try { snap?.snapshotContents?.readFully()?.toString(Charsets.UTF_8) ?: "" } catch (e: Exception) { "" }
                    if (snap != null) snaps.discardAndClose(snap)
                    send("snapshot", text)
                }
                .addOnFailureListener { send("snapshot", "") }
        }

        companion object { const val SAVE_NAME = "tyreroll-progress" }
    }
}
