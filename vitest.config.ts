import { readFileSync } from "node:fs";
import { defineConfig } from "vitest/config";

// Bun loads .env.local into the tests. As in masalabs, every variable this app
// reads is emptied first, so no test can reach a real database or service.
const emptied = Object.fromEntries(
	[...readFileSync(".env.example", "utf8").matchAll(/^([A-Z0-9_]+)=/gm)].map(
		(match) => [match[1] as string, ""],
	),
);

export default defineConfig({
	resolve: { tsconfigPaths: true },
	test: {
		include: ["scripts/**/*.test.mjs", "src/**/*.test.{ts,tsx}"],
		environment: "node",
		env: emptied,
	},
});
