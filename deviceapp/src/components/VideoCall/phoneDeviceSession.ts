import type { Device } from "@twilio/voice-sdk";

/** Owns one registration, including concurrent startup and expired-token recovery. */
export class PhoneDeviceSession {
  private device: Device | null = null;
  private pending: Promise<Device> | null = null;
  private registering = false;
  private disposed = false;
  private refreshAt = 0;

  constructor(
    private readonly fetchToken: () => Promise<{ token: string; expiresInSeconds: number }>,
    private readonly createDevice: (token: string) => Device | Promise<Device>,
    private readonly now: () => number = Date.now,
  ) {}

  get(): Promise<Device> {
    if (this.disposed) return Promise.reject(new Error("Phone session closed"));
    if (this.pending) return this.pending;
    const pending = this.ensure();
    this.pending = pending;
    void pending.finally(() => {
      if (this.pending === pending) this.pending = null;
    }).catch(() => undefined);
    return pending;
  }

  private async ensure(): Promise<Device> {
    if (!this.device || this.now() >= this.refreshAt) {
      const token = await this.fetchToken();
      if (this.disposed) throw new Error("Phone session closed");
      if (this.device) {
        this.device.updateToken(token.token);
      } else {
        const device = await this.createDevice(token.token);
        // The session may have ended while the browser loaded the SDK.
        if (this.disposed) {
          device.destroy();
          throw new Error("Phone session closed");
        }
        this.device = device;
        this.device.on("tokenWillExpire", () => {
          this.refreshAt = 0;
          void this.get().catch(() => undefined);
        });
      }
      this.refreshAt = this.now() + Math.max(1, token.expiresInSeconds - 60) * 1000;
    }
    const device = this.device;
    // Registration is only needed for receiving. Its failure must not block
    // outgoing calls. The owner retries get() periodically and when online.
    if (device.state === "unregistered" && !this.registering) {
      this.registering = true;
      void device.register().catch(() => undefined).finally(() => {
        this.registering = false;
      });
    }
    return device;
  }

  dispose() {
    this.disposed = true;
    const device = this.device;
    this.device = null;
    device?.destroy();
  }
}
