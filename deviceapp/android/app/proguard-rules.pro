# The release shell currently keeps shrinking disabled. Keep JavaScript bridge
# methods explicit in case shrinking is enabled in a future release.
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
