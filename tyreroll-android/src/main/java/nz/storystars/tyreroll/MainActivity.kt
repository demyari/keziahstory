package nz.storystars.tyreroll

import android.annotation.SuppressLint
import android.app.Activity
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.window.OnBackInvokedDispatcher
import org.json.JSONObject
import java.io.IOException

/**
 * Full-screen Tyre Roll. The game is the bundled web app in assets/tyreroll,
 * served from a private https address inside the app. The only network use is the optional
 * two-player link straight to another phone (see NetBridge).
 */
class MainActivity : Activity() {

    private lateinit var web: WebView
    private lateinit var net: NetBridge
    private val main = Handler(Looper.getMainLooper())
    private var focus: AudioFocusRequest? = null
    private var hasFocus = false
    private lateinit var games: GameServices
    private var dead = false // the page's renderer has gone: nothing more may be asked of this WebView

    /** Run some script in the page, unless the WebView has gone (then nothing). */
    private fun js(code: String, cb: ((String) -> Unit)? = null) {
        if (dead) return
        web.evaluateJavascript(code, cb?.let { f -> ValueCallback<String> { f(it) } })
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        // The volume keys change the game's sound, not the ringer, even while nothing is playing.
        volumeControlStream = android.media.AudioManager.STREAM_MUSIC

        web = WebView(this)
        // (the loading picture's own colour, as the window's: nothing flashes white or blue before the game draws)
        web.setBackgroundColor(BOOT_COLOUR)
        web.overScrollMode = View.OVER_SCROLL_NEVER
        web.isVerticalScrollBarEnabled = false
        web.isHorizontalScrollBarEnabled = false
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true // best scores (localStorage)
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            textZoom = 100
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean = true

            // The page's renderer crashed or was killed to free memory: without this the whole app goes with it.
            // Throw the dead WebView away and start the game again (progress is in localStorage, so nothing is lost
            // but the throw in hand).
            // A second time within ten minutes (most likely out of memory at this graphics level) it starts on the
            // lightest graphics; a third time it gives up and closes rather than crash again and again.
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                dead = true
                (view.parent as? ViewGroup)?.removeView(view)
                view.destroy()
                val now = SystemClock.elapsedRealtime()
                crashes.removeAll { now - it > CRASH_WINDOW_MS }
                crashes.add(now)
                if (crashes.size >= 2) lightest = true
                if (!isFinishing) { if (crashes.size >= 3) finish() else recreate() }
                return true
            }

            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val url = request.url
                if (url.host != HOST) {
                    return WebResourceResponse("text/plain", "utf-8", 403, "Offline", emptyMap(), null)
                }
                var path = url.path ?: "/"
                if (path.endsWith("/")) path += "index.html"
                return try {
                    val stream = assets.open("tyreroll" + path)
                    WebResourceResponse(mimeFor(path), if (isText(path)) "utf-8" else null, stream)
                } catch (e: IOException) {
                    WebResourceResponse("text/plain", "utf-8", 404, "Not found", emptyMap(), null)
                }
            }
        }
        web.isLongClickable = false
        web.setOnLongClickListener { true }
        web.isHapticFeedbackEnabled = false

        // Two-player games: a direct connection between two phones on the same Wi-Fi or hotspot.
        net = NetBridge { type, data ->
            main.post {
                js(
                    "window.tyreNetEvent && window.tyreNetEvent(${JSONObject.quote(type)}, ${JSONObject.quote(data)})", null
                )
            }
        }
        web.addJavascriptInterface(net, "TyreNet")
        // The phone's vibration (the page decides when): AndroidBridge's physics haptics, and the older TyreHaptics
        web.addJavascriptInterface(AndroidBridge(this), "AndroidBridge")
        web.addJavascriptInterface(HapticsBridge(this), "TyreHaptics")
        // Google Play Games (sign-in, leaderboards, achievements, cloud save): does nothing until the project id is set
        games = GameServices(this) { type, data ->
            main.post { js("window.tyreGamesEvent && window.tyreGamesEvent(${JSONObject.quote(type)}, ${JSONObject.quote(data)})", null) }
        }
        web.addJavascriptInterface(games, "TyreGames")
        // "Share a picture" from the result card: Android's share sheet (see ShareBridge, PictureProvider)
        web.addJavascriptInterface(ShareBridge(this), "TyreShare")
        // Whether the game wants the sound at all (not when the player has muted it), asked again on a tap after
        // another app took it for good
        web.addJavascriptInterface(AudioBridge(), "TyreAudio")

        val frame = FrameLayout(this)
        frame.setBackgroundColor(BOOT_COLOUR)
        frame.addView(web, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        setContentView(frame)

        // Edge to edge, into the camera cutout's strip too: the page keeps its buttons clear of it (safe-area insets)
        if (Build.VERSION.SDK_INT >= 28) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode = if (Build.VERSION.SDK_INT >= 30) WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                    else WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }
        if (Build.VERSION.SDK_INT >= 30) {
            window.setDecorFitsSystemWindows(false)
        }
        hideSystemBars()
        if (Build.VERSION.SDK_INT >= 33) {
            onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { goBack() }
        }

        web.loadUrl(if (lightest) "https://$HOST/index.html?gfx=2&lowres" else "https://$HOST/index.html")
    }

    private fun goBack() {
        if (dead) { finish(); return }
        js("(window.tyreBack && window.tyreBack()) ? 1 : 0") { handled ->
            if (handled != "1") finish()
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        goBack()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars()
    }

    private fun hideSystemBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            window.insetsController?.let {
                it.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                it.hide(WindowInsets.Type.systemBars())
            }
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility =
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
        }
    }

    /**
     * Ask for the sound (as a game) and tell the page when another app takes it (a call, a voice note, navigation)
     * and gives it back: the page goes quiet and pauses a run, then picks up again.
     */
    private fun requestAudio() {
        val am = getSystemService(AUDIO_SERVICE) as AudioManager
        val req = focus ?: AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_GAME)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build())
            .setWillPauseWhenDucked(false) // (a short notification: Android lowers the game itself)
            .setOnAudioFocusChangeListener({ change ->
                when (change) {
                    AudioManager.AUDIOFOCUS_GAIN -> tellFocus(true)
                    AudioManager.AUDIOFOCUS_LOSS, AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> tellFocus(false)
                }
            }, main)
            .build().also { focus = it }
        if (am.requestAudioFocus(req) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) tellFocus(true)
    }

    private fun tellFocus(has: Boolean) {
        if (has == hasFocus) return
        hasFocus = has
        js("window.tyreAudioFocus && window.tyreAudioFocus($has)", null)
    }

    /** The page says whether it wants the sound: on a tap while it has none, and whenever the player mutes or unmutes. */
    private inner class AudioBridge {
        @JavascriptInterface
        fun want(on: Boolean) {
            main.post {
                if (dead || isFinishing) return@post
                wantSound = on
                if (on) { if (!hasFocus) requestAudio() } else releaseAudio()
            }
        }
    }

    private fun releaseAudio() {
        focus?.let { (getSystemService(AUDIO_SERVICE) as AudioManager).abandonAudioFocusRequest(it) }
        hasFocus = false
    }

    override fun onPause() {
        js("window.tyrePause && window.tyrePause()", null)
        // During a two-player session the page must keep running in the background, or it cannot answer the
        // other player (for example while the host switches apps to send their address).
        if (!net.busy && !dead) web.onPause()
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        if (!dead) web.onResume()
        js("window.tyreResume && window.tyreResume()", null)
        if (wantSound) requestAudio()     // (muted: leave the player's own music or podcast playing)
    }

    override fun onDestroy() {
        releaseAudio()
        net.shutdown()
        if (!dead) web.destroy()
        super.onDestroy()
    }

    companion object {
        const val HOST = "appassets.androidplatform.net"
        const val CRASH_WINDOW_MS = 10 * 60 * 1000L
        val BOOT_COLOUR = Color.parseColor("#A08A61")

        // (kept for as long as the app's own process lives: the page's renderer is a separate process)
        val crashes = ArrayList<Long>()
        var lightest = false
        var wantSound = true

        fun isText(path: String) = path.endsWith(".html") || path.endsWith(".js") || path.endsWith(".css") ||
            path.endsWith(".json") || path.endsWith(".webmanifest")

        fun mimeFor(path: String): String = when (path.substringAfterLast('.', "").lowercase()) {
            "html" -> "text/html"
            "js", "mjs" -> "text/javascript"
            "css" -> "text/css"
            "json" -> "application/json"
            "webmanifest" -> "application/manifest+json"
            "png" -> "image/png"
            "svg" -> "image/svg+xml"
            "webp" -> "image/webp"
            "jpg", "jpeg" -> "image/jpeg"
            "mp3" -> "audio/mpeg"
            "woff2" -> "font/woff2"
            "woff" -> "font/woff"
            "ttf" -> "font/ttf"
            "otf" -> "font/otf"
            "ktx2" -> "image/ktx2"
            else -> "application/octet-stream"
        }
    }
}
