import { defineConfig, loadEnv } from "vite";
import { echoPlugin } from "./server/service";

export default defineConfig(({ mode }) => {
  // Only the server sees these values. Never expose them through define or import.meta.env.
  const env = loadEnv(mode, process.cwd(), "LWT_LLM_");
  const proxy = { '^/seven-api/([a-z_]+|agent/key)$': {
    target: `http://127.0.0.1:${Number(process.env.LWT_SEVEN_PORT || 8787)}`,
    rewrite: (url: string) => url.replace('/seven-api/', '/api/'),
  } };
  return {
    plugins: [echoPlugin(env)],
    preview: { host: "127.0.0.1", port: 4186, strictPort: true, proxy },
    server: {
      proxy,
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
