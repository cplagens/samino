import SwiftUI

/// Always reachable, also from the lock screen of the app. Samino is not a medical product and
/// does not replace professional help – this screen says so and points to real help.
struct CrisisHelpView: View {
    private struct Hotline: Identifiable {
        let id: String
        let name: LocalizedStringResource
        let detail: LocalizedStringResource
        let number: String
    }

    // Germany. Further countries follow with localisation (see docs/ROADMAP.md).
    private let hotlines: [Hotline] = [
        Hotline(id: "112", name: "Emergency", detail: "Acute danger to life", number: "112"),
        Hotline(id: "ts1", name: "TelefonSeelsorge", detail: "Free, anonymous, 24/7", number: "0800 111 0 111"),
        Hotline(id: "ts2", name: "TelefonSeelsorge", detail: "Free, anonymous, 24/7", number: "0800 111 0 222"),
        Hotline(id: "ts3", name: "TelefonSeelsorge", detail: "Free, anonymous, 24/7", number: "116 123"),
        Hotline(id: "nk", name: "Nummer gegen Kummer", detail: "For children and young people", number: "116 111"),
    ]

    var body: some View {
        List {
            Section {
                Text("If you are in danger or thinking about hurting yourself, please reach out now. You are not alone.")
            }
            Section("Germany") {
                ForEach(hotlines) { hotline in
                    if let url = URL(string: "tel:\(hotline.number.filter(\.isNumber))") {
                        Link(destination: url) {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(hotline.name).font(.headline)
                                    Text(hotline.detail)
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                Spacer()
                                Label(hotline.number, systemImage: "phone.fill")
                                    .labelStyle(.titleAndIcon)
                            }
                        }
                    }
                }
            }
            Section {
                Text("Samino is a journal, not a medical product. It does not replace therapy or medical advice.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
        }
        .navigationTitle("Help in a crisis")
    }
}

#Preview {
    NavigationStack { CrisisHelpView() }
}
