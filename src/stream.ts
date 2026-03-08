import TypedEventEmitter, { EventMap } from "typed-emitter";

export class Stream<EM extends EventMap> {
  controller: AbortController;
  isEnded = false;
  private pendingRejectors: { [key: string]: (reason: any) => void } = {};

  constructor(public emitter: TypedEventEmitter<EM>) {
    this.controller = new AbortController();
    const ownEmitter = this.emitter as TypedEventEmitter<{ end: () => void; error: (reason?: any) => void }>;
    ownEmitter.on("end", () => {
      this.isEnded = true;
    });
    ownEmitter.on("error", () => {
      this.isEnded = true;
    });
  }
  on<K extends keyof EM>(event: K, listener: EM[K] | undefined) {
    if (listener) {
      this.emitter.on(event, listener);
    }
    return this;
  }
  off<K extends keyof EM>(event: K, listener: EM[K]) {
    this.emitter.off(event, listener);
    return this;
  }
  once<K extends keyof EM>(event: K, listener: EM[K] | undefined) {
    if (listener) {
      this.emitter.once(event, listener);
    }
    return this;
  }
  cancel() {
    this.controller.abort();
    for (const reject of Object.values(this.pendingRejectors)) {
      reject("Stream cancelled");
    }
  }
  waitFor<K extends keyof EM>(event: K): Promise<Parameters<EM[K]>> {
    const promise = new Promise<any>((resolve, reject) => {
      const handler: EM[K] = ((...args: any[]) => {
        resolve(args as any);
        delete this.pendingRejectors[event as string];
      }) as any;
      const errorHandler: EM["error"] = ((reason?: any) => {
        reject(reason);
        delete this.pendingRejectors[event as string];
      }) as any;
      this.emitter.once(event, handler);
      this.emitter.once("error", errorHandler);
      this.pendingRejectors[event as string] = reject;
    });
    return promise;
  }
  async finish(): Promise<Parameters<EM["end"]>[0]> {
    if (this.isEnded) {
      return;
    }
    const [data] = await this.waitFor("end");
    return data;
  }
  done() {
    return this.finish();
  }
}

export const createStream = <T extends TypedEventEmitter<any>>(emitter: T) => {
  return new Stream<T extends TypedEventEmitter<infer EM> ? EM : {}>(emitter);
};
