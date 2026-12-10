import { readFileSync } from "node:fs";
import { referencedImages } from "../comments-service/worker/editor-markdown.js";

try {
    const body = readFileSync(0, "utf8");
    process.stdout.write(JSON.stringify(referencedImages(body)));
} catch {
    console.error("Markdown validation failed. Check the article markup and image references.");
    process.exitCode = 1;
}
