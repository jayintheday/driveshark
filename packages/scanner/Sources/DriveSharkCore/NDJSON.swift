// NDJSON.swift — the wire.
//
// docs/scanner-contract.md, "The wire":
//
//   stdout is strict NDJSON. One JSON object per line, newline-delimited, no
//   framing header, no pretty-printing, no blank lines, no banner. Every line
//   carries v: 1 and t.
//
//   stderr is human text. It is for a person reading a terminal or a crash log.
//   It is never parsed and never merged into stdout.
//
// The strictness is the point: a non-JSON line on stdout is a protocol
// violation and a test asserts on it. The failure this prevents is the one
// every subprocess protocol eventually meets — a stray print, a runtime
// warning, a dyld message — arriving mid-stream and being handled by a parser
// that has learned to skip what it does not understand. A parser that skips
// garbage will one day skip a real message.
//
// So: nothing in this package writes to stdout except through `NDJSON`, and
// everything a human is meant to read goes through `Log` to stderr. That
// includes the developer subcommands, whose prose output would otherwise be
// exactly the stray banner the rule exists to forbid.

import Foundation

/// A JSON value with ORDERED object keys.
///
/// Ordered because the output should be byte-stable across runs: a diff of two
/// captured streams, or a golden-file test over one, is worth more than the few
/// nanoseconds a dictionary would save. Foundation's JSONSerialization makes no
/// ordering promise.
public enum JSONValue {
    case string(String)
    case int(Int)
    case int64(Int64)
    case uint64(UInt64)
    case double(Double)
    case bool(Bool)
    case null
    case array([JSONValue])
    case object([(String, JSONValue)])

    /// Appends this value's encoding to `out`.
    public func encode(into out: inout [UInt8]) {
        switch self {
        case .string(let s):
            JSONValue.encodeString(s, into: &out)
        case .int(let i):
            out.append(contentsOf: Array(String(i).utf8))
        case .int64(let i):
            out.append(contentsOf: Array(String(i).utf8))
        case .uint64(let u):
            out.append(contentsOf: Array(String(u).utf8))
        case .double(let d):
            // Infinity and NaN have no JSON spelling. Emitting one produces a
            // line the far side cannot parse, which under the strict-stdout
            // rule aborts the scan — so a bad number degrades to null and says
            // so on stderr rather than taking the run down.
            if d.isFinite {
                out.append(contentsOf: Array(JSONValue.formatDouble(d).utf8))
            } else {
                out.append(contentsOf: Array("null".utf8))
                Log.warn("non-finite number replaced with null on the wire")
            }
        case .bool(let b):
            out.append(contentsOf: Array((b ? "true" : "false").utf8))
        case .null:
            out.append(contentsOf: Array("null".utf8))
        case .array(let items):
            out.append(UInt8(ascii: "["))
            for (i, item) in items.enumerated() {
                if i > 0 { out.append(UInt8(ascii: ",")) }
                item.encode(into: &out)
            }
            out.append(UInt8(ascii: "]"))
        case .object(let pairs):
            out.append(UInt8(ascii: "{"))
            for (i, pair) in pairs.enumerated() {
                if i > 0 { out.append(UInt8(ascii: ",")) }
                JSONValue.encodeString(pair.0, into: &out)
                out.append(UInt8(ascii: ":"))
                pair.1.encode(into: &out)
            }
            out.append(UInt8(ascii: "}"))
        }
    }

    static func formatDouble(_ d: Double) -> String {
        // Fixed notation with a bounded fraction: no exponent forms to trip a
        // strict reader, no 17-digit tails, and stable between runs.
        var s = String(format: "%.6f", d)
        // Trim the padding zeros, but never the digit before the point.
        if s.contains(".") {
            while s.hasSuffix("0") { s.removeLast() }
            if s.hasSuffix(".") { s.removeLast() }
        }
        return s.isEmpty ? "0" : s
    }

