import * as Y from "yjs";
import { fromBase64, toBase64 } from "lib0/buffer";
import { ObservableV2 } from "lib0/observable";

export type DocumentSyncReply = {
  update: string;
  vector: string;
  epoch: number;
  collaborative: boolean;
  revision: number;
};
export type DocumentSyncRequest = {
  update: string;
  vector: string;
  epoch: number;
};
type Events = {
  status: (event: { status: string }) => void;
  synced: (event: { state: boolean }) => void;
  unsyncedChanges: (event: { number: number }) => void;
  authenticationFailed: (event: { reason: string }) => void;
  close: () => void;
};

/** A single HTTP save queue; editing never depends on a WebSocket handshake. */
export class HttpDocumentProvider extends ObservableV2<Events> {
  synced = true;
  status = "connected";
  private version = 0;
  private savedVersion = 0;
  private serverVector: Uint8Array;
  private timer?: ReturnType<typeof setTimeout>;
  private poll?: ReturnType<typeof setInterval>;
  private inFlight?: Promise<void>;
  private closing = false;
  private blocked = false;

  constructor(
    private options: {
      doc: Y.Doc;
      state: string;
      epoch: number;
      send: (request: DocumentSyncRequest) => Promise<DocumentSyncReply>;
      onRefresh: () => void;
      debounceMs?: number;
      pollMs?: number;
    },
  ) {
    super();
    Y.applyUpdate(options.doc, fromBase64(options.state), this);
    this.serverVector = Y.encodeStateVector(options.doc);
    options.doc.on("update", this.changed);
    this.poll = setInterval(() => {
      void this.flush().catch(() => {});
    }, options.pollMs ?? 5000);
  }

  get hasUnsyncedChanges() {
    return this.version > this.savedVersion;
  }

  private changed = (_update: Uint8Array, origin: unknown) => {
    if (origin === this || this.closing) return;
    this.version++;
    this.emit("unsyncedChanges", [{ number: 1 }]);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      void this.flush().catch(() => {});
    }, this.options.debounceMs ?? 400);
  };

  flush(): Promise<void> {
    if (this.inFlight) return this.inFlight;
    if (this.blocked)
      return Promise.reject(
        new Error("原稿版本已变更，请重新载入后检查暂存改动。"),
      );
    clearTimeout(this.timer);
    this.inFlight = this.synchronize().finally(() => {
      this.inFlight = undefined;
    });
    return this.inFlight;
  }

  private async synchronize() {
    try {
      do {
        const version = this.version;
        const doc = this.options.doc;
        const reply = await this.options.send({
          epoch: this.options.epoch,
          update: toBase64(Y.encodeStateAsUpdate(doc, this.serverVector)),
          vector: toBase64(Y.encodeStateVector(doc)),
        });
        if (reply.epoch !== this.options.epoch) {
          this.blocked = true;
          if (!this.hasUnsyncedChanges && !this.closing)
            this.options.onRefresh();
          throw new Error("原稿版本已变更，请重新载入后检查暂存改动。");
        }
        Y.applyUpdate(doc, fromBase64(reply.update), this);
        this.serverVector = fromBase64(reply.vector);
        this.savedVersion = version;
        this.status = "connected";
        this.synced = true;
        this.emit("status", [{ status: this.status }]);
        this.emit("synced", [{ state: true }]);
        this.emit("unsyncedChanges", [
          { number: Number(this.hasUnsyncedChanges) },
        ]);
        if (reply.collaborative && !this.hasUnsyncedChanges && !this.closing)
          this.options.onRefresh();
      } while (this.hasUnsyncedChanges);
    } catch (cause) {
      if ((cause as { code?: string }).code === "EPOCH") {
        this.blocked = true;
        if (!this.hasUnsyncedChanges && !this.closing) this.options.onRefresh();
      }
      this.status = "disconnected";
      this.synced = false;
      this.emit("status", [{ status: this.status }]);
      this.emit("authenticationFailed", [
        { reason: (cause as Error).message || "云端保存失败，请重试" },
      ]);
      throw cause;
    }
  }

  async close() {
    this.closing = true;
    clearTimeout(this.timer);
    clearInterval(this.poll);
    this.options.doc.off("update", this.changed);
    try {
      if (this.inFlight) await this.inFlight;
      if (this.hasUnsyncedChanges && !this.blocked) await this.flush();
    } catch {
      // The session retains a recovery copy until the server acknowledges it.
    }
    this.destroy();
  }
}
