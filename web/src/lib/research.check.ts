// The browser's research check against a report the agent's own canonical() wrote (non-ASCII text, a negative trend
// that needs rounding toward zero, a capped trend, a NAV premium, an AI proposal pulled back by the bounds).
//   node web/src/lib/research.check.ts
import assert from "node:assert/strict";
import { checkReport, readReport, scoreV1, type Report } from "./research.ts";

const bytes = Uint8Array.from(Buffer.from("eyJiYXNlbGluZUJwcyI6eyJBQVBMIjo0MDAwLCJOVkRBIjozMzc3fSwiYm91bmRzIjp7IkFBUEwiOnsibWF4QnBzIjo0MDAwLCJtaW5CcHMiOjEwMDB9LCJOVkRBIjp7Im1heEJwcyI6NDAwMCwibWluQnBzIjoxMDAwfX0sImNoYWluSWQiOjg0NTMyLCJjcmVhdGVkQXQiOiIyMDI2LTEyLTAyVDAzOjAwOjAwWiIsImd1YXJkIjoiMHg1REUwOWI5NGYzMDEzOEQ2NTk2OTA0YTU4MzNiMkFkNDE2MTIxNzQxIiwibGxtIjp7Im1vZGVsIjpudWxsLCJwcm92aWRlciI6bnVsbH0sImxsbUJhbmRCcHMiOjEwMDAsImxsbVByb3Bvc2FsQnBzIjp7IkFBUEwiOjIwMDAsIk5WREEiOjQzMDB9LCJyZWFzb25zIjp7IkFBUEwiOnsic291cmNlcyI6W10sInRleHQiOiJObyBtb2RlbCBhdHRhY2hlZDogdGhlIHNjb3JlLXYxIGJhc2VsaW5lIGlzIHRoZSBwcm9wb3NhbC4ifSwiTlZEQSI6eyJzb3VyY2VzIjpbXSwidGV4dCI6Ik5vIG1vZGVsIGF0dGFjaGVkOiB0aGUgc2NvcmUtdjEgYmFzZWxpbmUgaXMgdGhlIHByb3Bvc2FsLiJ9fSwic2NoZW1hIjoicGFuZ28ucmVzZWFyY2gudjEiLCJzY29yaW5nVmVyc2lvbiI6InNjb3JlLXYxIiwic2lnbmFscyI6W3siY29ycG9yYXRlQWN0aW9uIjp7ImVmZmVjdGl2ZUF0IjowLCJuZXdVSU11bHRpcGxpZXIiOiIxMDAwMDAwMDAwMDAwMDAwMDAwIiwicGVuZGluZyI6ZmFsc2V9LCJmZWVkTW9tZW50dW0iOnsiY2hhbmdlQnBzIjotMTIzNywic291cmNlIjoibWFpbm5ldCBmZWVkIHgiLCJzdGF0dXMiOiJvayIsIndpbmRvdyI6IjdkIn0sIm5hdlByZW1pdW0iOnsiYnBzIjpudWxsLCJyZWFzb24iOiJhcGkuY29pbmJhc2UuY29tIHVucmVhY2hhYmxlIiwic3RhdHVzIjoidW5hdmFpbGFibGUifSwibmV3cyI6W10sInRpY2tlciI6Ik5WREEiLCJ0b2tlbiI6IjB4QjIwMDAwMDAwMDAwMDAwMDAwMDAwMGJlNjI2Y0E2NUY1MTVhNzk1YyJ9LHsiY29ycG9yYXRlQWN0aW9uIjp7ImVmZmVjdGl2ZUF0IjowLCJuZXdVSU11bHRpcGxpZXIiOiIxMDAwMDAwMDAwMDAwMDAwMDAwIiwicGVuZGluZyI6ZmFsc2V9LCJmZWVkTW9tZW50dW0iOnsiY2hhbmdlQnBzIjo2NTEyLCJzb3VyY2UiOiJtYWlubmV0IGZlZWQgeSIsInN0YXR1cyI6Im9rIiwid2luZG93IjoiN2QifSwibmF2UHJlbWl1bSI6eyJicHMiOi03NSwicmVhc29uIjpudWxsLCJzdGF0dXMiOiJvayJ9LCJuZXdzIjpbXSwidGlja2VyIjoiQUFQTCIsInRva2VuIjoiMHhiMjAwMDAwMDAwMDAwMDAwMDAwMDAwQzEyOTU2OEQ1RmY1NmZBYUIwIn1dLCJ0aGVzaXMiOnsiQUFQTCI6IiIsIk5WREEiOiJQcml4IHN0YWJsZSDigJQgY2Fmw6kg4piVIn0sIndlaWdodHNCcHMiOnsiQUFQTCI6MzAwMCwiTlZEQSI6NDAwMH19", "base64"));
const PY_HASH = "0x1e315e21c27e010b66c705e7847a0820d0807ad2af08f5acd01251338986b718";
const ok = (label: string, f: () => void) => {
  try {
    f();
    console.log(`ok   ${label}`);
  } catch (e) {
    console.log(`FAIL ${label}: ${(e as Error).message.split("\n")[0]}`);
    process.exitCode = 1;
  }
};
const got = readReport(bytes);
const r = got.status === "fetched" ? got.report! : (null as never);
ok("hash of the bytes as received equals the agent's keccak", () => assert.equal(got.status === "fetched" && got.hash, PY_HASH));
ok("report parses from the same bytes, non-ASCII intact", () => assert.equal(r.thesis.NVDA, "Prix stable — café ☕"));
ok("the same report formatted differently does not match: the hash covers the exact bytes", () => {
  const again = readReport(new TextEncoder().encode(JSON.stringify(r, null, 2)));
  assert.notEqual(again.status === "fetched" && again.hash, PY_HASH);
});
ok("one changed byte changes the hash", () => {
  const b = bytes.slice();
  b[b.length - 2] ^= 1;
  const x = readReport(b);
  assert.notEqual(x.status === "fetched" && x.hash, PY_HASH);
});
ok("score-v1 recomputes the agent's baseline (rounds toward zero)", () => assert.deepEqual(scoreV1(r.signals, r.bounds), { NVDA: 3377, AAPL: 4000 }));
ok("the agent's report passes every check", () => assert.deepEqual(checkReport(r), []));
const bad = (f: (x: Report) => void) => {
  const x = structuredClone(r);
  f(x);
  return checkReport(x);
};
ok("a weight outside its band is caught", () => assert.ok(bad((x) => (x.weightsBps.NVDA = 1000)).includes("NVDA outside its band")));
ok("a weight outside the bounds is caught", () => assert.ok(bad((x) => ((x.weightsBps.AAPL = 4200), (x.llmBandBps = 5000))).includes("AAPL outside the bounds")));
ok("a baseline that does not recompute is caught", () => assert.ok(bad((x) => (x.baselineBps.NVDA = 3376)).includes("baseline does not recompute")));
ok("weights over 100% are caught", () => assert.ok(bad((x) => ((x.weightsBps = { NVDA: 4000, AAPL: 4000, X: 3000 }), (x.baselineBps.X = 3000), (x.bounds.X = { minBps: 0, maxBps: 4000 }))).includes("weights sum over 100%")));
ok("bytes that are not a report still get a hash, and no report", () => {
  const x = readReport(new TextEncoder().encode("not json"));
  assert.ok(x.status === "fetched" && x.report === null && x.hash.startsWith("0x"));
});
