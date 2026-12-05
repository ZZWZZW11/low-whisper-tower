import { defineConfig, loadEnv } from "vite";
import { echoPlugin } from "./server/service";

export default defineConfig(({ mode }) => {
  // Only the server sees these values. Never expose them through define or import.meta.env.
  const env = loadEnv(mode, process.cwd(), "LWT_LLM_");
  return {
    plugins: [echoPlugin(env)],
    preview: { host: "127.0.0.1", port: 4186, strictPort: true },
    server: {
      host: "127.0.0.1",
      port: 4186,
      strictPort: true,
      fs: {
        deny: [
          ".env",
          ".env.*",
          "*.{crt,pem}",
          "**/.git/**",
          "**/.echo-data/**",
          "**/.echo-art/**",
          "**/server/**",
        ],
      },
      watch: {
        ignored: ["**/.echo-data/**", "**/.echo-art/**", "**/test-results/**"],
      },
    },
  };
});
