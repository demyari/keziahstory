package nz.storystars.tyreroll

import android.app.Activity
import android.webkit.JavascriptInterface

/**
 * Google Play Games Services, as window.TyreGames: an optional extra that does nothing at all until it is set up.
 *
 *   available()               true only when the build has Play Games in it (-PplayGames=true) and
 *                             R.string.game_services_project_id is filled in
 *   signIn()                  silent sign-in; answers with the event 'signedIn' ("1" or "0")
 *   submitScore(board, score) board: a key such as "spot_trig"; its Play Console id is R.string.leaderboard_<key>
 *   unlock(key)               a medal: R.string.achievement_<key>
 *   saveSnapshot(code)        the progress code (js/game/progressCode.js) into the cloud save
 *   loadSnapshot()            answers with the event 'snapshot' (the code, or "" if there is none)
 *
 * A board or medal with no id in the resources is skipped. The page hears back through
 * window.tyreGamesEvent(type, data) (see js/game/gameServices.js). Everything runs on the main thread.
 */
class GameServices(private val activity: Activity, private val send: (String, String) -> Unit) {

    /** The real thing (src/playgames) or null (src/noplaygames, the ordinary build). */
    private val backend: PlayGamesBackend? = try {
        val id = activity.getString(R.string.game_services_project_id).trim()
        if (id.isEmpty()) null else PlayGamesFactory.create(activity, send)
    } catch (e: Exception) {
        null
    }

    private fun idFor(prefix: String, key: String): String? {
        if (!KEY.matches(key)) return null
        val res = activity.resources.getIdentifier(prefix + key, "string", activity.packageName)
        if (res == 0) return null
        return activity.getString(res).trim().ifEmpty { null }
    }

    private fun onMain(f: (PlayGamesBackend) -> Unit) {
        val b = backend ?: return
        activity.runOnUiThread { try { f(b) } catch (e: Exception) { /* (Play Games trouble never stops the game) */ } }
    }

    @JavascriptInterface
    fun available(): Boolean = backend != null

    @JavascriptInterface
    fun signIn() = onMain { it.signIn() }

    @JavascriptInterface
    fun submitScore(board: String, score: Double) {
        if (score.isNaN() || score < 0 || score > 1e9) return
        val id = idFor("leaderboard_", board) ?: return
        onMain { it.submitScore(id, score.toLong()) }
    }

    @JavascriptInterface
    fun unlock(key: String) {
        val id = idFor("achievement_", key) ?: return
        onMain { it.unlock(id) }
    }

    @JavascriptInterface
    fun saveSnapshot(code: String) {
        if (code.length > MAX_CODE || !code.startsWith("TR1-")) return
        onMain { it.save(code) }
    }

    @JavascriptInterface
    fun loadSnapshot() = onMain { it.load() }

    companion object {
        val KEY = Regex("^[a-z0-9_]{1,64}$")
        const val MAX_CODE = 400000      // (js/game/progressCode.js MAX_CODE)
    }
}

/** What a Play Games build provides (src/playgames/.../PlayGamesFactory.kt). */
interface PlayGamesBackend {
    fun signIn()
    fun submitScore(id: String, score: Long)
    fun unlock(id: String)
    fun save(code: String)
    fun load()
}
