const assert = require("node:assert/strict");
const test = require("node:test");
const { createNativeWifiController: createController, parseNetworks } = require("./nativeWifi.cjs");

const createNativeWifiController = options => createController({ policy: async () => ({ mode: "wifi-preferred" }), ...options });

test("parses escaped SSIDs and retains the active access point when deduplicating", () => {
  assert.deepEqual(parseNetworks("Büro\\:West:WPA2:30:*\nBüro\\:West:WPA2:88:\nGast:--:70:\n"), [
    { ssid: "Büro:West", security: "wpa", signal: 88, active: true },
    { ssid: "Gast", security: "none", signal: 70, active: false },
  ]);
});

test("uses nmcli argument arrays for passwords and SSIDs, never a shell", async () => {
  const calls = [];
  const wifi = createNativeWifiController({ run: async (args) => { calls.push(args); return { stdout: "" }; } });
  const ssid = 'a";$(touch /tmp/injected)';
  const passphrase = '$(secret) " \\ !';
  await wifi.connect({ ssid, passphrase, security: "wpa" });
  assert.deepEqual(calls, [
    ["radio", "wifi", "on"],
    ["-t", "-f", "UUID,TYPE", "connection", "show", "--active"],
    ["--wait", "30", "device", "wifi", "connect", ssid, "password", passphrase],
  ]);
});

test("connects to open networks without sending a stale password", async () => {
  const calls = [];
  const wifi = createNativeWifiController({ run: async (args) => { calls.push(args); return { stdout: "" }; } });
  await wifi.connect({ ssid: "Guest", security: "none", passphrase: "stale" });
  assert.equal(calls.at(-1).includes("password"), false);
});

test("rejects invalid inputs before changing the Wi-Fi radio", async () => {
  const wifi = createNativeWifiController({ run: async () => assert.fail("must not call nmcli") });
  for (const value of [null, {}, { ssid: "ä".repeat(17) }, { ssid: "bad\0" },
    { ssid: "A", security: "enterprise" }, { ssid: "A", passphrase: 123 }]) {
    await assert.rejects(wifi.connect(value));
  }
});

test("redacts execFile failures and allows retry after failure", async () => {
  const wifi = createNativeWifiController({ run: async () => { throw new Error("nmcli password super-secret"); } });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    await assert.rejects(wifi.connect({ ssid: "A", security: "none" }), (error) => {
      assert.doesNotMatch(error.message, /super-secret|nmcli password/);
      assert.match(error.message, /WLAN-Aktion/);
      return true;
    });
  }
});

test("failed enterprise authentication deletes only the new candidate UUID", async () => {
  const calls = [];
  const wifi = createNativeWifiController({ run: async (args) => {
    calls.push(args);
    if (args.includes("up")) throw new Error("authentication failed with password secret");
    return { stdout: "" };
  } });
  await assert.rejects(wifi.connect({ ssid: "Clinic", security: "enterprise", identity: "user", passphrase: "secret", eap: "peap", phase2: "mschapv2", domain: "radius.example.edu" }));
  const created = calls.find((args) => args.includes("add"));
  const uuid = created[created.indexOf("connection.uuid") + 1];
  assert.deepEqual(calls.at(-1), ["connection", "delete", "uuid", uuid]);
  assert.equal(calls.filter((args) => args.includes("delete")).length, 1);
});

test("scan retires an active provisioning hotspot before looking for nearby networks", async () => {
  const calls = [];
  const wifi = createNativeWifiController({ run: async args => {
    calls.push(args);
    if (args.includes("UUID,TYPE")) return { stdout: "hotspot-uuid:802-11-wireless\nwired-uuid:802-3-ethernet\n" };
    if (args.includes("802-11-wireless.mode")) return { stdout: "ap\n" };
    if (args.includes("SSID,SECURITY,SIGNAL,IN-USE")) return { stdout: "Router:WPA2:90:\n" };
    return { stdout: "" };
  } });
  const result = await wifi.scan();
  assert.equal(result.networks[0].ssid, "Router");
  assert.deepEqual(calls.slice(3, 5), [
    ["connection", "modify", "uuid", "hotspot-uuid", "connection.autoconnect", "no"],
    ["connection", "down", "uuid", "hotspot-uuid"],
  ]);
  assert.equal(calls.at(-1).at(-1), "yes");
  assert.equal(calls.some(args => args.includes("wired-uuid")), false);
});

