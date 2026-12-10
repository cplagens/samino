import Foundation

/// One question of a check-in.
struct CheckInPrompt: Identifiable {
    enum Style: Hashable {
        /// Free text answer.
        case text
        /// Yes/no answer (basic safety needs).
        case yesNo
    }

    /// Stable id stored in `PromptAnswer.promptID` – never change an existing id.
    let id: String
    let text: LocalizedStringResource
    var style: Style = .text
}

/// A fixed set of prompts for the morning or evening check-in.
struct CheckInTemplate: Identifiable {
    let kind: EntryKind
    let intro: LocalizedStringResource
    let sections: [Section]

    struct Section: Identifiable {
        let id: String
        let title: LocalizedStringResource
        let prompts: [CheckInPrompt]
    }

    var id: String { kind.rawValue }
    var allPrompts: [CheckInPrompt] { sections.flatMap(\.prompts) }

    static let morning = CheckInTemplate(
        kind: .morning,
        intro: "Start the day with a moment for yourself.",
        sections: [
            Section(id: "outlook", title: "Today", prompts: [
                CheckInPrompt(id: "morning.lookForward", text: "What can I look forward to today?"),
                CheckInPrompt(id: "morning.grateful", text: "What can I be grateful for?"),
            ]),
            Section(id: "safety", title: "I am safe", prompts: [
                CheckInPrompt(id: "safety.food", text: "Do I have enough to eat?", style: .yesNo),
                CheckInPrompt(id: "safety.place", text: "Am I safe where I am?", style: .yesNo),
                CheckInPrompt(id: "safety.sleep", text: "Do I have a place to sleep?", style: .yesNo),
                CheckInPrompt(id: "safety.pain", text: "Am I free of pain?", style: .yesNo),
            ]),
        ]
    )

    static let evening = CheckInTemplate(
        kind: .evening,
        intro: "Look back on what went well today.",
        sections: [
            Section(id: "success", title: "What went well", prompts: [
                CheckInPrompt(id: "evening.wentWell", text: "What went well for me today?"),
                CheckInPrompt(id: "evening.proud", text: "I can be proud of myself because…"),
                CheckInPrompt(id: "evening.didWell", text: "This is something I did really well:"),
                CheckInPrompt(id: "evening.great", text: "I did a great job at…"),
            ]),
        ]
    )

    static let all: [CheckInTemplate] = [.morning, .evening]
}
