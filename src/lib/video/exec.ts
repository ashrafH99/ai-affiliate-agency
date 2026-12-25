import { spawn } from "node:child_process";

export function exec(cmd: string, args: string[], timeoutMs = 8 * 60_000): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    const timer = setTimeout(() => p.kill("SIGKILL"), timeoutMs);
    p.stdout.on("data", (d) => (stdout += d));
    p.stderr.on("data", (d) => (stderr = (stderr + d).slice(-40_000)));
    p.on("error", (e) => { clearTimeout(timer); reject((e as NodeJS.ErrnoException).code === "ENOENT" ? new Error(`${cmd} is not installed on the worker.`) : e); });
    p.on("close", (code, signal) => {
      clearTimeout(timer);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${cmd} failed (${signal ?? code}): ${stderr.trim().split("\n").slice(-4).join(" | ").slice(0, 600)}`));
    });
  });
}
export const ffmpeg = (args: string[]) => exec("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args]);

export async function mediaDuration(file: string): Promise<number> {
  const { stdout } = await exec("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  const n = Number(stdout.trim());
  if (!(n > 0)) throw new Error("Could not measure the media duration.");
  return n;
}
