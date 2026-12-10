import Foundation
import LocalAuthentication
import Observation

/// Gate in front of the whole UI: Face ID / Touch ID with the device passcode as fallback.
/// Locks again as soon as the app goes to the background.
@Observable
final class AppLock {
    static let enabledKey = "appLockEnabled"

    private(set) var isUnlocked = false
    private(set) var isAuthenticating = false
    /// True when the device has no passcode: the lock cannot protect anything.
    private(set) var isUnavailable = false
    private(set) var failed = false

    var isEnabled: Bool {
        get {
            #if DEBUG
            // Simulator screenshots / UI tests only: `-skipAppLock` as launch argument.
            if ProcessInfo.processInfo.arguments.contains("-skipAppLock") { return false }
            #endif
            return UserDefaults.standard.object(forKey: Self.enabledKey) as? Bool ?? true
        }
        set { UserDefaults.standard.set(newValue, forKey: Self.enabledKey) }
    }

    var biometryType: LABiometryType {
        let context = LAContext()
        _ = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
        return context.biometryType
    }

    func unlock() async {
        guard isEnabled else {
            isUnlocked = true
            return
        }
        guard !isAuthenticating else { return }
        let context = LAContext()
        var error: NSError?
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &error) else {
            // No passcode set (e.g. simulator): nothing to authenticate against.
            isUnavailable = true
            isUnlocked = true
            return
        }
        isAuthenticating = true
        defer { isAuthenticating = false }
        do {
            isUnlocked = try await context.evaluatePolicy(
                .deviceOwnerAuthentication,
                localizedReason: String(localized: "Unlock your journal")
            )
            failed = !isUnlocked
        } catch {
            failed = true
        }
    }

    func lock() {
        guard isEnabled else { return }
        isUnlocked = false
        failed = false
    }
}
