// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// The standalone server over a temporary fixture home at the fixed clock, for
// the scripts that take the docs' screenshots. serve.mts refuses a HOME that is
// not an `aca-e2e-` temporary folder, so nothing on the machine is read.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { FIXTURE_NOW } from "./fixture-clock.ts";

export interface ScreenshotServer {
  port: number;
  home: string;
  stop(): void;
}

export interface ScreenshotServerOptions {
  // The demo home: ids the price book prices and titles that read like use, not like test data.
  demo?: boolean;
  // Adds the two Copilot audit sessions (a failed call, a subagent run).
  auditSessions?: boolean;
}

const webDir = path.resolve(import.meta.dirname, "../..");

export async function startScreenshotServer(options: ScreenshotServerOptions = {}): Promise<ScreenshotServer> {
  const home = mkdtempSync(path.join(os.tmpdir(), "aca-e2e-"));
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, AGENT_COST_ANALYZER_NOW: FIXTURE_NOW };
  if (options.demo) env.AGENT_COST_E2E_DEMO = "1";
  if (options.auditSessions) env.AGENT_COST_E2E_AUDIT_SESSIONS = "1";
  for (const name of ["XDG_CONFIG_HOME", "APPDATA", "COPILOT_HOME"]) delete env[name];
  const child = spawn(path.resolve(webDir, "../../node_modules/.bin/tsx"), ["e2e/support/serve.mts"], { cwd: webDir, env, stdio: ["ignore", "pipe", "inherit"] });
  const port = await new Promise<number>((resolve, reject) => {
    child.once("exit", (code) => reject(new Error(`serve.mts exited with ${code} before listening`)));
    createInterface({ input: child.stdout! }).on("line", (line) => {
      if (line.startsWith("{")) resolve((JSON.parse(line) as { port: number }).port);
    });
  });
  return {
    port,
    home,
    stop() {
      child.kill("SIGTERM");
      rmSync(home, { recursive: true, force: true });
    },
  };
}