    static func encodeString(_ s: String, into out: inout [UInt8]) {
        out.append(UInt8(ascii: "\""))
        for byte in s.utf8 {
            switch byte {
            case UInt8(ascii: "\""): out.append(contentsOf: Array("\\\"".utf8))
            case UInt8(ascii: "\\"): out.append(contentsOf: Array("\\\\".utf8))
            case 0x08: out.append(contentsOf: Array("\\b".utf8))
            case 0x09: out.append(contentsOf: Array("\\t".utf8))
            case 0x0A: out.append(contentsOf: Array("\\n".utf8))
            case 0x0C: out.append(contentsOf: Array("\\f".utf8))
            case 0x0D: out.append(contentsOf: Array("\\r".utf8))
            case 0x00...0x1F:
                // Any other control byte, spelled out. A raw newline inside a
                // string would split one message into two lines, which is the
                // single worst thing that can happen to a newline-framed
                // protocol.
                out.append(contentsOf: Array(String(format: "\\u%04x", Int(byte)).utf8))
            default:
                out.append(byte)
            }
        }
        out.append(UInt8(ascii: "\""))
    }
}

// One lock so a line is written whole. The M0 subcommands are single-threaded,
// but Phase 2's walker is not, and an interleaved write is a protocol violation
// that would appear as a parse error on the far side with no local symptom.
private let streamLock = NSLock()

/// Everything this process says on stdout.
public enum NDJSON {
    /// Emit one message. `v` and `t` are prepended here rather than by callers,
    /// so no message can be written without them.
    public static func emit(_ type: String, _ fields: [(String, JSONValue)] = []) {
        var pairs: [(String, JSONValue)] = [
            ("v", .int(Wire.PROTOCOL_VERSION)),
            ("t", .string(type)),
        ]
        pairs.append(contentsOf: fields)

        var line: [UInt8] = []
        line.reserveCapacity(256)
        JSONValue.object(pairs).encode(into: &line)
        line.append(UInt8(ascii: "\n"))

        // The 1 MB framing guard is the reader's rule, so the writer must never
        // put the reader in the position of enforcing it. If a message somehow
        // grows past the limit, the honest move is to say so in a message that
        // fits rather than to emit a line that will be refused.
        if line.count > Wire.MAX_LINE_BYTES {
            Log.error("refusing to emit a \(line.count)-byte '\(type)' line; the framing guard is \(Wire.MAX_LINE_BYTES) bytes")
            var replacement: [UInt8] = []
            JSONValue.object([
                ("v", .int(Wire.PROTOCOL_VERSION)),
                ("t", .string(Wire.MSG_ERROR)),
                ("code", .string("lineTooLong")),
                ("message", .string("a '\(type)' message exceeded the \(Wire.MAX_LINE_BYTES)-byte line guard and was dropped")),
            ]).encode(into: &replacement)
            replacement.append(UInt8(ascii: "\n"))
            writeAll(replacement, to: STDOUT_FILENO)
            return
        }

        writeAll(line, to: STDOUT_FILENO)
    }

    // MARK: - The contract's message types

    /// The first line of every invocation, before the filesystem is touched.
    ///
    /// This is the packaging-regression detector and the highest-value message
    /// in the protocol. `binary` is the ABSOLUTE PATH OF THE EXECUTABLE THAT IS
    /// ACTUALLY RUNNING — when a build ships a stale scanner, or the app
    /// resolves to a development binary that was never in the bundle, this line
    /// says so in the first few milliseconds, instead of the symptom arriving an
    /// hour later as wrong numbers on a chart.
    public static func hello(binary: String, pid: Int32, cloneMapping: Bool, fullDiskAccess: String) {
        emit(Wire.MSG_HELLO, [
            ("protocolVersion", .int(Wire.PROTOCOL_VERSION)),
            ("binary", .string(binary)),
            ("pid", .int(Int(pid))),
            ("capabilities", .object([
                ("cloneMapping", .bool(cloneMapping)),
                ("fullDiskAccess", .string(fullDiskAccess)),
            ])),
        ])
    }

    /// The container-level truth the whole reconciliation rests on.
    /// `containerUsed` is capacity in use by VOLUMES, not any single volume's
    /// used figure (FILESYSTEM-SEMANTICS.md §1).
    public static func volume(
        root: String,
        container: String,
        containerUsed: Int64,
        free: Int64,
        freePurgeable: Int64,
        source: String
    ) {
        emit(Wire.MSG_VOLUME, [
            ("root", .string(root)),
            ("container", .string(container)),
            ("containerUsed", .int64(containerUsed)),
            ("free", .int64(free)),
            ("freePurgeable", .int64(freePurgeable)),
            ("source", .string(source)),
        ])
    }

    /// A counter, never a tree. Throttled to at most 10 Hz by the caller.
    public static func progress(entries: Int, dirs: Int, bytes: Int64, denied: Int, elapsedMs: Int64) {
        emit(Wire.MSG_PROGRESS, [
            ("entries", .int(entries)),
            ("dirs", .int(dirs)),
            ("bytes", .int64(bytes)),
            ("denied", .int(denied)),
            ("elapsedMs", .int64(elapsedMs)),
        ])
    }

