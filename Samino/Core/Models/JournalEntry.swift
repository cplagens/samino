import Foundation
import SwiftData

/// What kind of entry this is. Stored as a raw string so `#Predicate` can filter on it.
enum EntryKind: String, Codable, CaseIterable, Identifiable {
    case free
    case morning
    case evening
    case training

    var id: String { rawValue }

    var title: LocalizedStringResource {
        switch self {
        case .free: "Note"
        case .morning: "Morning check-in"
        case .evening: "Evening check-in"
        case .training: "Training"
        }
    }

    var systemImage: String {
        switch self {
        case .free: "square.and.pencil"
        case .morning: "sunrise"
        case .evening: "moon.stars"
        case .training: "figure.mind.and.body"
        }
    }
}

/// One journal entry: free text, a check-in (with prompt answers) or a training note.
/// Every property has a default value so the schema stays CloudKit-compatible.
@Model
final class JournalEntry {
    var id: UUID = UUID()
    /// The timestamp shown to the user; editable (an entry can be written for an earlier moment).
    var createdAt: Date = Date.now
    var updatedAt: Date = Date.now
    var kindRaw: String = EntryKind.free.rawValue
    var title: String = ""
    var body: String = ""
    /// 1 (very low) … 5 (very good), nil = not given.
    var mood: Int?
    var isFavorite: Bool = false
    /// Denormalised, lower-cased text of title, body and answers – the field search runs on.
    var searchText: String = ""

    @Relationship(deleteRule: .cascade, inverse: \PromptAnswer.entry)
    var answers: [PromptAnswer]? = []

    @Relationship(deleteRule: .cascade, inverse: \Attachment.entry)
    var attachments: [Attachment]? = []

    init(kind: EntryKind = .free, createdAt: Date = .now, title: String = "", body: String = "", mood: Int? = nil) {
        self.kindRaw = kind.rawValue
        self.createdAt = createdAt
        self.updatedAt = createdAt
        self.title = title
        self.body = body
        self.mood = mood
        refreshSearchText()
    }

    var kind: EntryKind {
        get { EntryKind(rawValue: kindRaw) ?? .free }
        set { kindRaw = newValue.rawValue }
    }

    var sortedAnswers: [PromptAnswer] {
        (answers ?? []).sorted { $0.order < $1.order }
    }

    /// Call after every change to title, body or answers.
    func refreshSearchText() {
        let parts = [title, body] + sortedAnswers.map(\.text)
        searchText = parts.filter { !$0.isEmpty }.joined(separator: "\n").lowercased()
    }

    /// Plain text for read-aloud and export.
    var plainText: String {
        var lines: [String] = []
        if !title.isEmpty { lines.append(title) }
        for answer in sortedAnswers {
            if let checked = answer.checked {
                lines.append("\(answer.promptText): \(checked ? String(localized: "Yes") : String(localized: "No"))")
            } else if !answer.text.isEmpty {
                lines.append("\(answer.promptText)\n\(answer.text)")
            }
        }
        if !body.isEmpty { lines.append(body) }
        return lines.joined(separator: "\n\n")
    }
}
