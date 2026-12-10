import SwiftData
import SwiftUI

/// All entries, newest first, grouped by day.
struct JournalListView: View {
    @Query(sort: \JournalEntry.createdAt, order: .reverse) private var entries: [JournalEntry]
    @Environment(\.modelContext) private var modelContext
    @State private var isCreating = false

    var body: some View {
        NavigationStack {
            Group {
                if entries.isEmpty {
                    ContentUnavailableView {
                        Label("No entries yet", systemImage: "book.closed")
                    } description: {
                        Text("Write your first note or start a check-in.")
                    } actions: {
                        Button("New entry") { isCreating = true }
                            .buttonStyle(.borderedProminent)
                    }
                } else {
                    List {
                        ForEach(groupedByDay, id: \.day) { group in
                            Section {
                                ForEach(group.entries) { entry in
                                    NavigationLink(value: entry) {
                                        EntryRow(entry: entry)
                                    }
                                }
                                .onDelete { offsets in
                                    offsets.map { group.entries[$0] }.forEach(modelContext.delete)
                                }
                            } header: {
                                Text(group.day, format: .dateTime.weekday(.wide).day().month(.wide).year())
                            }
                        }
                    }
                }
            }
            .navigationTitle("Journal")
            .navigationDestination(for: JournalEntry.self) { entry in
                EntryDetailView(entry: entry)
            }
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Button("New entry", systemImage: "square.and.pencil") { isCreating = true }
                }
            }
            .sheet(isPresented: $isCreating) {
                EntryEditorView(entry: nil)
            }
        }
    }

    private var groupedByDay: [(day: Date, entries: [JournalEntry])] {
        let calendar = Calendar.current
        let groups = Dictionary(grouping: entries) { calendar.startOfDay(for: $0.createdAt) }
        return groups.keys.sorted(by: >).map { ($0, groups[$0] ?? []) }
    }
}

struct EntryRow: View {
    let entry: JournalEntry

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: entry.kind.systemImage)
                .foregroundStyle(.tint)
                .frame(width: 24)
            VStack(alignment: .leading, spacing: 4) {
                HStack {
                    Text(headline)
                        .font(.headline)
                        .lineLimit(1)
                    Spacer()
                    Text(entry.createdAt, format: .dateTime.hour().minute())
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                if !preview.isEmpty {
                    Text(preview)
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .lineLimit(2)
                }
            }
            if let mood = entry.mood.flatMap(Mood.init(rawValue:)) {
                Image(systemName: mood.systemImage)
                    .foregroundStyle(.secondary)
                    .accessibilityLabel(Text(mood.title))
            }
        }
    }

    private var headline: String {
        entry.title.isEmpty ? String(localized: entry.kind.title) : entry.title
    }

    private var preview: String {
        if !entry.body.isEmpty { return entry.body }
        return entry.sortedAnswers.first { !$0.text.isEmpty }?.text ?? ""
    }
}

#Preview {
    JournalListView()
        .modelContainer(PreviewData.container)
}