    /// Per-top-level-directory subtotals: a preview of the outcome so the UI can
    /// fill in during the scan. Not a data source — the chart is drawn from the
    /// snapshot.
    public static func top(_ tops: [(name: String, bytes: Int64)]) {
        emit(Wire.MSG_TOP, [
            ("tops", .array(tops.map { .object([("name", .string($0.name)), ("bytes", .int64($0.bytes))]) })),
        ])
    }

    /// Aggregated, never one line per occurrence. A scan without Full Disk
    /// Access produces tens of thousands of EPERMs; one line each would dwarf
    /// the real protocol and bury the one warning that mattered.
    public static func warn(code: String, count: Int, sample: String) {
        emit(Wire.MSG_WARN, [
            ("code", .string(code)),
            ("count", .int(count)),
            ("sample", .string(clamp(sample))),
        ])
    }

    /// The final line of a successful scan. The scanner self-measures its own
    /// exit criteria: walkMs and serializeMs are separated because they fail for
    /// different reasons and are fixed by different work.
    public static func done(
        snapshot: String,
        nodeCount: Int,
        attributedBytes: Int64,
        hiddenBytes: Int64,
        peakRssBytes: Int64,
        walkMs: Int64,
        serializeMs: Int64
    ) {
        emit(Wire.MSG_DONE, [
            ("snapshot", .string(snapshot)),
            ("nodeCount", .int(nodeCount)),
            ("attributedBytes", .int64(attributedBytes)),
            ("hiddenBytes", .int64(hiddenBytes)),
            ("peakRssBytes", .int64(peakRssBytes)),
            ("walkMs", .int64(walkMs)),
            ("serializeMs", .int64(serializeMs)),
        ])
    }

    /// The last line after a SIGTERM; the process then exits 130.
    ///
    /// The frozen contract says this message's exact payload fields are settled
    /// in Phase 1. These are the M0 shape and are reported as a proposal, not
    /// treated as decided.
    public static func cancelled(entries: Int, elapsedMs: Int64) {
        emit(Wire.MSG_CANCELLED, [
            ("entries", .int(entries)),
            ("elapsedMs", .int64(elapsedMs)),
        ])
    }

    /// A failure the scanner cannot continue past; the process then exits 1.
    /// Carries a stable machine-readable code and a human message. As with
    /// `cancelled`, the exact fields are a Phase 1 proposal.
    public static func error(code: String, message: String) {
        emit(Wire.MSG_ERROR, [
            ("code", .string(code)),
            ("message", .string(clamp(message))),
        ])
    }

    /// A sample path or message is bounded before it reaches the encoder, so a
    /// pathological name cannot be what pushes a line over the framing guard.
    private static func clamp(_ s: String, limit: Int = 1024) -> String {
        guard s.utf8.count > limit else { return s }
        return String(s.prefix(limit)) + "..."
    }
}

/// Everything this process says to a person. Never parsed, never merged into
/// stdout.
public enum Log {
    public static func note(_ message: String) { line(message) }
    public static func warn(_ message: String) { line("WARN  " + message) }
    public static func error(_ message: String) { line("ERROR: " + message) }

    /// Prose for the developer subcommands. Same destination as everything else
    /// a human reads, for the same reason.
    public static func line(_ message: String) {
        var bytes = Array(message.utf8)
        bytes.append(UInt8(ascii: "\n"))
        writeAll(bytes, to: STDERR_FILENO)
    }
}

/// write(2) does not promise to write everything in one call, and a short write
/// on a pipe is ordinary once the reader is slow — which for this process means
/// an Electron app that has not drained its buffer yet. A protocol line that is
/// half-written is worse than one that is missing.
private func writeAll(_ bytes: [UInt8], to fd: Int32) {
    streamLock.lock()
    defer { streamLock.unlock() }
    bytes.withUnsafeBufferPointer { buffer in
        guard var pointer = buffer.baseAddress else { return }
        var remaining = buffer.count
        while remaining > 0 {
            let written = write(fd, pointer, remaining)
            if written > 0 {
                pointer += written
                remaining -= written
                continue
            }
            if written < 0 && errno == EINTR { continue }
            // EPIPE means the parent is gone. There is nowhere left to report
            // that, and looping would spin.
            return
        }
    }
}
