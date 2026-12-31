import { defineConfig } from "vite";

export default defineConfig({
  // Relative asset paths, so the build works from a subfolder (itch.io, GitHub Pages).
  base: "./",
  build: {
    // Phaser alone is over the default 500 kB warning limit.
    chunkSizeWarningLimit: 2000,
  },
});
