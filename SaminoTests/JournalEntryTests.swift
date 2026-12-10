import Foundation
import SwiftData
import Testing
@testable import Samino

@MainActor
struct JournalEntryTests {
    @Test func searchTextContainsTitleBodyAndAnswers() {
        let entry = JournalEntry(title: "Sunday", body: "Long Walk")
        let answer = PromptAnswer(promptID: "evening.wentWell", promptText: "What went well?", order: 0, text: "Called my Sister")
        entry.answers = [answer]
        entry.refreshSearchText()
        #expect(entry.searchText.contains("sunday"))
        #expect(entry.searchText.contains("long walk"))
        #expect(entry.searchText.contains("called my sister"))
    }

    @Test func unknownKindFallsBackToFree() {
        let entry = JournalEntry()
        entry.kindRaw = "somethingNew"
        #expect(entry.kind == .free)
    }

    @Test func searchFindsAnswerTextInStore() throws {
        let container = try Persistence.makeContainer(inMemory: true)
        let context = container.mainContext
        let hit = JournalEntry(kind: .evening)
        context.insert(hit)
        let answer = PromptAnswer(promptID: "evening.proud", promptText: "Proud", order: 0, text: "Finished the marathon")
        answer.entry = hit
        hit.refreshSearchText()
        context.insert(JournalEntry(body: "Rainy day"))
        try context.save()

        let predicate = SearchResultsPredicate.make(needle: "marathon", kindRaw: nil)
        let results = try context.fetch(FetchDescriptor(predicate: predicate))
        #expect(results.map(\.id) == [hit.id])

        let wrongKind = SearchResultsPredicate.make(needle: "marathon", kindRaw: EntryKind.morning.rawValue)
        #expect(try context.fetch(FetchDescriptor(predicate: wrongKind)).isEmpty)
    }
}

struct CheckInTemplateTests {
    @Test func promptIDsAreUnique() {
        let ids = CheckInTemplate.all.flatMap(\.allPrompts).map(\.id)
        #expect(Set(ids).count == ids.count)
    }

    @Test func morningContainsSafetyNeedsAsYesNo() {
        let safety = CheckInTemplate.morning.allPrompts.filter { $0.id.hasPrefix("safety.") }
        #expect(safety.count == 4)
        #expect(safety.allSatisfy { $0.style == .yesNo })
    }

    @Test func trainingExerciseIDsAreUnique() {
        let ids = TrainingCatalog.all.flatMap(\.exercises).map(\.id)
        #expect(Set(ids).count == ids.count)
    }
}
