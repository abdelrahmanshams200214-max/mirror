# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.

# Preserve runtime annotations, generic signatures, and stack-trace metadata
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod,SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# Preserve WebView JavaScript bridge methods
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Preserve Mirror app classes, SystemNavBarPlugin & Capacitor BridgeActivity hooks
-keep class com.mirror.app.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class com.mirror.app.SystemNavBarPlugin {
    @com.getcapacitor.PluginMethod public <methods>;
}

# Preserve Capacitor core & plugin reflection
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin public class * {
    @com.getcapacitor.annotation.PermissionCallback <methods>;
    @com.getcapacitor.annotation.ActivityCallback <methods>;
    @com.getcapacitor.annotation.Permission <methods>;
    @com.getcapacitor.PluginMethod public <methods>;
}
-keep public class * extends com.getcapacitor.Plugin { *; }
-keepclassmembers class * implements com.getcapacitor.PluginHandle {
    public void invoke(java.lang.String, com.getcapacitor.PluginCall);
}
-keep class com.getcapacitor.PluginCall {
    <init>(com.getcapacitor.MessageHandler, java.lang.String, java.lang.String, java.lang.String, com.getcapacitor.JSObject);
}
-keep class com.getcapacitor.MessageHandler { *; }

# Preserve Capgo self-hosted OTA updater & WorkManager workers
-keep class ee.forgr.capacitor_updater.** { *; }
-keepclassmembers class ee.forgr.capacitor_updater.DownloadService {
    <init>(android.content.Context, androidx.work.WorkerParameters);
}
-keepclassmembers class ee.forgr.capacitor_updater.HeadlessUpdateWorker {
    <init>(android.content.Context, androidx.work.WorkerParameters);
}
-dontwarn io.ionic.backgroundrunner.**

# Preserve Capawesome Android Edge-to-Edge plugin
-keep class io.capawesome.capacitorjs.** { *; }

# Preserve WebViewCompat / WebViewFeature reflected by Capacitor & Capgo
-keepclassmembers class androidx.webkit.WebViewFeature {
    public static final java.lang.String DOCUMENT_START_SCRIPT;
    public static boolean isFeatureSupported(java.lang.String);
}
-keep class androidx.webkit.WebViewCompat {
    public static void addDocumentStartJavaScript(android.webkit.WebView, java.lang.String, java.util.Set);
}

# Cordova compatibility (used by capacitor-cordova-android-plugins)
-keep public class * extends org.apache.cordova.* {
    public <methods>;
    public <fields>;
}
