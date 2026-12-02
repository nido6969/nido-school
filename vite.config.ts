import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import { nitro } from "nitro/vite";

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
  },
  envPrefix: ["VITE_", "WORDPRESS_"],
  plugins: [
    tanstackStart({
      server: { entry: "server" },
      importProtection: {
        behavior: "error",
        client: {
          files: ["**/server/**"],
          specifiers: ["server-only"],
        },
      },
    }),
    nitro({
      defaultPreset: "node-server",
      // Protected handbook pages: bundled into the server build, never served from public/.
      serverAssets: [{ baseName: "handbooks", dir: "./private/handbooks" }],
    }),
    react(),
    tailwindcss(),
  ],
});
