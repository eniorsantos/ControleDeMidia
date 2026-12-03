# ProGuard Rules for MediaCast Player

# Capacitor
-keep class com.getcapacitor.** { *; }
-keep class com.getcapacitor.plugin.** { *; }
-dontwarn com.getcapacitor.**

# AndroidX Webkit
-keep class androidx.webkit.** { *; }
-dontwarn androidx.webkit.**

# ExoPlayer
-keep class com.google.android.exoplayer2.** { *; }
-dontwarn com.google.android.exoplayer2.**

# Kotlin Coroutines
-keep class kotlinx.coroutines.** { *; }
-dontwarn kotlinx.coroutines.**

# JavaScript Interface (para comunicação WebView <-> Native)
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Manter classes do plugin KioskPlugin
-keep class com.mediacast.player.MainActivity$KioskPlugin { *; }
-keep class com.mediacast.player.MainActivity$BootReceiver { *; }
-keep class com.mediacast.player.MainActivity$AdminReceiver { *; }

# Manter nomes de classes para reflexão
-keepnames class * implements java.io.Serializable
-keepclassmembers class * implements java.io.Serializable {
    static final long serialVersionUID;
    private static final java.io.ObjectStreamField[] serialPersistentFields;
    !static !transient <fields>;
    private void writeObject(java.io.ObjectOutputStream);
    private void readObject(java.io.ObjectInputStream);
    java.lang.Object writeReplace();
    java.lang.Object readResolve();
}

# Remover logs em release
-assumenosideeffects class android.util.Log {
    public static boolean isLoggable(java.lang.String, int);
    public static int v(...);
    public static int d(...);
    public static int i(...);
    public static int w(...);
}

# Manter resource names
-keepclassmembers class **.R$* {
    public static <fields>;
}

# WebView JavaScript
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}