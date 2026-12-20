plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Endereço da plataforma (o mesmo do PWA). Pode mudar-se com -PsiteUrl=… no build.
val siteUrl = (project.findProperty("siteUrl") as String?) ?: "https://djore4.github.io/baviera-vision-pro/"
// O CI passa o número do build, para cada APK novo instalar por cima do anterior.
val buildNumber = (project.findProperty("versionCode") as String?)?.toIntOrNull() ?: 1

// Assinatura de release: chave guardada nos secrets do GitHub (ANDROID_KEYSTORE_B64 e companhia).
// Sem ela, o APK sai com a chave de debug (serve para testar, mas não atualiza por cima de um APK de release).
val keystoreFile = System.getenv("ANDROID_KEYSTORE_PATH")?.let { file(it) }?.takeIf { it.exists() }

android {
    namespace = "pt.caetanompro.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "pt.caetanompro.app"
        minSdk = 26
        targetSdk = 35
        versionCode = buildNumber
        versionName = "1.0.$buildNumber"
        buildConfigField("String", "SITE_URL", "\"$siteUrl\"")
    }

    signingConfigs {
        if (keystoreFile != null) {
            create("release") {
                storeFile = keystoreFile
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("ANDROID_KEY_ALIAS")
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = if (keystoreFile != null) signingConfigs.getByName("release") else signingConfigs.getByName("debug")
        }
    }

    buildFeatures { buildConfig = true }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.work:work-runtime-ktx:2.9.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")
}
