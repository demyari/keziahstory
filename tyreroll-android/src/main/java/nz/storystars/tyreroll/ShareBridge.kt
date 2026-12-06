package nz.storystars.tyreroll

import android.app.Activity
import android.content.ClipData
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.webkit.JavascriptInterface
import java.io.File
import java.io.IOException

/**
 * "Share a picture" from the result card, as window.TyreShare: sharePicture(base64Jpeg, text).
 * A WebView has no Web Share, so the page draws the picture (js/ui/sharePic.js) and hands it here; this saves it in
 * the app's cache and opens Android's share sheet with it. The player picks where it goes; nothing is sent by the app.
 *
 * Everything from the page is checked before use: the size, that it decodes, and that it really is a JPEG or PNG.
 * The file is served to the app the player picks by PictureProvider, read-only, for that one share.
 */
class ShareBridge(private val activity: Activity) {

    private val main = Handler(Looper.getMainLooper())

    @JavascriptInterface
    fun sharePicture(base64: String?, text: String?): Boolean {
        if (base64 == null || base64.isEmpty() || base64.length > MAX_BASE64) return false
        val bytes = try {
            Base64.decode(base64, Base64.DEFAULT)
        } catch (e: IllegalArgumentException) {
            return false
        }
        val png = isPng(bytes)
        if (!png && !isJpeg(bytes)) return false
        val dir = File(activity.cacheDir, PictureProvider.DIR)
        val file = File(dir, "tyre-roll-${System.currentTimeMillis()}.${if (png) "png" else "jpg"}")
        try {
            dir.mkdirs()
            // (an earlier picture may still be being read by the app it went to: only old ones are cleared)
            val old = System.currentTimeMillis() - KEEP_MS
            dir.listFiles()?.forEach { if (it.lastModified() < old) it.delete() }
            file.writeBytes(bytes)
        } catch (e: IOException) {
            return false
        } catch (e: SecurityException) {
            return false
        }
        val uri = Uri.parse("content://${PictureProvider.authority(activity)}/${file.name}")
        val send = Intent(Intent.ACTION_SEND).apply {
            type = if (png) "image/png" else "image/jpeg"
            putExtra(Intent.EXTRA_STREAM, uri)
            val words = text?.replace(Regex("[\\u0000-\\u001f]"), " ")?.trim()?.take(300)
            if (!words.isNullOrEmpty()) putExtra(Intent.EXTRA_TEXT, words)
            clipData = ClipData.newRawUri("", uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        main.post {
            try {
                activity.startActivity(Intent.createChooser(send, null).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
            } catch (e: Exception) {
                // (no app on the phone takes a picture: nothing happens, the game carries on)
            }
        }
        return true
    }

    private fun isJpeg(b: ByteArray) = b.size > 3 && b[0] == 0xFF.toByte() && b[1] == 0xD8.toByte() && b[2] == 0xFF.toByte()

    private fun isPng(b: ByteArray) = b.size > 8 && b[0] == 0x89.toByte() && b[1] == 'P'.code.toByte() && b[2] == 'N'.code.toByte() && b[3] == 'G'.code.toByte()

    companion object {
        /** About 6 MB of picture: far more than a 1200 x 675 JPEG needs. */
        const val MAX_BASE64 = 8_000_000
        const val KEEP_MS = 60L * 60L * 1000L
    }
}
