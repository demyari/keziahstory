# The game page calls the two-player bridge (NetBridge) by method name.
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
