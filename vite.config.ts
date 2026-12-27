import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({ plugins: [react()],
  // Our security policy only allows files from this site, so nothing may be inlined as a data: address.
  build: { assetsInlineLimit: 0 },
});
