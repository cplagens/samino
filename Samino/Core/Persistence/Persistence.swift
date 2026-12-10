import Foundation
import SwiftData

/// Schema version 1. Every model change gets a new `VersionedSchema` and a migration stage –
/// never a destructive reset (these are people's diaries).
nonisolated enum SaminoSchemaV1: VersionedSchema {
    static let versionIdentifier = Schema.Version(1, 0, 0)
    static var models: [any PersistentModel.Type] {
        [JournalEntry.self, PromptAnswer.self, Attachment.self, TrainingSession.self]
    }
}

nonisolated enum SaminoMigrationPlan: SchemaMigrationPlan {
    static var schemas: [any VersionedSchema.Type] { [SaminoSchemaV1.self] }
    static var stages: [MigrationStage] { [] }
}

enum Persistence {
    /// The on-disk store lives in a directory with `FileProtectionType.complete`:
    /// unreadable while the device is locked.
    static func makeContainer(inMemory: Bool = false) throws -> ModelContainer {
        let schema = Schema(versionedSchema: SaminoSchemaV1.self)
        let configuration: ModelConfiguration
        if inMemory {
            configuration = ModelConfiguration(schema: schema, isStoredInMemoryOnly: true)
        } else {
            let url = try AppDirectories.store().appending(path: "Samino.store")
            configuration = ModelConfiguration(schema: schema, url: url, cloudKitDatabase: .none)
        }
        return try ModelContainer(for: schema, migrationPlan: SaminoMigrationPlan.self, configurations: configuration)
    }
}

/// App-private directories with complete file protection.
nonisolated enum AppDirectories {
    static func store() throws -> URL { try protectedDirectory("Store") }
    static func media() throws -> URL { try protectedDirectory("Media") }

    private static func protectedDirectory(_ name: String) throws -> URL {
        let url = URL.applicationSupportDirectory.appending(path: name, directoryHint: .isDirectory)
        let fm = FileManager.default
        let attributes: [FileAttributeKey: Any] = [.protectionKey: FileProtectionType.complete]
        if !fm.fileExists(atPath: url.path) {
            try fm.createDirectory(at: url, withIntermediateDirectories: true, attributes: attributes)
        }
        try fm.setAttributes(attributes, ofItemAtPath: url.path)
        return url
    }
}
