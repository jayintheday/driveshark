// Cancellation.swift — SIGTERM, and the flag the whole walk watches.
//
// docs/scanner-contract.md: "SIGTERM sets an atomic flag, which is checked
// between getattrlistbulk batches (each at most 256 KB). Cancellation is
// therefore bounded by the time of one batch rather than by the size of the
// volume, and it never interrupts a syscall mid-flight or leaves the arena
// half-updated."
//
// The process-wide flag is a `sig_atomic_t` global rather than anything nicer,
// and that is forced rather than lazy. A signal handler runs on whatever thread
// the kernel picks, at whatever instruction it was executing, and almost nothing
// is legal inside one: not malloc, not a lock, not a Swift runtime call that
// might allocate. Writing a `sig_atomic_t` is one of the few things POSIX
// actually promises is safe there. `Atomic` from the Synchronization module
// would be the modern answer and needs macOS 15; the floor here is 14.
//
// WHY A TOKEN OBJECT AND NOT JUST THE GLOBAL. A global is the right shape for a
// signal and the wrong shape for a test suite: Swift Testing runs tests in
// parallel, so one test resetting the flag silently un-cancels another test that
// had just set it. That is not a hypothetical — it is how the first version of
// this file failed, with a cancellation test that walked the entire fixture and
// reported success. A walk therefore holds a TOKEN, defaulting to the shared one
// the signal handler writes; a test hands it a private token and is isolated.

import Foundation

/// Set from a signal handler, read everywhere else. `nonisolated(unsafe)`
/// because Swift 6 cannot reason about a variable whose whole contract is that
/// it is written from outside the language's model.
nonisolated(unsafe) private var signalCancellationFlag: sig_atomic_t = 0

/// Async-signal-safe: one store, nothing else. In particular no logging — a
/// `print` here would be a deadlock waiting for the right moment.
private func receiveTerminationSignal(_ signalNumber: Int32) {
    signalCancellationFlag = 1
}

/// One scan's cancellation state.
public final class CancellationToken: @unchecked Sendable {
    /// The token the signal handler writes. Every real scan uses this one.
    public static let shared = CancellationToken(backedBySignalFlag: true)

    private let backedBySignalFlag: Bool
    private var localFlag: sig_atomic_t = 0

    /// A private token, for tests and for anything that wants to cancel one walk
    /// without cancelling the process.
    public init() {
        self.backedBySignalFlag = false
    }

    private init(backedBySignalFlag: Bool) {
        self.backedBySignalFlag = backedBySignalFlag
    }

    /// Checked between batches, so the cost is once per 256 KB of directory
    /// entries rather than once per entry.
    public var isRequested: Bool {
        backedBySignalFlag ? signalCancellationFlag != 0 : localFlag != 0
    }

    public func request() {
        if backedBySignalFlag {
            signalCancellationFlag = 1
        } else {
            localFlag = 1
        }
    }

    public func reset() {
        if backedBySignalFlag {
            signalCancellationFlag = 0
        } else {
            localFlag = 0
        }
    }
}

public enum Cancellation {
    /// SIGTERM is what the contract names and what the app sends. SIGINT is
    /// handled too because a developer pressing Ctrl-C in a terminal means
    /// exactly the same thing, and the exit code is 130 either way — "the user
    /// stopped this", which is what a script, a shell and a log reader all take
    /// from it.
    public static func installHandlers() {
        signal(SIGTERM, receiveTerminationSignal)
        signal(SIGINT, receiveTerminationSignal)
    }
}