test("keeps networks with the same SSID but different security separate", () => {
  assert.equal(parseNetworks("Guest:--:80:\nGuest:WPA2:70:\n").length, 2);
});

test("creates hidden WPA3 and OWE profiles with explicit security and preserves SSID spaces", async () => {
  for (const security of ["wpa3", "owe"]) {
    const calls = [];
    const wifi = createNativeWifiController({ run: async args => { calls.push(args); return { stdout: "" }; } });
    await wifi.connect({ ssid: " Hidden ", security, hidden: true, passphrase: "Symbols{}\\~|" });
    const created = calls.find(args => args.includes("add"));
    assert.equal(created[created.indexOf("ssid") + 1], " Hidden ");
    assert.equal(created[created.indexOf("802-11-wireless.hidden") + 1], "yes");
    assert.equal(created[created.indexOf("wifi-sec.key-mgmt") + 1], security === "wpa3" ? "sae" : "owe");
    assert.equal(created.includes("wifi-sec.psk"), security === "wpa3");
  }
});

test("reports actionable authentication failures without leaking stderr credentials", async () => {
  const wifi = createNativeWifiController({ run: async () => {
    const error = new Error("command password TOP-SECRET");
    error.stderr = "Secrets were required, but not provided. TOP-SECRET";
    throw error;
  } });
  await assert.rejects(wifi.connect({ ssid: "Guest", security: "none" }), error => {
    assert.match(error.message, /Prüfe das Passwort/);
    assert.doesNotMatch(error.message, /TOP-SECRET|command/);
    return true;
  });
});

test("rejects too-short WPA passwords and malformed hidden flag before nmcli", async () => {
  const wifi = createNativeWifiController({ run: async () => assert.fail("no side effects") });
  await assert.rejects(wifi.connect({ ssid: "Router", security: "wpa", passphrase: "short" }), /8 bis 63/);
  await assert.rejects(wifi.connect({ ssid: "Router", security: "none", hidden: "yes" }));
});

test("status distinguishes Ethernet, Wi-Fi and captive internet access", async () => {
  const wifi = createNativeWifiController({ run: async args => ({ stdout:
    args.includes("DEVICE,TYPE,STATE") ? "eth0:ethernet:connected\nwlan0:wifi:connected\n" :
    args.includes("CONNECTIVITY") ? "portal\n" : "Router:WPA2:78:*\n",
  }) });
  assert.deepEqual(await wifi.status(), { ssid: "Router", wifiState: "connected", wired: true, connectivity: "portal" });
});

test("coalesces scans from recovery and the device menu and preserves station connections", async () => {
  const calls = [];
  const wifi = createNativeWifiController({ run: async args => {
    calls.push(args);
    if (args.includes("UUID,TYPE")) return { stdout: "station-uuid:802-11-wireless\n" };
    if (args.includes("802-11-wireless.mode")) return { stdout: "infrastructure\n" };
    return { stdout: "" };
  } });
  await Promise.all([wifi.scan(), wifi.scan()]);
  assert.equal(calls.filter(args => args.includes("--rescan")).length, 1);
  assert.equal(calls.some(args => args.includes("down") || args.includes("modify")), false);
});

