import SwiftData
import SwiftUI

struct EntryDetailView: View {
    let entry: JournalEntry

    @Environment(\.modelContext) private var modelContext
    @Environment(\.dismiss) private var dismiss
    @State private var readAloud = ReadAloud()
    @State private var isEditing = false
    @State private var confirmDelete = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                HStack {
                    Label {
                        Text(entry.kind.title)
                    } icon: {
                        Image(systemName: entry.kind.systemImage)
                    }
                    .foregroundStyle(.tint)
                    Spacer()
                    if let mood = entry.mood.flatMap(Mood.init(rawValue:)) {
                        Label {
                            Text(mood.title)
                        } icon: {
                            Image(systemName: mood.systemImage)
                        }
                        .foregroundStyle(.secondary)
                    }
                }
                .font(.subheadline)

                Text(entry.createdAt, format: .dateTime.weekday(.wide).day().month(.wide).year().hour().minute())
                    .font(.footnote)
                    .foregroundStyle(.secondary)

                if !entry.title.isEmpty {
                    Text(entry.title)
                        .font(.title2.bold())
                }

                ForEach(entry.sortedAnswers) { answer in
                    AnswerView(answer: answer)
                }

                if !entry.body.isEmpty {
                    Text(entry.body)
                        .textSelection(.enabled)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding()
        }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItemGroup(placement: .primaryAction) {
                Button(readAloud.isSpeaking ? "Stop reading" : "Read aloud",
                       systemImage: readAloud.isSpeaking ? "stop.circle" : "speaker.wave.2") {
                    readAloud.toggle(entry.plainText)
                }
                Menu("More", systemImage: "ellipsis") {
                    Button("Edit", systemImage: "pencil") { isEditing = true }
                    ShareLink(item: entry.plainText) {
                        Label("Share as text", systemImage: "square.and.arrow.up")
                    }
                    Button("Delete", systemImage: "trash", role: .destructive) { confirmDelete = true }
                }
            }
        }
        .sheet(isPresented: $isEditing) {
            EntryEditorView(entry: entry)
        }
        .confirmationDialog("Delete this entry?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Delete", role: .destructive) {
                modelContext.delete(entry)
                dismiss()
            }
        }
        .onDisappear { readAloud.stop() }
    }
}

private struct AnswerView: View {
    let answer: PromptAnswer

    var body: some View {
        if let checked = answer.checked {
            Label {
                Text(answer.promptText)
            } icon: {
                Image(systemName: checked ? "checkmark.circle.fill" : "circle")
                    .foregroundStyle(checked ? AnyShapeStyle(.green) : AnyShapeStyle(.secondary))
            }
            .accessibilityValue(checked ? Text("Yes") : Text("No"))
        } else if !answer.text.isEmpty {
            VStack(alignment: .leading, spacing: 4) {
                Text(answer.promptText)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(.secondary)
                Text(answer.text)
                    .textSelection(.enabled)
            }
        }
    }
}

#Preview {
    NavigationStack {
        EntryDetailView(entry: PreviewData.sampleEntry)
    }
    .modelContainer(PreviewData.container)
}
