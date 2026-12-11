import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Google Play Games Services is optional: ./gradlew -PplayGames=true -Pandroid.useAndroidX=true ... builds it in (it still does nothing until
// R.string.game_services_project_id is filled in). Without it the APK has no Play services code at all.
val playGames = (findProperty("playGames") as String?)?.toBoolean() == true
// (the Play Games SDK needs AndroidX, which gradle.properties keeps off for the ordinary builds)
if (playGames && findProperty("android.useAndroidX")?.toString() != "true") {
    throw GradleException("Play Games needs AndroidX: build with -PplayGames=true -Pandroid.useAndroidX=true")
}

// A Play Store release is signed with the upload key named in keystore.properties (never committed: see
// .gitignore and docs/play-store-listing/README.md):
//   storeFile=/path/to/upload.jks  storePassword=...  keyAlias=...  keyPassword=...
// Without that file, release builds are signed with the sideloading key, as the phone's updates have always been.
val keystoreProps = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.isFile) f.inputStream().use { load(it) }
}
val hasUploadKey = listOf("storeFile", "storePassword", "keyAlias", "keyPassword").all { !keystoreProps.getProperty(it).isNullOrBlank() }

// The game itself is the web app in ../tyreroll. It is copied into the APK's
// assets at build time, so the APK works fully offline.
val copyGame by tasks.registering(Sync::class) {
    from(rootProject.file("tyreroll")) {
        include("index.html", "privacy.html", "manifest.webmanifest", "css/**", "js/**", "vendor/**", "icons/**", "assets/**")
        exclude("**/.gitkeep")
    }
    into(layout.buildDirectory.dir("webassets/tyreroll"))
}

android {
    namespace = "nz.storystars.tyreroll"
    compileSdk = 36

    defaultConfig {
        applicationId = "nz.storystars.tyreroll"
        minSdk = 26
        targetSdk = 36
        versionCode = 43
        versionName = "1.37"
    }

    // Same sideloading key as the other apps, so updates install over the last build.
    signingConfigs {
        create("sideload") {
            storeFile = rootProject.file("sideload.keystore")
            storePassword = "storystars"
            keyAlias = "storystars"
            keyPassword = "storystars"
        }
        if (hasUploadKey) {
            create("upload") {
                storeFile = rootProject.file(keystoreProps.getProperty("storeFile"))
                storePassword = keystoreProps.getProperty("storePassword")
                keyAlias = keystoreProps.getProperty("keyAlias")
                keyPassword = keystoreProps.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.getByName(if (hasUploadKey) "upload" else "sideload")
        }
        debug {
            signingConfig = signingConfigs.getByName("sideload")
        }
    }

    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("webassets"))
    sourceSets["main"].java.srcDir(if (playGames) "src/playgames/java" else "src/noplaygames/java")

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    lint {
        checkReleaseBuilds = false
        abortOnError = false
    }
}

kotlin {
    jvmToolchain(17)
}

dependencies {
    if (playGames) implementation("com.google.android.gms:play-services-games-v2:20.1.2")
}

tasks.named("preBuild") { dependsOn(copyGame) }
