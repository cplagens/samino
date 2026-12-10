import SwiftData
import SwiftUI

/// Full-text search over title, body and check-in answers (`JournalEntry.searchText`).
struct SearchView: View {
    @State private var query = ""
    @State private var kind: EntryKind?

    var body: some View {
        NavigationStack {
            SearchResults(query: query, kind: kind)
                .navigationTitle("Search")
                .navigationDestination(for: JournalEntry.self) { entry in
                    EntryDetailView(entry: entry)
                }
                .toolbar {
                    ToolbarItem(placement: .primaryAction) {
                        Menu("Filter", systemImage: kind == nil
                             ? "line.3.horizontal.decrease.circle"
                             : "line.3.horizontal.decrease.circle.fill") {
                            Picker("Kind", selection: $kind) {
                                Text("All").tag(EntryKind?.none)
                                ForEach(EntryKind.allCases) { kind in
                                    Text(kind.title).tag(EntryKind?.some(kind))
                                }
                            }
                        }
                    }
                }
        }
        .searchable(text: $query, prompt: Text("Search entries"))
    }
}

private struct SearchResults: View {
    @Query private var entries: [JournalEntry]
    private let isIdle: Bool

    init(query: String, kind: EntryKind?) {
        let needle = query.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        isIdle = needle.isEmpty && kind == nil
        _entries = Query(filter: SearchResultsPredicate.make(needle: needle, kindRaw: kind?.rawValue),
                         sort: \JournalEntry.createdAt, order: .reverse)
    }

    var body: some View {
        if isIdle {
            ContentUnavailableView("Search your journal", systemImage: "magnifyingglass",
                                   description: Text("Find words in notes and check-in answers."))
        } else if entries.isEmpty {
            ContentUnavailableView.search
        } else {
            List(entries) { entry in
                NavigationLink(value: entry) {
                    EntryRow(entry: entry)
                }
            }
        }
    }
}

/// Filter for search: kind (optional) and text in `searchText` (optional).
enum SearchResultsPredicate {
    static func make(needle: String, kindRaw: String?) -> Predicate<JournalEntry> {
        let matchAllKinds = kindRaw == nil
        let kindValue = kindRaw ?? ""
        let matchAllText = needle.isEmpty
        return #Predicate<JournalEntry> { entry in
            (matchAllKinds || entry.kindRaw == kindValue)
                && (matchAllText || entry.searchText.localizedStandardContains(needle))
        }
    }
}
