import Foundation

/// A guided programme made of short exercises. Content is bundled with the app (no network).
struct Training: Identifiable, Hashable {
    let id: String
    let title: LocalizedStringResource
    let summary: LocalizedStringResource
    let systemImage: String
    let exercises: [Exercise]

    struct Exercise: Identifiable {
        /// Stable id stored in `TrainingSession.exerciseID`.
        let id: String
        let title: LocalizedStringResource
        let instructions: LocalizedStringResource
        let minutes: Int
    }

    // Identity is the id (LocalizedStringResource is not Hashable).
    static func == (lhs: Training, rhs: Training) -> Bool { lhs.id == rhs.id }
    func hash(into hasher: inout Hasher) { hasher.combine(id) }
}

enum TrainingCatalog {
    static let safety = Training(
        id: "safety",
        title: "Feeling safe",
        summary: "Exercises that help your body and mind notice: right now I am safe.",
        systemImage: "shield.lefthalf.filled",
        exercises: [
            .init(id: "safety.grounding54321", title: "5-4-3-2-1 grounding",
                  instructions: "Name 5 things you see, 4 you can touch, 3 you hear, 2 you smell and 1 you taste.",
                  minutes: 5),
            .init(id: "safety.safePlace", title: "My safe place",
                  instructions: "Imagine a place where you feel completely safe. Describe it in as much detail as you can.",
                  minutes: 10),
            .init(id: "safety.basicNeeds", title: "Basic needs check",
                  instructions: "Go through food, shelter, sleep and pain. Write down what is already taken care of today.",
                  minutes: 5),
        ]
    )

    static let resilience = Training(
        id: "resilience",
        title: "Resilience",
        summary: "Strengthen what helps you cope with difficult times.",
        systemImage: "leaf",
        exercises: [
            .init(id: "resilience.threeGoodThings", title: "Three good things",
                  instructions: "Write down three things that went well today and why they happened.",
                  minutes: 5),
            .init(id: "resilience.strengths", title: "My strengths",
                  instructions: "Remember a difficult situation you got through. Which of your strengths helped you?",
                  minutes: 10),
            .init(id: "resilience.boxBreathing", title: "Box breathing",
                  instructions: "Breathe in for 4 seconds, hold for 4, breathe out for 4, hold for 4. Repeat for a few minutes.",
                  minutes: 3),
        ]
    )

    static let all: [Training] = [safety, resilience]
}
