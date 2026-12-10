const encoder = new TextEncoder();

export function base64url(input) {
    const bytes = new Uint8Array(input);
    return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function unbase64(input) {
    return Uint8Array.from(atob(input.replaceAll("-", "+").replaceAll("_", "/")), c => c.charCodeAt(0));
}

export const randomSecret = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
export const stateHash = async value => base64url(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
export const wrapConfigured = env => typeof env.GITHUB_APP_WRAP_KEY === "string" && encoder.encode(env.GITHUB_APP_WRAP_KEY.trim()).length >= 32;

async function wrapKey(env) {
    if (!wrapConfigured(env)) throw new Error("Missing wrapping key");
    const material = await crypto.subtle.digest("SHA-256", encoder.encode("jimmy/github-app-wrap/v1\0" + env.GITHUB_APP_WRAP_KEY));
    return crypto.subtle.importKey("raw", material, {name:"AES-GCM"}, false, ["encrypt","decrypt"]);
}

function params(id, slug, iv) {
    return {name:"AES-GCM", iv, additionalData:encoder.encode(JSON.stringify(["jimmy-publish-key-v1",id,slug]))};
}

export async function sealKey(env, id, slug, pkcs8) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = await crypto.subtle.encrypt(params(id,slug,iv), await wrapKey(env), pkcs8);
    return ["v1", base64url(iv), base64url(cipher)].join(".");
}

export async function unsealKey(env, record) {
    const [version, iv, ciphertext, extra] = record.sealed_key.split(".");
    if (version !== "v1" || extra !== undefined) throw new Error("Invalid stored key");
    return crypto.subtle.decrypt(params(record.app_id,record.slug,unbase64(iv)), await wrapKey(env), unbase64(ciphertext));
}

function der(tag, value) {
    const size = value.length;
    const length = size < 128 ? [size] : size <= 255 ? [0x81,size] : [0x82,size >> 8,size & 255];
    return Uint8Array.from([tag,...length,...value]);
}

// GitHub's RSA PRIVATE KEY is a PKCS#1 RSAPrivateKey; WebCrypto accepts
// PKCS#8 PrivateKeyInfo. The inner octet string is the unmodified DER key.
export function privateKeyDER(pem) {
    if (typeof pem !== "string" || pem.length > 20000) throw new Error("Invalid app key");
    const match = /^-----BEGIN (RSA PRIVATE KEY|PRIVATE KEY)-----\s+([A-Za-z0-9+/=\s]+)-----END \1-----\s*$/.exec(pem);
    if (!match) throw new Error("Invalid app key");
    const inner = unbase64(match[2].replace(/\s+/g,""));
    if (match[1] === "PRIVATE KEY") return inner;
    const rsaAlgorithm = [0x30,0x0d,0x06,0x09,0x2a,0x86,0x48,0x86,0xf7,0x0d,0x01,0x01,0x01,0x05,0x00];
    return der(0x30,[0x02,0x01,0x00,...rsaAlgorithm,...der(0x04,inner)]);
}

export async function appJWT(id, pkcs8) {
    const key = await crypto.subtle.importKey("pkcs8", pkcs8,
        {name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
    if (key.algorithm.modulusLength < 2048) throw new Error("Invalid RSA key size");
    const now = Math.floor(Date.now()/1000);
    const part = value => base64url(encoder.encode(JSON.stringify(value)));
    const input = part({alg:"RS256",typ:"JWT"}) + "." + part({iat:now-60,exp:now+300,iss:String(id)});
    const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,encoder.encode(input));
    return input + "." + base64url(signature);
}
