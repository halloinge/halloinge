import { rmSync } from "node:fs";
import { authState } from "./targets";

export default function teardown() {
  const file = authState();
  if (process.env.PLAYWRIGHT_USE_LOCAL_API === "1" && /^\.auth\/inge-e2e-[a-f0-9]{16}\.json$/.test(file)) {
    rmSync(file, { force: true });
  }
}
