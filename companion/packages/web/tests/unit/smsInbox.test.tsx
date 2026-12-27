import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { normalizeSmsInbox } from "../../src/components/SettingsApps/components/DeviceDiagnostics/smsInbox";
import { normalizeSmsInbox as normalizeDeviceSms } from "../../../../../deviceapp/src/lib/smsInbox";
import { remoteDeviceDiagnostics } from "../../src/components/SettingsApps/components/DeviceDiagnostics/deviceDiagnostics";
import SmsInbox from "../../src/components/SettingsApps/components/DeviceDiagnostics/SmsInboxPanel";

const fixture = { status: "available", checkedAt: "2026-11-16T12:00:00Z", total: 1,
  messages: [{ id: "a".repeat(64), sender: "PENNY MOBIL", text: "Code: 123456 <script>alert(1)</script>", receivedAt: "2026-11-16T11:59:00Z" }] };
it("preserves the SMS contract across diagnostics and rejects malformed messages", () => {
  expect(normalizeSmsInbox(fixture)).toEqual(normalizeDeviceSms(fixture));
  expect(remoteDeviceDiagnostics({ network: { sms: fixture } }).network.sms).toEqual(normalizeSmsInbox(fixture));
  expect(normalizeSmsInbox({ ...fixture, messages: [{ id: 1 }, ...fixture.messages, ...fixture.messages] })?.messages).toHaveLength(1);
  expect(normalizeSmsInbox({})).toBeNull();
});
it("renders activation SMS as escaped text with an offline explanation", () => {
  const html = renderToStaticMarkup(<SmsInbox value={normalizeSmsInbox(fixture)} online={false} />);
  expect(html).toContain("PENNY MOBIL"); expect(html).toContain("123456");
  expect(html).not.toContain("<script>"); expect(html).toContain("Gerät offline");
  expect(html).toContain("zuletzt übertragener Stand");
});
it("keeps stored SMS visible during query errors and explains unsupported devices", () => {
  const html = renderToStaticMarkup(<SmsInbox value={normalizeSmsInbox({ ...fixture, status: "error" })} online />);
  expect(html).toContain("123456"); expect(html).toContain("gerade nicht abgefragt");
  expect(renderToStaticMarkup(<SmsInbox online />)).toContain("noch nicht verfügbar");
});
