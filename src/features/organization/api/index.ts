import type { Backend } from "./backend";
import { browserBackend } from "./browserBackend";
import { serverBackend } from "./serverBackend";

/**
 * The server marks the page it hands out, so the app can tell the two apart. It must never guess:
 * falling back to the browser because a server is down would hide people's changes from everyone else.
 */
const served = document.documentElement.dataset.backend === "server" || import.meta.env.VITE_BACKEND === "server";

export const backend: Backend = served ? serverBackend : browserBackend;
