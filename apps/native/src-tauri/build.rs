fn main() {
    tauri_build::build();
    build_auth_browser("src/cloud_auth_browser.m");
    println!("cargo:rerun-if-changed=src/login_item.m");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        cc::Build::new()
            .file("src/login_item.m")
            .flag("-fobjc-arc")
            .flag("-mmacosx-version-min=14.0")
            .warnings_into_errors(true)
            .compile("peel_login_item");
        println!("cargo:rustc-link-lib=framework=Foundation");
        println!("cargo:rustc-link-lib=framework=ServiceManagement");
    }
}

fn build_auth_browser(path: &str) {
    println!("cargo:rerun-if-changed={path}");
    let os = std::env::var("CARGO_CFG_TARGET_OS").unwrap_or_default();
    if os == "macos" || os == "ios" {
        // Match the application minima so availability checks survive newer SDKs.
        if os == "ios" {
            std::env::set_var("IPHONEOS_DEPLOYMENT_TARGET", "17.0");
        } else {
            std::env::set_var("MACOSX_DEPLOYMENT_TARGET", "14.0");
        }
        let keychain = std::path::Path::new(path).with_file_name("cloud_keychain.m");
        let http = std::path::Path::new(path).with_file_name("cloud_http.m");
        println!("cargo:rerun-if-changed={}", keychain.display());
        println!("cargo:rerun-if-changed={}", http.display());
        cc::Build::new()
            .file(path)
            .file(keychain)
            .file(http)
            .flag("-fobjc-arc")
            .flag("-fblocks")
            .flag("-fmodules")
            .warnings_into_errors(true)
            .compile("synkies_auth_browser");
        for framework in [
            "Foundation",
            "AuthenticationServices",
            if os == "macos" { "AppKit" } else { "UIKit" },
        ] {
            println!("cargo:rustc-link-lib=framework={framework}");
        }
    }
}