for (const [eap, phase2] of [["peap", "mschapv2"], ["ttls", "pap"], ["ttls", "mschapv2"]]) {
  test(`eduroam ${eap}/${phase2} requires verified server identity and preserves realm`, async () => {
    const calls = [];
    const wifi = createNativeWifiController({ run: async args => { calls.push(args); return { stdout: "" }; } });
    await wifi.connect({ ssid: "eduroam", security: "enterprise", identity: "user@example.edu", passphrase: "private", eap, phase2, domain: "radius.example.edu", anonymousIdentity: "anonymous@example.edu" });
    const args = calls.find(args => args.includes("add"));
    for (const [key, value] of Object.entries({ "802-1x.eap": eap, "802-1x.phase2-auth": phase2, "802-1x.domain-suffix-match": "radius.example.edu", "802-1x.system-ca-certs": "yes", "802-1x.anonymous-identity": "anonymous@example.edu" })) assert.equal(args[args.indexOf(key) + 1], value);
  });
}
test("enterprise never permits omitted server verification or unsupported EAP", async () => {
  const wifi = createNativeWifiController({ run: async () => assert.fail("no side effects") });
  const valid = { ssid: "eduroam", security: "enterprise", identity: "u@edu.test", passphrase: "secret", eap: "peap", phase2: "mschapv2", domain: "radius.edu.test" };
  for (const invalid of [{ domain: "" }, { domain: "*.edu.test" }, { eap: "tls" }, { phase2: "pap" }, { caCertificate: "invalid" }]) await assert.rejects(wifi.connect({ ...valid, ...invalid }));
});
test("explicit connectivity check detects a portal when NetworkManager checks are disabled", async () => {
  const wifi = createNativeWifiController({ probe: async () => "portal", run: async args => ({ stdout: args.includes("DEVICE,TYPE,STATE") ? "wlan0:wifi:connected" : args.includes("SSID,SECURITY,SIGNAL,IN-USE") ? "Guest:--:70:*" : "unknown" }) });
  assert.equal((await wifi.check()).connectivity, "portal");
});
test("TLS passes client bundle over the certificate channel and cleans failed candidates", async () => {
  const calls=[];let installed;
  const wifi=createNativeWifiController({run:async args=>{calls.push(args);return{stdout:''};},installCertificate:async(uuid,input)=>{installed={uuid,input};throw new Error('Zertifikat konnte nicht gespeichert werden.');}});
  await assert.rejects(wifi.connect({ssid:'eduroam',security:'enterprise',identity:'student@example.edu',eap:'tls',domain:'radius.example.edu',clientCertificate:'dGVzdA==',passphrase:'private-key-password'}),/Zertifikat/);
  assert.equal(installed.input.privateKeyPassword,'private-key-password');
  assert.equal(calls.flat().includes('private-key-password'),false);
  assert.equal(calls.some(args=>args.includes('up')),false);
  assert.deepEqual(calls.at(-1),['connection','delete','uuid',installed.uuid]);
});

test("remote Wi-Fi commits only after a Wi-Fi-specific reachability check", async () => {
  const events = [];
  const wifi = createNativeWifiController({
    run: async args => { events.push(args); return { stdout: "" }; },
    checkpoint: async action => { events.push(action); return "/checkpoint/1"; },
    verifyRemote: async uuid => { assert.ok(uuid); events.push("verified"); },
  });
  await wifi.remoteConnect({ ssid: "New WiFi", security: "wpa", passphrase: "secret-word" });
  assert.equal(events[0], "create");
  const candidate = events.find(args => Array.isArray(args) && args[1] === "add");
  assert.ok(candidate.includes("no"));
  assert.ok(candidate.includes("ipv4.route-metric"));
  assert.ok(events.indexOf("verified") < events.indexOf("commit"));
  assert.equal(events.includes("rollback"), false);
});

