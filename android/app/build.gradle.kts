plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The web app lives at the repository root (index.html, css/, js/, icons/, manifest.json).
// Copy the files the browser needs into the APK assets before every build, so the app always ships the latest web code.
val copyWebAssets by tasks.registering(Copy::class) {
    from("../..") {
        include("index.html", "manifest.json", "css/**", "icons/**", "js/**")
    }
    into("src/main/assets/web")
}

tasks.named("preBuild") {
    dependsOn(copyWebAssets)
}

android {
    namespace = "com.benaak.engineer"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.benaak.engineer"
        minSdk = 29
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-ktx:1.9.2")
    implementation("androidx.webkit:webkit:1.11.0")
}
