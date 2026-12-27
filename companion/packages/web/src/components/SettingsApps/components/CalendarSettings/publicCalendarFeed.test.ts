import { describe, expect, it } from "vitest";
import {
  normalizePublicCalendarFeed,
  normalizePublicCalendarFilterKey,
  publicCalendarFeedStatus,
  publicCalendarRevisionConflict,
  PUBLIC_CALENDAR_FILTER_KEY_MAX_LENGTH,
} from "./publicCalendarFeed";

describe("public calendar feed settings", () => {
  it("normalizes a secure feed and optional patient filter key", () => {
    expect(
      normalizePublicCalendarFeed(
        "  https://calendar.example.org/public.ics?token=abc  ",
        "  patient-erika  "
      )
    ).toEqual({
      value: {
        url: "https://calendar.example.org/public.ics?token=abc",
        filterKey: "patient-erika",
      },
      error: null,
    });
  });

  it("requires a URL when validating a new or replacement connection", () => {
    expect(normalizePublicCalendarFeed("  ", "patient-erika").error).toContain(
      "ICS-Link"
    );
  });

  it("only permits HTTPS calendar links", () => {
    expect(
      normalizePublicCalendarFeed("http://calendar.example.org/feed.ics", "")
        .error
    ).toContain("HTTPS");
    expect(
      normalizePublicCalendarFeed("http://localhost:3000/feed.ics", "").error
    ).toContain("HTTPS");
  });

  it("rejects embedded basic-auth credentials and oversized keys", () => {
    expect(
      normalizePublicCalendarFeed(
        "https://user:password@calendar.example.org/feed.ics",
        ""
      ).error
    ).toContain("Benutzername");
    expect(
      normalizePublicCalendarFeed(
        "https://calendar.example.org/feed.ics",
        "x".repeat(PUBLIC_CALENDAR_FILTER_KEY_MAX_LENGTH + 1)
      ).error
    ).toContain("Filter-Key");
  });

  it("rejects IP targets and non-standard HTTPS ports", () => {
    expect(
      normalizePublicCalendarFeed("https://127.0.0.1/feed.ics", "").error
    ).toContain("IP-Adresse");
    expect(
      normalizePublicCalendarFeed(
        "https://calendar.example.org:8443/feed.ics",
        ""
      ).error
    ).toContain("443");
  });

  it("normalizes a standalone filter-key update", () => {
    expect(normalizePublicCalendarFilterKey("  patient-1  ")).toEqual({
      value: "patient-1",
      error: null,
    });
    expect(normalizePublicCalendarFilterKey("  ")).toEqual({
      value: null,
      error: null,
    });
    expect(normalizePublicCalendarFilterKey("patient erika").error).toContain(
      "nur Buchstaben"
    );
  });

  it("accepts only redacted, non-sensitive feed status fields", () => {
    expect(
      publicCalendarFeedStatus({
        configured: true,
        revision: "8c62ef87-67b4-4e6a-9f95-a28f0ab361b3",
        host: "calendar.example.org",
        filterKey: "patient-1",
        status: "ok",
        eventCount: 12,
        lastSyncedAt: "2026-08-15T17:00:00.000Z",
        url: "https://calendar.example.org/secret.ics?token=do-not-show",
      })
    ).toEqual({
      configured: true,
      revision: "8c62ef87-67b4-4e6a-9f95-a28f0ab361b3",
      host: "calendar.example.org",
      filterKey: "patient-1",
      status: "ok",
      eventCount: 12,
      lastSyncedAt: "2026-08-15T17:00:00.000Z",
    });

    expect(
      publicCalendarFeedStatus({
        configured: true,
        revision: "8c62ef87-67b4-4e6a-9f95-a28f0ab361b3",
        host: "calendar.example.org/secret.ics?token=leak",
        status: "ok",
        eventCount: 1,
        lastSyncedAt: null,
      })?.host
    ).toBeNull();

    expect(
      publicCalendarFeedStatus({
        configured: true,
        revision: null,
        host: "calendar.example.org",
        filterKey: null,
        status: "ok",
        eventCount: 1,
        lastSyncedAt: null,
      })
    ).toBeNull();

    expect(
      publicCalendarFeedStatus({
        configured: false,
        revision: "b02cdb8d-783a-475e-9fdb-4df20d5350d8",
        host: null,
        filterKey: null,
        status: "disabled",
        eventCount: 0,
        lastSyncedAt: null,
      })?.revision
    ).toBe("b02cdb8d-783a-475e-9fdb-4df20d5350d8");
  });

  it("detects a remote revision change only while a local draft is dirty", () => {
    const remoteStatus = publicCalendarFeedStatus({
      configured: true,
      revision: "b02cdb8d-783a-475e-9fdb-4df20d5350d8",
      host: "calendar.example.org",
      filterKey: "patient-1",
      status: "ok",
      eventCount: 2,
      lastSyncedAt: null,
    });

    expect(
      publicCalendarRevisionConflict(
        "8c62ef87-67b4-4e6a-9f95-a28f0ab361b3",
        remoteStatus,
        true
      )
    ).toBe(true);
    expect(
      publicCalendarRevisionConflict(
        "8c62ef87-67b4-4e6a-9f95-a28f0ab361b3",
        remoteStatus,
        false
      )
    ).toBe(false);
    expect(
      publicCalendarRevisionConflict(
        remoteStatus?.revision || null,
        remoteStatus,
        true
      )
    ).toBe(false);
  });
});
