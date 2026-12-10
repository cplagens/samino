import SwiftData
import SwiftUI

/// Create (`entry == nil`) or edit a free entry. Changes are only written on "Save".
struct EntryEditorView: View {
    let entry: JournalEntry?

    @Environment(\.modelContext) private var modelContext
    @Environment(\.dismiss) private var dismiss

    @State private var title = ""
    @State private var bodyText = ""
    @State private var createdAt = Date.now
    @State private var mood: Int?
    @FocusState private var bodyFocused: Bool

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Title (optional)", text: $title)
                    TextField("What is on your mind?", text: $bodyText, axis: .vertical)
                        .lineLimit(8...)
                        .focused($bodyFocused)
                }
                Section("How do I feel?") {
                    MoodPicker(mood: $mood)
                }
                Section {
                    DatePicker("Time", selection: $createdAt, in: ...Date.now.addingTimeInterval(60))
                }
            }
            .navigationTitle(entry == nil ? "New entry" : "Edit entry")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel", role: .cancel) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save", action: save)
                        .disabled(isEmpty)
                }
            }
            .onAppear(perform: load)
        }
    }

    private var isEmpty: Bool {
        title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && bodyText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && (entry?.answers ?? []).isEmpty
    }

    private func load() {
        guard let entry else {
            bodyFocused = true
            return
        }
        title = entry.title
        bodyText = entry.body
        createdAt = entry.createdAt
        mood = entry.mood
    }

    private func save() {
        let target = entry ?? {
            let new = JournalEntry()
            modelContext.insert(new)
            return new
        }()
        target.title = title.trimmingCharacters(in: .whitespacesAndNewlines)
        target.body = bodyText.trimmingCharacters(in: .whitespacesAndNewlines)
        target.createdAt = createdAt
        target.mood = mood
        target.updatedAt = .now
        target.refreshSearchText()
        dismiss()
    }
}

#Preview {
    EntryEditorView(entry: nil)
        .modelContainer(PreviewData.container)
}
