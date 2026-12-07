// node web/src/lib/guard.check.ts : the copy the /guard page shows must equal the deployed contract's source.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8").replace(/\r\n/g, "\n");
assert.equal(read("../app/guard/PangoGuard.sol"), read("../../../contracts/src/PangoGuard.sol"), "web/src/app/guard/PangoGuard.sol is out of date: copy contracts/src/PangoGuard.sol over it");
console.log("guard copy ok");
