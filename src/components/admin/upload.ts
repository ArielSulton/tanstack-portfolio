import { prepareUploadFn } from "../../server/admin-fns";
import { prepareFileUploadFn } from "../../server/shop-admin-fns";

/** Browser uploads go straight to R2: Netlify's request limit never sees them. */

const FAILED = "Unggah gagal. Periksa aturan CORS bucket R2.";

/** XMLHttpRequest, because fetch cannot report upload progress. */
function put(
	url: string,
	file: File,
	contentType: string,
	progress?: (percent: number) => void,
) {
	return new Promise<void>((resolve, reject) => {
		const request = new XMLHttpRequest();
		request.open("PUT", url);
		request.setRequestHeader("Content-Type", contentType);
		request.upload.onprogress = (event) => {
			if (event.lengthComputable)
				progress?.(Math.round((event.loaded / event.total) * 100));
		};
		request.onload = () =>
			request.status >= 200 && request.status < 300
				? resolve()
				: reject(new Error(FAILED));
		request.onerror = () => reject(new Error(FAILED));
		request.send(file);
	});
}

export async function uploadImage(file: File): Promise<string> {
	const { key, uploadUrl } = await prepareUploadFn({
		data: { type: file.type, size: file.size },
	});
	await put(uploadUrl, file, file.type);
	return key;
}

export async function uploadProductFile(
	file: File,
	progress: (percent: number) => void,
): Promise<{ key: string; name: string }> {
	const { key, uploadUrl, contentType } = await prepareFileUploadFn({
		data: { name: file.name, size: file.size },
	});
	await put(uploadUrl, file, contentType, progress);
	return { key, name: file.name };
}
