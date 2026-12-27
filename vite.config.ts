import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ command, mode }) => {
  const nitroPreset = process.env["VERCEL"] ? "vercel" : "node-server";

  if (command === "serve") {
    const localEnv = loadEnv(mode, process.cwd(), "");
    const adminEnv = loadEnv("admin", process.cwd(), "");
    process.env["SUPABASE_URL"] ||= adminEnv["SUPABASE_URL"] || localEnv["VITE_SUPABASE_URL"] || "";
    process.env["SUPABASE_SERVICE_ROLE_KEY"] ||= adminEnv["SUPABASE_SERVICE_ROLE_KEY"] || "";
    process.env["ADMIN_SETUP_TOKEN"] ||= adminEnv["ADMIN_SETUP_TOKEN"] || "";
    process.env["INITIAL_ADMIN_EMAIL"] ||= adminEnv["INITIAL_ADMIN_EMAIL"] || "";
    process.env["PAYPAL_CLIENT_ID"] ||= adminEnv["PAYPAL_CLIENT_ID"] || "";
    process.env["PAYPAL_CLIENT_SECRET"] ||= adminEnv["PAYPAL_CLIENT_SECRET"] || "";
    process.env["PAYPAL_ENVIRONMENT"] ||= adminEnv["PAYPAL_ENVIRONMENT"] || "";
    process.env["PUBLIC_SITE_URL"] ||= adminEnv["PUBLIC_SITE_URL"] || "";
    process.env["PHP_MAILER_URL"] ||= adminEnv["PHP_MAILER_URL"] || "";
    process.env["PHP_MAILER_TOKEN"] ||= adminEnv["PHP_MAILER_TOKEN"] || "";
  }

  return {
    plugins: [
      tanstackStart({ server: { entry: "server" } }),
      ...(command === "build" ? [nitro({ preset: nitroPreset })] : []),
      react(),
      tailwindcss(),
    ],
    resolve: {
      alias: {
        "@": fileURLToPath(new URL("./src", import.meta.url)),
      },
      dedupe: ["react", "react-dom", "react/jsx-runtime"],
    },
    server: {
      host: "::",
      port: 8080,
      watch: {
        ignored: ["**/.output/**", "**/.vercel/**"],
      },
    },
  };
});
