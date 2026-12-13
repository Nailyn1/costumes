import { defineConfig } from "typed-openapi";

export default defineConfig({
  input: "./api-spec/tsp-output/schema/openapi.yaml",
  output: "./src/openapi-client.ts",
  runtime: "zod",
  client: "promise",
  validation: "strict",
  validateSide: "both",
  schemaNaming: "always-name",
  // Socket.IO payloads are declared in TypeSpec but have no HTTP references.
  schemaPatterns: [
    "^Broadcasts[._](BroadcastProgressEvent|NotificationStatusUpdatedEvent)$",
  ],
  openapi: { additionalPropertiesDefault: true },
  runtimeTypes: false,
  format: true,
});
