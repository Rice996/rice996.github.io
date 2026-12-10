export class RequestError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

export async function readBytes(request, maximum) {
    if (Number(request.headers.get("Content-Length")) > maximum) throw new RequestError(413, "提交内容过大。");
    const reader = request.body?.getReader();
    if (!reader) throw new RequestError(400, "提交内容为空。");
    const chunks = [];
    let size = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > maximum) {
                await reader.cancel();
                throw new RequestError(413, "提交内容过大。");
            }
            chunks.push(value);
        }
    } finally {
        reader.releaseLock();
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return bytes;
}

export async function readFields(request, maximum = 24576) {
    if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
        throw new RequestError(415, "请用 JSON 提交。");
    }
    const bytes = await readBytes(request, maximum);
    try {
        const fields = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
        if (fields && typeof fields === "object" && !Array.isArray(fields)) return fields;
    } catch {
        // Report malformed UTF-8 and malformed JSON with the same client error.
    }
    throw new RequestError(400, "提交内容格式不正确。");
}
