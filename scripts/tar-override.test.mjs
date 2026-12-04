// package.json forces tar 8 on two packages that still declare tar 7.
// These tests drive the parts of each package that call tar.
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const from = (path) =>
	createRequire(new URL(`../node_modules/${path}`, import.meta.url));
const gypRequire = from("@mapbox/node-pre-gyp/lib/install.js");
const tar = gypRequire("tar");
const install = gypRequire("./install.js");
const pack = gypRequire("./package.js");
const s3Setup = gypRequire("./util/s3_setup.js");

let root;
let previousCwd;

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "portfolio-tar-"));
	previousCwd = process.cwd();
});

afterEach(async () => {
	process.chdir(previousCwd);
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
	await rm(root, { recursive: true, force: true });
});

const run = (command, gyp) =>
	new Promise((resolve, reject) => {
		command(gyp, [], (error) => (error ? reject(error) : resolve()));
	});

const fixture = (host = `file://${root}/`) => ({
	opts: {},
	todo: [],
	package_json: {
		name: "fixture",
		version: "1.0.0",
		main: "index.js",
		binary: {
			module_name: "addon",
			module_path: join(root, "module"),
			host,
			package_name: "addon.tar.gz",
		},
	},
});

async function createArchive() {
	await mkdir(join(root, "source", "pkg"), { recursive: true });
	await writeFile(join(root, "source", "pkg", "addon.node"), "binary");
	const file = join(root, "addon.tar.gz");
	await tar.create({ file, gzip: true, cwd: join(root, "source") }, ["pkg"]);
	return file;
}

const installed = () => readFile(join(root, "module", "addon.node"), "utf8");

async function serve(status, body) {
	const server = createServer((_request, response) => {
		response.writeHead(status);
		response.end(body);
	});
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	// node-pre-gyp's own mirror override; it accepts plain HTTP.
	vi.stubEnv(
		"npm_config_addon_binary_host_mirror",
		`http://127.0.0.1:${server.address().port}/`,
	);
	for (const name of ["http_proxy", "HTTP_PROXY", "npm_config_proxy"]) {
		vi.stubEnv(name, "");
	}
	return server;
}

describe("node-pre-gyp with the tar override", () => {
	it("installs from a local archive", async () => {
		await createArchive();
		await run(install, fixture());
		expect(await installed()).toBe("binary");
	});

	it("installs from a download", async () => {
		const server = await serve(200, await readFile(await createArchive()));
		try {
			await run(install, fixture("https://example.invalid/"));
			expect(await installed()).toBe("binary");
		} finally {
			server.close();
		}
	});

	it("installs from an authenticated download", async () => {
		const body = await readFile(await createArchive());
		const server = await serve(403, "");
		vi.stubEnv("AWS_ACCESS_KEY_ID", "test");
		vi.stubEnv("AWS_SECRET_ACCESS_KEY", "test");
		vi.spyOn(s3Setup, "detect").mockReturnValue({ bucket: "b", prefix: "" });
		vi.spyOn(s3Setup, "get_s3").mockReturnValue({
			getObject: (_options, done) => done(null, { Body: body }),
		});
		try {
			await run(install, fixture("https://example.invalid/"));
			expect(await installed()).toBe("binary");
		} finally {
			server.close();
		}
	});

	it("reports a corrupt archive", async () => {
		await writeFile(join(root, "addon.tar.gz"), "not an archive".repeat(100));
		await expect(run(install, fixture())).rejects.toThrow();
		expect(existsSync(join(root, "module", "addon.node"))).toBe(false);
	});

	it("packages a built module", async () => {
		await mkdir(join(root, "module"));
		await writeFile(join(root, "module", "addon.node"), "binary");
		await writeFile(join(root, "module", ".hidden"), "skipped");
		process.chdir(root);

		await run(pack, fixture());

		const entries = [];
		await tar.list({
			file: join(root, "build", "stage", "addon.tar.gz"),
			onentry: (entry) => entries.push(entry.path),
		});
		expect(entries).toEqual(["module/addon.node"]);
	});
});

describe("edge-bundler with the tar override", () => {
	it("creates a reproducible tarball with rewritten entry paths", async () => {
		const bundlerTar = from("@netlify/edge-bundler/package.json")("tar");
		await mkdir(join(root, "bundle", "@scope"), { recursive: true });
		await writeFile(join(root, "bundle", "@scope", "module.js"), "export {};");
		// Same options as edge-bundler's tarball format.
		const build = async (name) => {
			const file = join(root, name);
			await bundlerTar.create(
				{
					cwd: join(root, "bundle"),
					file,
					gzip: true,
					noDirRecurse: true,
					portable: true,
					noMtime: true,
					onWriteEntry(entry) {
						entry.path = entry.path.replace("./", "renamed/");
					},
				},
				["./@scope/module.js"],
			);
			return file;
		};

		const first = await build("first.tar.gz");
		const second = await build("second.tar.gz");

		const entries = [];
		await bundlerTar.list({
			file: first,
			onentry: (entry) => entries.push(entry.path),
		});
		expect(entries).toEqual(["renamed/@scope/module.js"]);
		expect(await readFile(first)).toEqual(await readFile(second));
	});
});
