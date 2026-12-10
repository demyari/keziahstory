plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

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
        versionCode = 35
        versionName = "1.29"
    }

    // Same sideloading key as the other apps, so updates install over the last build.
    signingConfigs {
        create("sideload") {
            storeFile = rootProject.file("sideload.keystore")
            storePassword = "storystars"
            keyAlias = "storystars"
            keyPassword = "storystars"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.getByName("sideload")
        }
        debug {
            signingConfig = signingConfigs.getByName("sideload")
        }
    }

    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("webassets"))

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

tasks.named("preBuild") { dependsOn(copyGame) }
