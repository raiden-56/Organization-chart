import { defineConfig } from "vite";
import type { Plugin } from "vite";
import react from "@vitejs/plugin-react";

const API = 5182;

/** `npm run dev:server` runs the real server beside the page, so both reload together from one command. */
function apiInDev(port: number): Plugin {
  return {
    name: "org-chart-api",
    apply: "serve",
    async configureServer(server) {
      Object.assign(process.env, { PORT: String(API), BASE_URL: `http://localhost:${port}`, DATA_DIR: process.env.DATA_DIR ?? "data/dev" });
      await server.ssrLoadModule("/server/index.ts");
    },
  };
}

export default defineConfig(({ mode, isSsrBuild }) => {
  const withServer = mode === "server";
  return {
    // Each way of running keeps its own prepared libraries, so both can run at once.
    cacheDir: withServer ? "node_modules/.vite-server" : "node_modules/.vite",
    plugins: [react(), ...(withServer ? [apiInDev(5181)] : [])],
    define: withServer ? { "import.meta.env.VITE_BACKEND": JSON.stringify("server") } : {},
    server: withServer ? { port: 5181, strictPort: true, proxy: { "/api": `http://127.0.0.1:${API}` } } : { port: 5180 },
    build: isSsrBuild ? { copyPublicDir: false, target: "node24" } : {
      // Libraries change far less often than the app, so browsers can keep them between releases.
      rolldownOptions: { output: { codeSplitting: { groups: [
        { name: "react", test: /node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom|react-redux|@reduxjs|immer)[\\/]/ },
        { name: "chart", test: /node_modules[\\/](@xyflow|d3-)/ },
      ] } } },
    },
  };
});
