package nz.storystars.tyreroll

import android.annotation.TargetApi
import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import android.webkit.JavascriptInterface

/**
 * The game's physics haptics, as window.AndroidBridge:
 *
 *   hapticTick()  hapticTick(scale)       a light tick (a button, a setting)
 *   hapticLaunch()  hapticLaunch(scale)   the tyre leaves the hand: a quick rise and a click
 *   hapticImpact(intensity)               a hit, felt as hard as it was (0..1, from the collision's impulse)
 *   hapticsSupported()                    whether this phone can do any of it
 *
 * The page decides when and how strongly (js/game/haptics.js, which prefers this bridge to the older TyreHaptics and
 * never uses navigator.vibrate). Android 11+ composes the crisp primitives at the strength asked; Android 8-10 use a
 * one-shot pulse whose amplitude follows the strength (or the predefined tick on 10 for a tick); a phone with no
 * vibrator does nothing. The system's "touch feedback" switch is honoured for the ticks (they are touch feedback);
 * the launch and the hits are the game's own effects, under its Vibration setting.
 */
class AndroidBridge(private val context: Context) {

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
    fun hapticsSupported(): Boolean = vibrator?.hasVibrator() == true

    @JavascriptInterface
    fun hapticTick() = hapticTick(0.6f)

    @JavascriptInterface
    fun hapticTick(scale: Float) = feel(Kind.TICK, scale)

    @JavascriptInterface
    fun hapticLaunch() = hapticLaunch(0.8f)

    @JavascriptInterface
    fun hapticLaunch(scale: Float) = feel(Kind.LAUNCH, scale)

    @JavascriptInterface
    fun hapticImpact(intensity: Float) = feel(Kind.IMPACT, intensity)

    private enum class Kind { TICK, LAUNCH, IMPACT }

    private fun feel(kind: Kind, scale: Float) {
        val v = vibrator ?: return
        val s = if (scale.isNaN()) 0f else scale.coerceIn(0f, 1f)
        if (s <= 0f || !v.hasVibrator() || (kind == Kind.TICK && !systemAllows())) return
        try {
            val effect = (if (Build.VERSION.SDK_INT >= 30) composed(v, kind, s) else null) ?: oneShot(v, kind, s) ?: return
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

    /** VibrationEffect.Composition primitives (Android 11+), or null if this phone lacks one of them. */
    @TargetApi(30)
    private fun composed(v: Vibrator, kind: Kind, s: Float): VibrationEffect? {
        val click = VibrationEffect.Composition.PRIMITIVE_CLICK
        val heavy = if (Build.VERSION.SDK_INT >= 31) VibrationEffect.Composition.PRIMITIVE_THUD else click
        val prims: IntArray = when (kind) {
            Kind.TICK -> intArrayOf(VibrationEffect.Composition.PRIMITIVE_TICK)
            Kind.LAUNCH -> intArrayOf(VibrationEffect.Composition.PRIMITIVE_QUICK_RISE, click)
            // a big hit is a thud with a click on top; a small one only a click
            Kind.IMPACT -> if (s >= 0.7f) intArrayOf(heavy, click) else intArrayOf(click)
        }
        if (!v.areAllPrimitivesSupported(*prims)) return null
        val c = VibrationEffect.startComposition()
        // (at least 50 ms between two primitives, or they are felt as one)
        prims.forEachIndexed { i, p -> c.addPrimitive(p, if (i == 0) s else s * 0.7f, if (i == 0) 0 else 50) }
        return c.compose()
    }

    /** Android 8-10: a single pulse at the strength asked (the predefined tick on 10 for a tick). */
    private fun oneShot(v: Vibrator, kind: Kind, s: Float): VibrationEffect? {
        if (kind == Kind.TICK && Build.VERSION.SDK_INT >= 29) return VibrationEffect.createPredefined(VibrationEffect.EFFECT_TICK)
        val ms = when (kind) { Kind.TICK -> 12L; Kind.LAUNCH -> 30L; Kind.IMPACT -> (18 + 32 * s).toLong() }
        val amp = if (v.hasAmplitudeControl()) (1 + 254 * s).toInt().coerceIn(1, 255) else VibrationEffect.DEFAULT_AMPLITUDE
        return VibrationEffect.createOneShot(ms, amp)
    }
}
