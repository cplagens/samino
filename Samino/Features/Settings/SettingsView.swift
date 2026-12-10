import LocalAuthentication
import SwiftUI

struct SettingsView: View {
    @Environment(AppLock.self) private var appLock
    @State private var lockEnabled = true

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Toggle(isOn: $lockEnabled) {
                        Label(lockTitle, systemImage: lockIcon)
                    }
                    .onChange(of: lockEnabled) { _, newValue in
                        appLock.isEnabled = newValue
                    }
                } header: {
                    Text("Privacy")
                } footer: {
                    if appLock.isUnavailable {
                        Text("Set a device passcode to protect your journal.")
                    } else {
                        Text("Samino locks itself as soon as you leave the app.")
                    }
                }

                Section {
                    NavigationLink {
                        CrisisHelpView()
                    } label: {
                        Label("Help in a crisis", systemImage: "phone.badge.waveform")
                    }
                }

                Section("About") {
                    LabeledContent("Version", value: Bundle.main.versionString)
                    Text("Your entries stay on this device. No account, no tracking, no ads.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
            }
            .navigationTitle("Settings")
            .onAppear { lockEnabled = appLock.isEnabled }
        }
    }

    private var lockTitle: LocalizedStringResource {
        switch appLock.biometryType {
        case .faceID: "Lock with Face ID"
        case .touchID: "Lock with Touch ID"
        case .opticID: "Lock with Optic ID"
        default: "Lock with passcode"
        }
    }

    private var lockIcon: String {
        switch appLock.biometryType {
        case .faceID: "faceid"
        case .touchID: "touchid"
        case .opticID: "opticid"
        default: "lock"
        }
    }
}

extension Bundle {
    var versionString: String {
        let version = infoDictionary?["CFBundleShortVersionString"] as? String ?? "?"
        let build = infoDictionary?["CFBundleVersion"] as? String ?? "?"
        return "\(version) (\(build))"
    }
}

#Preview {
    SettingsView()
        .environment(AppLock())
}
