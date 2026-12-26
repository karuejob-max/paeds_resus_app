import assert from "node:assert/strict";
import test from "node:test";
import { assertStagingDatabaseUrl } from "./guard.mjs";

test("accepts a local staging database", () => {
  assert.equal(assertStagingDatabaseUrl("mysql://u:p@127.0.0.1:3310/paeds_staging_main").database, "paeds_staging_main");
});

test("refuses anything that could be live", () => {
  for (const url of [
    undefined,
    "mysql://u:p@db-x.aivencloud.com:123/paeds_staging",
    "mysql://u:p@10.0.0.5/paeds_staging",
    "mysql://u:p@127.0.0.1/defaultdb",
    "mysql://u:p@127.0.0.1/paeds_staging?host=example.com",
    "mysql://u:p@localhost.example.com/paeds_staging",
  ]) {
    assert.throws(() => assertStagingDatabaseUrl(url), /REFUSED/, String(url));
  }
});
