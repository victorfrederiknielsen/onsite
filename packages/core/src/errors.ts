import type { ErrorBody, ErrorCode } from "./contracts.ts";

/** The HTTP status of each error code. */
export const STATUS: Record<ErrorCode, number> = {
  bad_origin: 403,
  bad_request: 400,
  not_found: 404,
  busy: 409,
  not_running: 409,
  not_queued: 409,
  not_open: 409,
  moved: 409,
  not_newest: 409,
  out_of_scope: 403,
  too_large: 413,
  internal: 500,
};

/** An error with a code that the plugin answers as an ErrorBody. */
export class OnsiteError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = "OnsiteError";
    this.code = code;
  }
  get status(): number {
    return STATUS[this.code];
  }
  body(): ErrorBody {
    return { error: { code: this.code, message: this.message } };
  }
}
