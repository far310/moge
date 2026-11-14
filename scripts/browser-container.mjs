/** Run the browser suite in Linux when macOS disallows Chromium child processes. */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import http from "node:http";

if (process.env.MOGE_BROWSER_CONTAINER === "1") {
  // localhost is a secure browser context, unlike the Docker host alias.
  const target = new URL(process.env.MOGE_PROXY_TARGET);
  function createProxy(target) {
    const proxy = http.createServer((req, res) => {
      const upstream = http.request(
        new URL(req.url, target),
        {
          method: req.method,
          headers: req.headers,
        },
        (response) => {
          res.writeHead(response.statusCode, response.headers);
          response.pipe(res);
        },
      );
      upstream.on("error", () => {
        res.writeHead(502);
        res.end("Local test server is unavailable");
      });
      req.pipe(upstream);
    });
    proxy.on("upgrade", (req, socket, head) => {
      const upstream = http.request(new URL(req.url, target), {
        headers: req.headers,
      });
      upstream.on("upgrade", (response, remote, remoteHead) => {
        socket.write(
          `HTTP/1.1 ${response.statusCode} ${response.statusMessage}\r\n`,
        );
        for (const [key, value] of Object.entries(response.headers))
          socket.write(`${key}: ${value}\r\n`);
        socket.write("\r\n");
        socket.write(remoteHead);
        remote.write(head);
        socket.pipe(remote).pipe(socket);
        socket.on("error", () => remote.destroy());
        remote.on("error", () => socket.destroy());
      });
      upstream.on("error", () => socket.destroy());
      upstream.end();
    });
    return proxy;
  }
  const port = Number(target.port || 80);
  const proxy = createProxy(target);
  await new Promise((done) => proxy.listen(port, "127.0.0.1", done));
  if (process.env.MOGE_CLOUD_FIXTURE === "1") {
    const collabPort = Number(process.env.MOGE_FIXTURE_COLLAB_PORT || 12349);
    const websocket = createProxy(
      new URL(`http://host.docker.internal:${collabPort}`),
    );
    await new Promise((done) =>
      websocket.listen(collabPort, "127.0.0.1", done),
    );
  }
  const child = spawn(
    process.execPath,
    ["node_modules/@playwright/test/cli.js", "test", ...process.argv.slice(2)],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        MOGE_BASE_URL: `http://localhost:${port}`,
        MOGE_EXTERNAL_SERVER: "1",
      },
    },
  );
  child.on("exit", (code) => process.exit(code ?? 1));
} else {
  const root = resolve(import.meta.dirname, "..");
  mkdirSync(resolve(root, "test-results"), { recursive: true });
  const mounts = [
    "node_modules",
    "tests",
    "playwright.config.ts",
    "scripts/browser-container.mjs",
  ];
  const child = spawn(
    "docker",
    [
      "run",
      "--rm",
      "--shm-size=1g",
      "-e",
      "MOGE_BROWSER_CONTAINER=1",
      "-e",
      `MOGE_CLOUD_FIXTURE=${process.env.MOGE_CLOUD_FIXTURE || ""}`,
      "-e",
      `MOGE_FIXTURE_AUTH_PORT=${process.env.MOGE_FIXTURE_AUTH_PORT || 3003}`,
      "-e",
      `MOGE_FIXTURE_COLLAB_PORT=${process.env.MOGE_FIXTURE_COLLAB_PORT || 12349}`,
      "-e",
      `MOGE_PROXY_TARGET=${process.env.MOGE_PROXY_TARGET || "http://host.docker.internal:3000"}`,
      ...mounts.flatMap((path) => [
        "-v",
        `${resolve(root, path)}:/work/${path}:ro`,
      ]),
      "-v",
      `${resolve(root, "test-results")}:/work/test-results`,
      "-w",
      "/work",
      "mcr.microsoft.com/playwright:v1.65.0-noble",
      "node",
      "scripts/browser-container.mjs",
      ...process.argv.slice(2),
    ],
    { stdio: "inherit" },
  );
  child.on("error", (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
  child.on("exit", (code) => {
    process.exitCode = code ?? 1;
  });
}
