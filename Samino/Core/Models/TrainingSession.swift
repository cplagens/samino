import Foundation
import SwiftData

/// One completed exercise of a training programme (progress tracking).
@Model
final class TrainingSession {
    var trainingID: String = ""
    var exerciseID: String = ""
    var completedAt: Date = Date.now
    var note: String = ""

    init(trainingID: String, exerciseID: String, completedAt: Date = .now, note: String = "") {
        self.trainingID = trainingID
        self.exerciseID = exerciseID
        self.completedAt = completedAt
        self.note = note
    }
}
