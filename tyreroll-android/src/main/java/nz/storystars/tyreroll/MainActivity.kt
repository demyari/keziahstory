package nz.storystars.tyreroll

import android.annotation.SuppressLint
import android.app.Activity
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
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

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        // The volume keys change the game's sound, not the ringer, even while nothing is playing.
        volumeControlStream = android.media.AudioManager.STREAM_MUSIC

        web = WebView(this)
        web.setBackgroundColor(Color.parseColor("#8EC5E8"))
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true // best scores (localStorage)
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            setSupportZoom(false)
            textZoom = 100
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean = true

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
                web.evaluateJavascript(
                    "window.tyreNetEvent && window.tyreNetEvent(${JSONObject.quote(type)}, ${JSONObject.quote(data)})", null
                )
            }
        }
        web.addJavascriptInterface(net, "TyreNet")
        // The phone's vibration (the page decides when; see HapticsBridge)
        web.addJavascriptInterface(HapticsBridge(this), "TyreHaptics")
        // "Share a picture" from the result card: Android's share sheet (see ShareBridge, PictureProvider)
        web.addJavascriptInterface(ShareBridge(this), "TyreShare")

        val frame = FrameLayout(this)
        frame.setBackgroundColor(Color.parseColor("#8EC5E8"))
        frame.addView(web, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        setContentView(frame)

        if (Build.VERSION.SDK_INT >= 30) {
            window.setDecorFitsSystemWindows(false)
        }
        if (Build.VERSION.SDK_INT >= 33) {
            onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { goBack() }
        }

        web.loadUrl("https://$HOST/index.html")
    }

    private fun goBack() {
        web.evaluateJavascript("(window.tyreBack && window.tyreBack()) ? 1 : 0") { handled ->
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

    override fun onPause() {
        web.evaluateJavascript("window.tyrePause && window.tyrePause()", null)
        // During a two-player session the page must keep running in the background, or it cannot answer the
        // other player (for example while the host switches apps to send their address).
        if (!net.busy) web.onPause()
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        web.onResume()
        web.evaluateJavascript("window.tyreResume && window.tyreResume()", null)
    }

    override fun onDestroy() {
        net.shutdown()
        web.destroy()
        super.onDestroy()
    }

    companion object {
        const val HOST = "appassets.androidplatform.net"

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
            else -> "application/octet-stream"
        }
    }
}
