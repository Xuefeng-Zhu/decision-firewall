import { ReviewHub } from "./pr.ts";
import { mkdirSync } from "node:fs";
import { createApp } from "./http.ts";
import { convexStore } from "./convex.ts";
import { sqliteStore } from "./sqlite.ts";

const convex = process.argv.includes("--convex");
const port = Number(process.env.DF_PORT ?? 4318);
mkdirSync(".local", { recursive: true });
const store = convex
  ? convexStore("http://127.0.0.1:5392")
  : sqliteStore(".local/firewall.sqlite");
const engine = convex ? "Convex" : "SQLite";
createApp(store, engine, new ReviewHub(".local/pull-requests.sqlite")).listen(
  port,
  "127.0.0.1",
  () => {
    console.log(
      `Decision Firewall · ${engine} local · http://127.0.0.1:${port}`,
    );
  },
);
