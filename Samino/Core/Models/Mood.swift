import Foundation

/// The five-step mood scale stored in `JournalEntry.mood`.
enum Mood: Int, CaseIterable, Identifiable {
    case veryLow = 1, low, okay, good, veryGood

    var id: Int { rawValue }

    var title: LocalizedStringResource {
        switch self {
        case .veryLow: "Very low"
        case .low: "Low"
        case .okay: "Okay"
        case .good: "Good"
        case .veryGood: "Very good"
        }
    }

    var systemImage: String {
        switch self {
        case .veryLow: "cloud.heavyrain"
        case .low: "cloud.drizzle"
        case .okay: "cloud.sun"
        case .good: "sun.max"
        case .veryGood: "sparkles"
        }
    }
}
