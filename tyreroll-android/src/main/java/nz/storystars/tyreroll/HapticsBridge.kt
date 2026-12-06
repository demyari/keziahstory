package nz.storystars.tyreroll

import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.annotation.TargetApi

/**
 * The phone's vibration for Tyre Roll, as window.TyreHaptics: supported() and play(kind, scale).
 * The page decides when and how strongly (js/game/haptics.js); this only makes the feel.
 *
 * The web's own navigator.vibrate() can only buzz (the legacy one-shot, no strength), and Android's guidance is to
 * prefer no haptics to buzzy ones. So: Android 11+ composes the crisp primitives (click, tick, thud, quick rise) at
 * the strength asked; Android 10 uses the predefined effects (no strength); older phones do nothing.
 * The system's "touch feedback" switch is honoured.
 */
class HapticsBridge(private val context: Context) {

    private val vibrator: Vibrator? = try {
        if (Build.VERSION.SDK_INT >= 31) {
            (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        }
    } catch (e: Exception) {
        null
    }

    @JavascriptInterface
    fun supported(): Boolean = Build.VERSION.SDK_INT >= 29 && vibrator?.hasVibrator() == true

    @JavascriptInterface
    fun play(kind: String, scale: Float) {
        val v = vibrator ?: return
        if (Build.VERSION.SDK_INT < 29 || !v.hasVibrator() || !systemAllows()) return
        val s = if (scale.isNaN()) 0f else scale.coerceIn(0f, 1f)
        if (s <= 0f) return
        try {
            val composed = if (Build.VERSION.SDK_INT >= 30) composed(v, kind, s) else null
            val effect = composed ?: predefined(kind) ?: return
            v.vibrate(effect)
        } catch (e: Exception) {
            // (a phone that refuses one effect is not a reason to stop the game)
        }
    }

    private fun systemAllows(): Boolean = try {
        Settings.System.getInt(context.contentResolver, Settings.System.HAPTIC_FEEDBACK_ENABLED, 1) != 0
    } catch (e: Exception) {
        true
    }

    /** A composition of primitives, or null if this phone lacks one of them (one unsupported primitive silences all). */
    @TargetApi(30)
    private fun composed(v: Vibrator, kind: String, s: Float): VibrationEffect? {
        val click = VibrationEffect.Composition.PRIMITIVE_CLICK
        val prims: IntArray = when (kind) {
            "thud" -> if (Build.VERSION.SDK_INT >= 31) intArrayOf(VibrationEffect.Composition.PRIMITIVE_THUD) else intArrayOf(click)
            "click" -> intArrayOf(click)
            "tick" -> intArrayOf(VibrationEffect.Composition.PRIMITIVE_TICK)
            "rise" -> intArrayOf(VibrationEffect.Composition.PRIMITIVE_QUICK_RISE, click)
            else -> return null
        }
        if (!v.areAllPrimitivesSupported(*prims)) return null
        val c = VibrationEffect.startComposition()
        // (at least 50 ms between two primitives, or they are felt as one)
        prims.forEachIndexed { i, p -> c.addPrimitive(p, s, if (i == 0) 0 else 50) }
        return c.compose()
    }

    @TargetApi(29)
    private fun predefined(kind: String): VibrationEffect? {
        val id = when (kind) {
            "thud" -> VibrationEffect.EFFECT_HEAVY_CLICK
            "click" -> VibrationEffect.EFFECT_CLICK
            "tick" -> VibrationEffect.EFFECT_TICK
            "rise" -> VibrationEffect.EFFECT_DOUBLE_CLICK
            else -> return null
        }
        return VibrationEffect.createPredefined(id)
    }
}
