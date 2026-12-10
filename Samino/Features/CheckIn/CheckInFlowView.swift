import SwiftData
import SwiftUI

/// Fills in one check-in and stores it as a `JournalEntry` with one `PromptAnswer` per prompt.
struct CheckInFlowView: View {
    let template: CheckInTemplate

    @Environment(\.modelContext) private var modelContext
    @Environment(\.dismiss) private var dismiss

    @State private var texts: [String: String] = [:]
    @State private var checks: [String: Bool] = [:]
    @State private var mood: Int?
    @State private var note = ""

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text(template.intro)
                        .foregroundStyle(.secondary)
                }
                ForEach(template.sections) { section in
                    Section {
                        ForEach(section.prompts) { prompt in
                            promptRow(prompt)
                        }
                    } header: {
                        Text(section.title)
                    }
                }
                Section("How do I feel?") {
                    MoodPicker(mood: $mood)
                }
                Section("Anything else?") {
                    TextField("Note", text: $note, axis: .vertical)
                        .lineLimit(3...)
                }
            }
            .navigationTitle(Text(template.kind.title))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel", role: .cancel) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save", action: save)
                        .disabled(!hasContent)
                }
            }
        }
    }

    @ViewBuilder
    private func promptRow(_ prompt: CheckInPrompt) -> some View {
        switch prompt.style {
        case .text:
            VStack(alignment: .leading, spacing: 6) {
                Text(prompt.text)
                    .font(.subheadline.weight(.medium))
                TextField("Your answer", text: binding(for: prompt.id), axis: .vertical)
                    .lineLimit(2...)
            }
            .padding(.vertical, 4)
        case .yesNo:
            Toggle(isOn: checkBinding(for: prompt.id)) {
                Text(prompt.text)
            }
        }
    }

    private var hasContent: Bool {
        texts.values.contains { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
            || !checks.isEmpty || mood != nil
            || !note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    private func binding(for id: String) -> Binding<String> {
        Binding { texts[id, default: ""] } set: { texts[id] = $0 }
    }

    private func checkBinding(for id: String) -> Binding<Bool> {
        Binding { checks[id, default: false] } set: { checks[id] = $0 }
    }

    private func save() {
        let entry = JournalEntry(kind: template.kind, body: note.trimmingCharacters(in: .whitespacesAndNewlines), mood: mood)
        modelContext.insert(entry)
        for (index, prompt) in template.allPrompts.enumerated() {
            let answer = PromptAnswer(
                promptID: prompt.id,
                promptText: String(localized: prompt.text),
                order: index,
                text: prompt.style == .text ? texts[prompt.id, default: ""].trimmingCharacters(in: .whitespacesAndNewlines) : "",
                checked: prompt.style == .yesNo ? checks[prompt.id, default: false] : nil
            )
            answer.entry = entry
            modelContext.insert(answer)
        }
        entry.refreshSearchText()
        dismiss()
    }
}

/// Five-step mood selector; tapping the selected mood again clears it.
struct MoodPicker: View {
    @Binding var mood: Int?

    var body: some View {
        HStack {
            ForEach(Mood.allCases) { option in
                Button {
                    mood = mood == option.rawValue ? nil : option.rawValue
                } label: {
                    Image(systemName: option.systemImage)
                        .font(.title2)
                        .frame(maxWidth: .infinity, minHeight: 44)
                        .foregroundStyle(mood == option.rawValue ? AnyShapeStyle(.tint) : AnyShapeStyle(.secondary))
                }
                .buttonStyle(.plain)
                .accessibilityLabel(Text(option.title))
                .accessibilityAddTraits(mood == option.rawValue ? .isSelected : [])
            }
        }
    }
}

#Preview {
    CheckInFlowView(template: .morning)
        .modelContainer(PreviewData.container)
}
