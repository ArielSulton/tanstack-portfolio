import { AwsClient } from "aws4fetch";
import type { R2Env } from "./env";
import type { FileStore } from "./ports";

/** The private R2 bucket over its S3 API. Server only. */

const TIMEOUT_MS = 6000;
const UPLOAD_SECONDS = 300;
const DOWNLOAD_SECONDS = 300;

export function createFileStore(
	env: R2Env,
	options: { fetch?: (request: Request) => Promise<Response> } = {},
): FileStore {
	const send = options.fetch ?? ((request: Request) => fetch(request));
	const client = new AwsClient({
		accessKeyId: env.accessKeyId,
		secretAccessKey: env.secretAccessKey,
		service: "s3",
		region: "auto",
	});
	const urlOf = (key: string) =>
		`https://${env.accountId}.r2.cloudflarestorage.com/${env.bucket}/${key}`;

	async function call(method: string, key: string): Promise<Response> {
		const request = await client.sign(urlOf(key), {
			method,
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		const response = await send(request);
		if (!response.ok && response.status !== 404)
			throw new Error(`R2 ${method} failed (${response.status})`);
		return response;
	}

	return {
		async uploadUrl(key, contentType) {
			const signed = await client.sign(
				`${urlOf(key)}?X-Amz-Expires=${UPLOAD_SECONDS}`,
				{
					method: "PUT",
					headers: { "Content-Type": contentType },
					// aws4fetch leaves content-type unsigned unless told otherwise.
					aws: { signQuery: true, allHeaders: true },
				},
			);
			return signed.url;
		},
		async downloadUrl(key, fileName) {
			const url = new URL(urlOf(key));
			const plain = fileName.replace(/[^\x20-\x7e]|["\\]/g, "_");
			url.searchParams.set("X-Amz-Expires", String(DOWNLOAD_SECONDS));
			url.searchParams.set(
				"response-content-disposition",
				`attachment; filename="${plain}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
			);
			const signed = await client.sign(url.toString(), {
				aws: { signQuery: true },
			});
			return signed.url;
		},
		async head(key) {
			const response = await call("HEAD", key);
			if (!response.ok) return null;
			return {
				size: Number(response.headers.get("content-length")),
				type: response.headers.get("content-type") ?? "",
			};
		},
		read: (key) => call("GET", key),
		async remove(key) {
			await call("DELETE", key);
		},
	};
}
