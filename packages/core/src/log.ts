// The log: .onsite/log.jsonl, one LogEvent per line, appended and fsynced.
// A torn last line (a crash mid-append) is dropped at open.

import { closeSync, fsyncSync, ftruncateSync, mkdirSync, openSync, readFileSync, statSync, writeSync } from "node:fs";
import path from "node:path";
import type { LogEvent, LogPayloads, LogType } from "./contracts.ts";
import { OnsiteError } from "./errors.ts";

export interface Opened {
  log: Log;
  /** The events in the file, in order. */
  events: LogEvent[];
  /** True when the log file did not exist before. */
  fresh: boolean;
}

// A record over every LogType, so a new event type that is not listed here fails the type check.
const TYPE_LIST: Record<LogType, true> = {
  asked: true,
  step: true,
  wrote: true,
  noted: true,
  tuned: true,
  took: true,
  failed: true,
  changing: true,
  changed: true,
  shown: true,
  comment: true,
  resolved: true,
  looked: true,
};
const TYPES: ReadonlySet<string> = new Set(Object.keys(TYPE_LIST));

function isEvent(v: unknown): v is LogEvent {
  if (typeof v !== "object" || v === null) return false;
  const e = v as Record<string, unknown>;
  return (
    typeof e.seq === "number" &&
    typeof e.at === "string" &&
    typeof e.type === "string" &&
    TYPES.has(e.type) &&
    typeof e.payload === "object" &&
    e.payload !== null
  );
}

/** An open log file. Appends are synchronous, so the order of events is the order of calls. */
export class Log {
  private fd: number;
  private size: number;
  private seq: number;
  private readonly now: () => Date;

  private constructor(fd: number, size: number, seq: number, now: () => Date) {
    this.fd = fd;
    this.size = size;
    this.seq = seq;
    this.now = now;
  }

  /**
   * Opens the log at file, making its folder. It reads every event. A last
   * line with no newline, or one that is not a valid event, is a torn
   * append: it is dropped and cut from the file. A bad line in the middle
   * is skipped with a warning.
   */
  static open(file: string, now: () => Date = () => new Date()): Opened {
    mkdirSync(path.dirname(file), { recursive: true });
    let text = "";
    let fresh = false;
    try {
      text = readFileSync(file, "utf8");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      fresh = true;
    }
    const events: LogEvent[] = [];
    let good = 0; // Bytes up to the end of the last good line.
    let pos = 0;
    const lines = text.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!;
      const last = i === lines.length - 1;
      const bytes = Buffer.byteLength(line, "utf8") + (last ? 0 : 1);
      if (last) break; // The text after the last newline: "" or a torn line.
      pos += bytes;
      let ev: unknown;
      try {
        ev = JSON.parse(line);
      } catch {
        ev = undefined;
      }
      if (isEvent(ev)) {
        events.push(ev);
        good = pos;
      } else if (line.trim() !== "") {
        const tail = lines.slice(i + 1).every((l) => l.trim() === "");
        if (tail) break; // A bad last line: torn.
        console.warn(`Onsite: skipped a bad line in ${file} (line ${i + 1}).`);
        good = pos;
      } else {
        good = pos;
      }
    }
    const fd = openSync(file, "a+");
    const size = statSync(file).size;
    if (size !== good) {
      ftruncateSync(fd, good);
      fsyncSync(fd);
    }
    const seq = events.length > 0 ? events[events.length - 1]!.seq : 0;
    return { log: new Log(fd, good, seq, now), events, fresh };
  }

  /** Appends one event and fsyncs. It throws when the disk refuses; the file then holds no part of the event. */
  append<T extends LogType>(type: T, payload: LogPayloads[T]): LogEvent {
    if (this.fd < 0) throw new OnsiteError("internal", "the log is closed");
    const event = { seq: this.seq + 1, at: this.now().toISOString(), type, payload } as LogEvent;
    const buf = Buffer.from(`${JSON.stringify(event)}\n`, "utf8");
    try {
      let off = 0;
      while (off < buf.length) off += writeSync(this.fd, buf, off, buf.length - off);
      fsyncSync(this.fd);
    } catch (e) {
      try {
        ftruncateSync(this.fd, this.size);
      } catch {
        // The next open drops the torn line.
      }
      throw new OnsiteError("internal", `Onsite could not write its log: ${(e as Error).message}`);
    }
    this.size += buf.length;
    this.seq = event.seq;
    return event;
  }

  close(): void {
    if (this.fd < 0) return;
    closeSync(this.fd);
    this.fd = -1;
  }
}
