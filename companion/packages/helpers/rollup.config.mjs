import json from "@rollup/plugin-json";
import dts from "rollup-plugin-dts";
const config = [
  {
    input: "build/compiled/index.js",
    output: [
      {
        file: "build/bundle.js",
        format: "cjs",
        sourcemap: true,
      },
      {
        file: "build/bundle.mjs",
        format: "es",
        sourcemap: true,
      },
    ],
    external: ["date-fns", "date-fns/locale", "date-fns-tz", "rrule"],
    plugins: [json()],
  },
  {
    input: "build/compiled/index.js",
    plugins: [dts()],
    output: {
      file: `dist/bundle.d.ts`,
      format: "es",
    },
  },
];
export default config;
