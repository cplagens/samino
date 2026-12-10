import Foundation
import SwiftData

/// The answer to one prompt of a check-in or training exercise.
@Model
final class PromptAnswer {
    /// Stable id of the prompt (see `CheckInTemplate`), never shown to the user.
    var promptID: String = ""
    /// The prompt as it was shown when answering (localised, kept so old entries stay readable
    /// if a template changes later).
    var promptText: String = ""
    var order: Int = 0
    var text: String = ""
    /// For yes/no prompts (safety needs); nil for free-text prompts.
    var checked: Bool?
    var entry: JournalEntry?

    init(promptID: String, promptText: String, order: Int, text: String = "", checked: Bool? = nil) {
        self.promptID = promptID
        self.promptText = promptText
        self.order = order
        self.text = text
        self.checked = checked
    }
}
