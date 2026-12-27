/**
 * The link to an order: its id, signed. Nothing is stored; whoever holds the
 * link can open the order, and changing any part of it breaks the signature.
 */

const encode = (text: string) => new TextEncoder().encode(text);

const hmacKey = (secret: string) =>
	crypto.subtle.importKey(
		"raw",
		encode(secret),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign", "verify"],
	);

export async function signOrder(
	orderId: string,
	secret: string,
): Promise<string> {
	const signature = await crypto.subtle.sign(
		"HMAC",
		await hmacKey(secret),
		encode(orderId),
	);
	return `${orderId}.${Buffer.from(signature).toString("base64url")}`;
}

export async function readOrderToken(
	token: string,
	secret: string,
): Promise<string | null> {
	const [orderId, signature, ...rest] = token.split(".");
	// SHA-256 is 43 base64url characters; anything else is not ours.
	if (!orderId || rest.length || !/^[\w-]{43}$/.test(signature ?? ""))
		return null;
	const valid = await crypto.subtle.verify(
		"HMAC",
		await hmacKey(secret),
		Buffer.from(signature as string, "base64url"),
		encode(orderId),
	);
	return valid ? orderId : null;
}
