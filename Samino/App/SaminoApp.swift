import SwiftData
import SwiftUI

@main
struct SaminoApp: App {
    @State private var appLock = AppLock()
    private let container: ModelContainer

    init() {
        do {
            container = try Persistence.makeContainer()
        } catch {
            // Never reset the store on error: the user's diary must not be lost.
            fatalError("Could not open the journal store: \(error)")
        }
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(appLock)
        }
        .modelContainer(container)
    }
}
