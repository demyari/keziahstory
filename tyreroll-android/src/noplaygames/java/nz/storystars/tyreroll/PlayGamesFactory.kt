package nz.storystars.tyreroll

import android.app.Activity

/** The ordinary build has no Play Games in it: TyreGames.available() is false and every call does nothing. */
object PlayGamesFactory {
    @Suppress("UNUSED_PARAMETER")
    fun create(activity: Activity, send: (String, String) -> Unit): PlayGamesBackend? = null
}
