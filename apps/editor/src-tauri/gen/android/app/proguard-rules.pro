# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

# --- Classes a library creates BY NAME, through their no-argument constructor ---
#
# 1.4.0 from Google Play stopped at launch on every device (2026-12-17):
#   Unable to get provider androidx.startup.InitializationProvider …
#   Failed to create an instance of class androidx.work.impl.WorkDatabase
# WorkManager (it comes with LiteRT: litert-api -> Play's ai-delivery ->
# asset-delivery -> work-runtime 2.9.1 -> room-runtime 2.5.0) is started with the
# process, and Room creates the generated WorkDatabase_Impl by reflection. R8 as
# AGP 9 runs it keeps a class a rule names and no longer its no-argument
# constructor with it (android.r8.strictFullModeForKeepRules, true since AGP 9.0:
# "-keep class A no longer implies -keep class A { <init>(); }", its release
# notes); these libraries' own rules name the class alone, as that was enough
# before. The release's usage.txt listed the constructor as removed. Debug builds
# are not minified, so nothing showed until the build from the store.
#
# Each rule below repeats a library's rule with the constructor said. Checked
# after a release build by spikes/verify-android-release.mjs, which also finds
# the next class of this kind before a device does.
-keep class * extends androidx.room.RoomDatabase { <init>(); }
# WorkManager: a request's input merger, by its class name, when the work runs.
-keep class * extends androidx.work.InputMerger { <init>(); }
# LiteRT's Interpreter API finds its factory by name (battuta uses CompiledModel,
# which does not go through it; kept so that the Interpreter API works too).
-keep class org.tensorflow.lite.InterpreterFactoryImpl { <init>(); }
