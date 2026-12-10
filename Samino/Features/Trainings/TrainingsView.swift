import SwiftData
import SwiftUI

struct TrainingsView: View {
    var body: some View {
        NavigationStack {
            List(TrainingCatalog.all) { training in
                NavigationLink(value: training) {
                    Label {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(training.title).font(.headline)
                            Text(training.summary)
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                        }
                    } icon: {
                        Image(systemName: training.systemImage)
                            .foregroundStyle(.tint)
                    }
                    .padding(.vertical, 4)
                }
            }
            .navigationTitle("Trainings")
            .navigationDestination(for: Training.self) { training in
                TrainingDetailView(training: training)
            }
        }
    }
}

struct TrainingDetailView: View {
    let training: Training

    @Environment(\.modelContext) private var modelContext
    @Query private var sessions: [TrainingSession]

    init(training: Training) {
        self.training = training
        let id = training.id
        _sessions = Query(filter: #Predicate<TrainingSession> { $0.trainingID == id })
    }

    var body: some View {
        List {
            Section {
                Text(training.summary)
            }
            Section("Exercises") {
                ForEach(training.exercises) { exercise in
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Text(exercise.title).font(.headline)
                            Spacer()
                            Text("\(exercise.minutes) min")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        Text(exercise.instructions)
                            .font(.subheadline)
                        HStack {
                            let count = sessions.count { $0.exerciseID == exercise.id }
                            if count > 0 {
                                Text("Done \(count)×")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            Spacer()
                            Button("Done", systemImage: "checkmark") {
                                modelContext.insert(TrainingSession(trainingID: training.id, exerciseID: exercise.id))
                            }
                            .buttonStyle(.bordered)
                        }
                    }
                    .padding(.vertical, 4)
                }
            }
        }
        .navigationTitle(Text(training.title))
    }
}

#Preview {
    TrainingsView()
        .modelContainer(PreviewData.container)
}
