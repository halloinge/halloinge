// One request per process. Persist only the counter in Omat's installation store.
let input = "";
for await (const chunk of process.stdin) input += chunk;
const { surface, payload, state } = JSON.parse(input);
let count = state?.count ?? 0;
if (!Number.isSafeInteger(count) || count < 0) process.exit(1);
switch (payload?.action) {
  case "read":
    break;
  case "increment":
    count = Math.min(count + 1, 999999);
    break;
  case "reset":
    if (surface !== "companion") process.exit(1);
    count = 0;
    break;
  default:
    process.exit(1);
}
const response = { result: { count } };
if (payload.action !== "read") response.state = { count };
process.stdout.write(JSON.stringify(response));
