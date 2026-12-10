import SwiftData
import SwiftUI

/// "Today" tab: morning and evening check-in, with a hint which one fits the time of day.
struct CheckInHomeView: View {
    @State private var activeTemplate: CheckInTemplate?

    var body: some View {
        NavigationStack {
            List {
                Section {
                    ForEach(CheckInTemplate.all) { template in
                        Button {
                            activeTemplate = template
                        } label: {
                            CheckInCard(template: template, isSuggested: template.kind == suggestedKind)
                        }
                        .buttonStyle(.plain)
                    }
                }
                Section {
                    NavigationLink {
                        CrisisHelpView()
                    } label: {
                        Label("Help in a crisis", systemImage: "phone.badge.waveform")
                    }
                }
            }
            .navigationTitle("Today")
            .sheet(item: $activeTemplate) { template in
                CheckInFlowView(template: template)
            }
        }
    }

    private var suggestedKind: EntryKind {
        Calendar.current.component(.hour, from: .now) < 15 ? .morning : .evening
    }
}

private struct CheckInCard: View {
    let template: CheckInTemplate
    let isSuggested: Bool

    var body: some View {
        HStack(spacing: 16) {
            Image(systemName: template.kind.systemImage)
                .font(.title)
                .foregroundStyle(.tint)
                .frame(width: 44)
            VStack(alignment: .leading, spacing: 4) {
                Text(template.kind.title)
                    .font(.headline)
                Text(template.intro)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
            Spacer()
            if isSuggested {
                Text("Now")
                    .font(.caption.bold())
                    .padding(.horizontal, 8)
                    .padding(.vertical, 4)
                    .background(.tint.opacity(0.15), in: .capsule)
            }
        }
        .padding(.vertical, 8)
        .contentShape(.rect)
    }
}

#Preview {
    CheckInHomeView()
        .modelContainer(PreviewData.container)
}
