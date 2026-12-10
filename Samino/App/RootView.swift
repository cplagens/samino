import SwiftUI

/// Lock gate + privacy cover + tabs.
struct RootView: View {
    @Environment(AppLock.self) private var appLock
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        ZStack {
            if appLock.isUnlocked {
                MainTabView()
            } else {
                LockView()
            }
            // Hides the content in the app switcher snapshot.
            if scenePhase != .active {
                PrivacyCover()
            }
        }
        .onChange(of: scenePhase) { _, phase in
            switch phase {
            case .background: appLock.lock()
            case .active where !appLock.isUnlocked: Task { await appLock.unlock() }
            default: break
            }
        }
    }
}

struct MainTabView: View {
    var body: some View {
        TabView {
            Tab("Today", systemImage: "sun.horizon") {
                CheckInHomeView()
            }
            Tab("Journal", systemImage: "book") {
                JournalListView()
            }
            Tab("Trainings", systemImage: "figure.mind.and.body") {
                TrainingsView()
            }
            Tab("Settings", systemImage: "gearshape") {
                SettingsView()
            }
            Tab(role: .search) {
                SearchView()
            }
        }
    }
}

private struct LockView: View {
    @Environment(AppLock.self) private var appLock
    @State private var showHelp = false

    var body: some View {
        VStack(spacing: 24) {
            Spacer()
            Image(systemName: "lock.shield")
                .font(.system(size: 64))
                .foregroundStyle(.tint)
            Text("Samino")
                .font(.largeTitle.bold())
            Text("Safe Mind Notes")
                .foregroundStyle(.secondary)
            Spacer()
            Button {
                Task { await appLock.unlock() }
            } label: {
                Label("Unlock", systemImage: "faceid")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.large)
            .disabled(appLock.isAuthenticating)

            Button("Help in a crisis") { showHelp = true }
                .font(.footnote)
        }
        .padding(32)
        .sheet(isPresented: $showHelp) {
            NavigationStack { CrisisHelpView() }
        }
        .task { await appLock.unlock() }
    }
}

private struct PrivacyCover: View {
    var body: some View {
        ZStack {
            Rectangle().fill(.background)
            Image(systemName: "lock.shield")
                .font(.system(size: 56))
                .foregroundStyle(.tint)
        }
        .ignoresSafeArea()
    }
}