test("remote Wi-Fi rolls back and removes only the candidate when internet verification fails", async () => {
  const events = [];
  const wifi = createNativeWifiController({
    run: async args => { events.push(args); return { stdout: "" }; },
    checkpoint: async action => { events.push(action); return "/checkpoint/1"; },
    verifyRemote: async () => { throw new Error("No Wi-Fi internet"); },
  });
  await assert.rejects(wifi.remoteConnect({ ssid: "No internet", security: "none" }), /No Wi-Fi internet/);
  assert.equal(events.at(-1), "rollback");
  assert.equal(events.includes("commit"), false);
  assert.equal(events.filter(args => Array.isArray(args) && args[1] === "delete").length, 1);
  assert.equal(events.some(args => Array.isArray(args) && args[1] === "modify" && args.includes("yes")), false);
});

test("remote Wi-Fi never touches the radio if checkpoint creation fails", async () => {
  let calls = 0;
  const wifi = createNativeWifiController({
    run: async () => { calls++; return { stdout: "" }; },
    checkpoint: async () => { throw new Error("checkpoint unavailable"); },
  });
  await assert.rejects(wifi.remoteConnect({ ssid: "New WiFi", security: "none" }), /checkpoint unavailable/);
  assert.equal(calls, 0);
});

test("remote Wi-Fi rolls back on authentication failure without leaking credentials", async () => {
  const events = [];
  const wifi = createNativeWifiController({
    run: async args => {
      if (args.includes("up")) throw Object.assign(new Error("password secret-word"), { stderr: "authentication secret-word" });
      return { stdout: "" };
    },
    checkpoint: async action => { events.push(action); return "/checkpoint/1"; },
  });
  await assert.rejects(wifi.remoteConnect({ ssid: "Test", security: "wpa", passphrase: "secret-word" }), error => !error.message.includes("secret-word"));
  assert.deepEqual(events, ["create", "rollback"]);
});


test("SIM-only scanning and remote connection never enable Wi-Fi", async () => {
  const calls = [];
  const wifi = createNativeWifiController({ policy: async () => ({ mode: "sim-only" }), run: async args => { calls.push(args); return { stdout: "" }; } });
  await assert.rejects(wifi.scan(), /Nur SIM/);
  await assert.rejects(wifi.remoteConnect({ ssid: "Guest", security: "none" }), /Nur SIM/);
  assert.deepEqual(calls, []);
});

test("mode changes validate before execution and serialize radio mutations", async () => {
  let finish;
  const wifi = createNativeWifiController({ policy: async () => new Promise(resolve => { finish = resolve; }) });
  await assert.rejects(wifi.setMode({ mode: "arbitrary" }), /Ungültiger/);
  const changing = wifi.setMode({ mode: "sim-only" });
  await assert.rejects(wifi.scan(), /bereits/);
  await assert.rejects(wifi.setMode({ mode: "wifi-only" }), /warte/);
  finish({ mode: "sim-only" });
  assert.deepEqual(await changing, { mode: "sim-only" });
});

test("offline recovery leaves SIM-only persistently before scanning and connecting", async () => {
  let mode = "sim-only";
  const actions = [];
  const wifi = createNativeWifiController({
    policy: async (action, next) => { actions.push([action, next]); if (next) mode = next; return { mode }; },
    run: async args => { assert.equal(mode, "wifi-preferred"); actions.push(args); return { stdout: "Home:WPA2:80:\n" }; },
  });
  const result = await wifi.scan(true);
  assert.equal(result.recovered, true);
  assert.equal(mode, "wifi-preferred");
  assert.deepEqual(actions[1], ["set", "wifi-preferred"]);
  mode = "sim-only";
  await wifi.recoveryConnect({ ssid: "Home", security: "none" });
  assert.equal(mode, "wifi-preferred");
});

test("ordinary remote scans still respect SIM-only and recovery errors never claim success", async () => {
  const wifi = createNativeWifiController({
    policy: async action => { if (action === "set") throw new Error("policy unavailable"); return { mode: "sim-only" }; },
    run: async () => assert.fail("must not enable the radio before persisting policy"),
  });
  await assert.rejects(wifi.scan(), /Nur SIM/);
  await assert.rejects(wifi.scan(true), /policy unavailable/);
});
