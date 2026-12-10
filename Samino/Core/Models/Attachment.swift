import Foundation
import SwiftData

enum AttachmentKind: String, Codable {
    case image
    case audio
}

/// A file that belongs to an entry. The bytes live in the protected media directory
/// (`AppDirectories.media`), the database only stores the file name.
@Model
final class Attachment {
    var id: UUID = UUID()
    var kindRaw: String = AttachmentKind.image.rawValue
    var fileName: String = ""
    var createdAt: Date = Date.now
    var entry: JournalEntry?

    init(kind: AttachmentKind, fileName: String) {
        self.kindRaw = kind.rawValue
        self.fileName = fileName
    }

    var kind: AttachmentKind { AttachmentKind(rawValue: kindRaw) ?? .image }
}
