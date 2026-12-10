import Foundation
import SwiftData

/// In-memory sample data for SwiftUI previews. Fictional content only.
enum PreviewData {
    static let container: ModelContainer = {
        // swiftlint:disable:next force_try
        let container = try! Persistence.makeContainer(inMemory: true)
        let context = container.mainContext
        context.insert(sampleEntry)
        context.insert(JournalEntry(createdAt: .now.addingTimeInterval(-86_400), title: "Walk in the park",
                                    body: "The sun was out and I took the long way home.", mood: 4))
        return container
    }()

    static let sampleEntry: JournalEntry = {
        let entry = JournalEntry(kind: .evening, body: "A calm evening.", mood: 4)
        let answer = PromptAnswer(promptID: "evening.wentWell", promptText: "What went well for me today?",
                                  order: 0, text: "I finished the presentation.")
        answer.entry = entry
        entry.refreshSearchText()
        return entry
    }()
}
