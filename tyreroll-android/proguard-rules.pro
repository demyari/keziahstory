# The game page calls the Android bridges (NetBridge, AndroidBridge, HapticsBridge, ShareBridge, GameServices and the
# audio bridge) by method name: R8 must keep every @JavascriptInterface method, under its own name.
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface
