/// <reference types="node" />

import assert from "node:assert/strict";
import test from "node:test";
import {
  deviceSettingsFromSnapshot,
  officialWarningsFromResponse,
  pairedDeviceIdentityFromResponse,
} from "./deviceSettingsApi";

test("synchronized menu artwork can switch back without changing order or visibility", () => {
  const items = [{ appId: "call", enabled: true }, { appId: "radio", enabled: false }];
  for (const iconStyle of ["familiar", "standard", undefined, "future-style"]) {
    const result = deviceSettingsFromSnapshot({
      weather: { location: null },
      mainMenu: { items, iconStyle },
    });
    assert.equal(result?.mainMenu?.iconStyle, iconStyle === "familiar" ? "familiar" : "standard");
    assert.deepEqual(result?.mainMenu?.items.slice(0, 2), items);
  }
});

test("extracts the patient identity from a paired-device response", () => {
  assert.deepEqual(
    pairedDeviceIdentityFromResponse({
      id: "device-record-1",
      deviceId: "hardware-1",
      organization: "organization-1",
      patient: "patient-1",
      settings: { weather: { location: null } },
    }),
    {
      id: "device-record-1",
      deviceId: "hardware-1",
      organizationId: "organization-1",
      patientId: "patient-1",
    }
  );
});

test("accepts a paired device without an assigned patient", () => {
  assert.deepEqual(
    pairedDeviceIdentityFromResponse({
      id: "device-record-1",
      deviceId: "hardware-1",
      organization: "organization-1",
      patient: null,
    }),
    {
      id: "device-record-1",
      deviceId: "hardware-1",
      organizationId: "organization-1",
      patientId: null,
    }
  );
});

test("rejects malformed paired-device identities", () => {
  assert.equal(pairedDeviceIdentityFromResponse(null), null);
  assert.deepEqual(
    pairedDeviceIdentityFromResponse({
      id: "device-record-1",
      deviceId: "hardware-1",
      organization: "organization-1",
      patient: 123,
    }),
    null
  );
});

test("accepts synchronized media and call settings snapshots", () => {
  const snapshot = {
    weather: { location: "Leipzig" },
    clock: { timeZone: " Europe/Berlin " },
    spotify: {
      playlists: [
        { playlistId: "37i9dQZF1DXaIrEwuQ3hyy", name: "Spotify Mix" },
      ],
    },
    youtube: {
      playlists: [{ playlistId: "PL1234567890", name: "YouTube Videos" }],
    },
    call: {
      contacts: [{ id: "user-1", kind: "memo", name: "Anna" }],
    },
  };

  assert.deepEqual(deviceSettingsFromSnapshot(snapshot), {
    ...snapshot,
    clock: { timeZone: "Europe/Berlin" },
    dailyRoutines: { entries: [] },
    calendar: { entries: [] },
  });
});

test("normalizes safe calendar entries from synchronized settings", () => {
  assert.deepEqual(
    deviceSettingsFromSnapshot({
      weather: { location: null },
      calendar: {
        entries: [
          {
            id: "AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA",
            title: "  Kontrolltermin  ",
            startAt: "2026-08-15T08:00:00Z",
            location: "  Praxis  ",
            color: "#57a5ff",
            reminderMinutesBefore: 15,
          },
          {
            id: "not-a-uuid",
            title: "Ungültiger Termin",
            startAt: "2026-08-15T09:00:00.000Z",
            reminderMinutesBefore: null,
          },
        ],
      },
    }),
    {
      weather: { location: null },
      dailyRoutines: { entries: [] },
      calendar: {
        entries: [
          {
            id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
            title: "Kontrolltermin",
            startAt: "2026-08-15T08:00:00.000Z",
            location: "Praxis",
            color: "#57A5FF",
            reminderMinutesBefore: 15,
          },
        ],
      },
    }
  );
});

test("normalizes synchronized home screen settings", () => {
  assert.deepEqual(
    deviceSettingsFromSnapshot({
      weather: { location: "Leipzig" },
      homeScreen: {
        showWeather: false,
        showNextCalendarEntry: true,
        announcement: {
          title: "  Besuch am Nachmittag  ",
          body: "  Anna kommt um 15 Uhr vorbei.  ",
        },
        photoPresentation: {
          photoIds: ["65A63CFDC48687AA35B8A980", "65a63cfdc48687aa35b8a981"],
          textIds: ["65A63CFDC48687AA35B8A982"],
          startedAt: "2026-08-31T12:00:00Z",
          expiresAt: "2026-08-31T14:00:00Z",
        },
      },
      homeScreenTexts: {
        entries: [
          {
            id: "65A63CFDC48687AA35B8A982",
            text: "  Anna kommt um 15 Uhr.  ",
            backgroundColor: "#174ea6",
            textColor: "#ffffff",
          },
        ],
      },
    }),
    {
      weather: { location: "Leipzig" },
      homeScreen: {
        showWeather: false,
        showNextCalendarEntry: true,
        announcement: {
          title: "Besuch am Nachmittag",
          body: "Anna kommt um 15 Uhr vorbei.",
        },
        photoPresentation: {
          photoIds: ["65a63cfdc48687aa35b8a980", "65a63cfdc48687aa35b8a981"],
          textIds: ["65a63cfdc48687aa35b8a982"],
          startedAt: "2026-08-31T12:00:00.000Z",
          expiresAt: "2026-08-31T14:00:00.000Z",
        },
      },
      homeScreenTexts: {
        entries: [
          {
            id: "65a63cfdc48687aa35b8a982",
            text: "Anna kommt um 15 Uhr.",
            backgroundColor: "#174EA6",
            textColor: "#FFFFFF",
          },
        ],
      },
      dailyRoutines: { entries: [] },
      calendar: { entries: [] },
    }
  );
});

test("normalizes synchronized photo gallery slideshow settings", () => {
  assert.deepEqual(
    deviceSettingsFromSnapshot({
      weather: { location: "Leipzig" },
      photoGallery: { autoPlay: true, slideDurationSeconds: 12 },
    }),
    {
      weather: { location: "Leipzig" },
      photoGallery: { autoPlay: true, slideDurationSeconds: 12 },
      dailyRoutines: { entries: [] },
      calendar: { entries: [] },
    }
  );
  assert.equal(
    deviceSettingsFromSnapshot({
      weather: { location: "Leipzig" },
      photoGallery: { autoPlay: true, slideDurationSeconds: 2 },
    }),
    null
  );
});

test("normalizes movement coach speech settings", () => {
  assert.deepEqual(
    deviceSettingsFromSnapshot({
      weather: { location: "Leipzig" },
      movementCoach: {
        speechEnabled: true,
        speechModel: "tts-1-hd",
        speechVoice: "nova",
        speakingSpeed: 0.75,
      },
    }),
    {
      weather: { location: "Leipzig" },
      movementCoach: {
        backgroundBeatEnabled: true,
        successSoundEnabled: true,
        speechEnabled: true,
        speechModel: "tts-1-hd",
        speechVoice: "nova",
        speakingSpeed: 0.75,
      },
      dailyRoutines: { entries: [] },
      calendar: { entries: [] },
    }
  );
});

test("normalizes synchronized controller bindings and fills new controls", () => {
  assert.deepEqual(
    deviceSettingsFromSnapshot({
      weather: { location: "Leipzig" },
      controller: {
        enabled: true,
        bindings: {
          topLeft: "none",
          topRight: "back",
          rotateClockwise: "previous",
          rotateCounterClockwise: "next",
        },
      },
    }),
    {
      weather: { location: "Leipzig" },
      controller: {
        enabled: true,
        bindings: {
          topLeft: "none",
          topRight: "back",
          rotateClockwise: "previous",
          rotateCounterClockwise: "next",
          knobPress: "back",
        },
      },
      dailyRoutines: { entries: [] },
      calendar: { entries: [] },
    }
  );
});

test("normalizes synchronized card activation settings", () => {
  assert.deepEqual(
    deviceSettingsFromSnapshot({
      weather: { location: "Leipzig" },
      deviceUi: { cardActivation: "selectThenOpen", reduceMotion: true },
    }),
    {
      weather: { location: "Leipzig" },
      deviceUi: { addressMode: "formal", cardActivation: "selectThenOpen", reduceMotion: true, swipeGestures: true, buttonSounds: true },
      dailyRoutines: { entries: [] },
      calendar: { entries: [] },
    }
  );
  assert.deepEqual(
    deviceSettingsFromSnapshot({
      weather: { location: "Leipzig" },
      deviceUi: { cardActivation: "unsupported" },
    })?.deviceUi,
    { addressMode: "formal", cardActivation: "direct", reduceMotion: false, swipeGestures: true, buttonSounds: true }
  );
});

test("defaults older device UI settings and supports disabling reduced motion again", () => {
  for (const reduceMotion of [undefined, false, "true", 1]) {
    assert.deepEqual(
      deviceSettingsFromSnapshot({
        weather: { location: null },
        deviceUi: { cardActivation: "doubleTap", reduceMotion },
      })?.deviceUi,
      { addressMode: "formal", cardActivation: "doubleTap", reduceMotion: false, swipeGestures: true, buttonSounds: true },
    );
  }
});

test("normalizes the optional voice-chat button setting", () => {
  assert.deepEqual(
    deviceSettingsFromSnapshot({
      weather: { location: "Leipzig" },
      voiceAssistant: {
        showButton: true,
        voice: "marin",
        realtimeModel: "gpt-realtime-2.1-mini",
        transcriptionModel: "gpt-live-transcribe",
        transcriptionHints: " Gudrun\nRamipril ",
        prompt: "Bitte antworte kurz.",
        speakingSpeed: 1,
      },
    })?.voiceAssistant,
    {
      showButton: true,
      voice: "marin",
      realtimeModel: "gpt-realtime-2.1-mini",
      transcriptionModel: "gpt-live-transcribe",
      transcriptionHints: "Gudrun Ramipril",
      prompt: "Bitte antworte kurz.",
      speakingSpeed: 1,
    },
  );
  assert.deepEqual(
    deviceSettingsFromSnapshot({
      weather: { location: "Leipzig" },
      voiceAssistant: {
        voice: "marin",
        realtimeModel: "unknown",
        transcriptionModel: "whisper-1",
        prompt: "Bitte antworte kurz.",
        speakingSpeed: 1,
      },
    })?.voiceAssistant,
    {
      showButton: false,
      voice: "marin",
      realtimeModel: "gpt-realtime-2.1",
      transcriptionModel: "gpt-transcribe",
      transcriptionHints: "",
      prompt: "Bitte antworte kurz.",
      speakingSpeed: 1,
    },
  );
});

test("normalizes synchronized official warning settings", () => {
  assert.deepEqual(
    deviceSettingsFromSnapshot({
      weather: { location: "Leipzig" },
      officialWarnings: {
        enabled: true,
        districtKey: "14713",
        locationName: " Leipzig ",
        minimumSeverity: "Moderate",
      },
    }),
    {
      weather: { location: "Leipzig" },
      officialWarnings: {
        enabled: true,
        districtKey: "14713",
        locationName: "Leipzig",
        minimumSeverity: "Moderate",
      },
      dailyRoutines: { entries: [] },
      calendar: { entries: [] },
    }
  );
});

test("accepts safe official warning responses and drops malformed entries", () => {
  assert.deepEqual(
    officialWarningsFromResponse({
      enabled: true,
      locationName: "Leipzig",
      updatedAt: "2026-08-31T12:00:00Z",
      source: "Bundeswarnportal / Warn-App NINA",
      warnings: [
        {
          id: "mow.DE-SN-test-001",
          headline: "Rauchentwicklung",
          description: "Fenster schließen.",
          instruction: "Bleiben Sie im Gebäude.",
          area: "Leipzig-West",
          sender: "Leitstelle Leipzig",
          sentAt: "2026-08-31T11:55:00Z",
          expiresAt: null,
          severity: "Severe",
          messageType: "Alert",
        },
        { id: "unsafe", headline: "Unvollständig" },
      ],
    }),
    {
      enabled: true,
      locationName: "Leipzig",
      updatedAt: "2026-08-31T12:00:00.000Z",
      source: "Bundeswarnportal / Warn-App NINA",
      warnings: [
        {
          id: "mow.DE-SN-test-001",
          headline: "Rauchentwicklung",
          description: "Fenster schließen.",
          instruction: "Bleiben Sie im Gebäude.",
          area: "Leipzig-West",
          sender: "Leitstelle Leipzig",
          sentAt: "2026-08-31T11:55:00Z",
          expiresAt: null,
          severity: "Severe",
          messageType: "Alert",
        },
      ],
    }
  );
});

test("normalizes configured activation, movement, and biography content", () => {
  assert.deepEqual(
    deviceSettingsFromSnapshot({
      weather: { location: null },
      activation: {
        entries: [
          {
            id: "A1100000-0000-4000-8000-000000000010",
            title: "  Bilderrätsel  ",
            prompt: " Was fällt Ihnen auf? ",
            instructions: [" Genau hinsehen. ", "Details benennen."],
            durationMinutes: 7,
            category: "perception",
          },
        ],
      },
      movement: {
        entries: [
          {
            id: "B2200000-0000-4000-8000-000000000010",
            title: " Hände bewegen ",
            prompt: " Eine kleine Runde. ",
            instructions: ["Hände öffnen und schließen."],
            durationMinutes: 3,
            intensity: "very_gentle",
            seated: true,
            safetyNote: " Bei Schmerzen aufhören. ",
          },
        ],
      },
      biography: {
        entries: [
          {
            id: "C3300000-0000-4000-8000-000000000010",
            title: " Lieblingsorte ",
            prompt: " Welcher Ort war Ihnen wichtig? ",
            followUpPrompts: ["Wer war dort bei Ihnen?"],
            durationMinutes: 8,
            theme: "places",
          },
        ],
      },
    }),
    {
      weather: { location: null },
      dailyRoutines: { entries: [] },
      calendar: { entries: [] },
      activation: {
        entries: [
          {
            id: "a1100000-0000-4000-8000-000000000010",
            title: "Bilderrätsel",
            prompt: "Was fällt Ihnen auf?",
            instructions: ["Genau hinsehen.", "Details benennen."],
            durationMinutes: 7,
            category: "perception",
          },
        ],
      },
      movement: {
        entries: [
          {
            id: "b2200000-0000-4000-8000-000000000010",
            title: "Hände bewegen",
            prompt: "Eine kleine Runde.",
            instructions: ["Hände öffnen und schließen."],
            durationMinutes: 3,
            intensity: "very_gentle",
            seated: true,
            safetyNote: "Bei Schmerzen aufhören.",
          },
        ],
      },
      biography: {
        entries: [
          {
            id: "c3300000-0000-4000-8000-000000000010",
            title: "Lieblingsorte",
            prompt: "Welcher Ort war Ihnen wichtig?",
            followUpPrompts: ["Wer war dort bei Ihnen?"],
            durationMinutes: 8,
            theme: "places",
          },
        ],
      },
    }
  );
});

test("normalizes configured personal picture quiz cards", () => {
  assert.deepEqual(
    deviceSettingsFromSnapshot({
      weather: { location: null },
      pictureQuiz: {
        entries: [
          {
            id: "D4400000-0000-4000-8000-000000000001",
            photoId: "507F1F77BCF86CD799439011",
            question: " Wer ist auf diesem Foto? ",
            answer: " Maria und Paul im Garten ",
            conversationPrompt: " Was haben Sie im Garten gern gemacht? ",
          },
        ],
      },
    }),
    {
      weather: { location: null },
      dailyRoutines: { entries: [] },
      pictureQuiz: {
        entries: [
          {
            id: "d4400000-0000-4000-8000-000000000001",
            photoId: "507f1f77bcf86cd799439011",
            question: "Wer ist auf diesem Foto?",
            answer: "Maria und Paul im Garten",
            conversationPrompt: "Was haben Sie im Garten gern gemacht?",
          },
        ],
      },
      calendar: { entries: [] },
    }
  );
});

test("rejects incomplete or malformed settings snapshots", () => {
  assert.equal(deviceSettingsFromSnapshot(null), null);
  assert.equal(
    deviceSettingsFromSnapshot({ spotify: { playlists: [] } }),
    null
  );
  assert.equal(
    deviceSettingsFromSnapshot({ weather: { location: 123 } }),
    null
  );
  assert.equal(
    deviceSettingsFromSnapshot({
      weather: { location: null },
      calendar: { entries: "not-an-array" },
    }),
    null
  );
  assert.equal(
    deviceSettingsFromSnapshot({
      weather: { location: null },
      dailyRoutines: { entries: "not-an-array" },
    }),
    null
  );
  assert.equal(
    deviceSettingsFromSnapshot({
      weather: { location: null },
      movement: { entries: "not-an-array" },
    }),
    null
  );
  assert.equal(
    deviceSettingsFromSnapshot({
      weather: { location: null },
      clock: { timeZone: "Not/A_Timezone" },
    }),
    null
  );
});

test("clock display preferences survive device synchronization, including disabled options", () => {
  const clock = { timeZone: "Europe/Berlin", textSize: "large", showSeconds: false, showDate: false, showWeekday: false, dateFormat: "numeric" };
  assert.deepEqual(deviceSettingsFromSnapshot({ weather: { location: null }, clock })?.clock, clock);
});


test("keeps swiping enabled for older snapshots and respects explicit disabling", () => {
  for (const swipeGestures of [undefined, true, false, null, "false"]) {
    assert.equal(deviceSettingsFromSnapshot({
      weather: { location: null },
      deviceUi: { swipeGestures },
    })?.deviceUi?.swipeGestures, swipeGestures !== false);
  }
});


test("keeps button sounds enabled by default and preserves the remote switch", () => {
  for (const buttonSounds of [undefined, true, false, null, "false"]) {
    assert.equal(deviceSettingsFromSnapshot({
      weather: { location: null },
      deviceUi: { buttonSounds },
    })?.deviceUi?.buttonSounds, buttonSounds !== false);
  }
});

test("synchronizes both clock styles and ignores unknown styles", () => {
  for (const displayMode of ["analog", "digital", "unknown", undefined]) {
    const result = deviceSettingsFromSnapshot({
      clock: { timeZone: "Europe/Berlin", displayMode },
      weather: { location: null },
    });
    assert.equal(result?.clock?.displayMode,
      displayMode === "analog" || displayMode === "digital" ? displayMode : undefined);
  }
});


test("preserves album selections from settings and rejects invalid references", () => {
  for (const kind of ["media", "text"]) {
    const result = deviceSettingsFromSnapshot({ weather: { location: null }, homeScreen: {
      albumItem: { kind, id: "65A63CFDC48687AA35B8A982" }, announcement: null,
    } });
    assert.deepEqual(result?.homeScreen?.albumItem, { kind, id: "65a63cfdc48687aa35b8a982" });
  }
  for (const albumItem of [{ kind: "media", id: "../photo" }, { kind: "url", id: "65a63cfdc48687aa35b8a982" }]) {
    assert.equal(deviceSettingsFromSnapshot({ weather: { location: null }, homeScreen: { albumItem } }), null);
  }
});
