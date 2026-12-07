import { expect, test } from "bun:test";

const pr = process.env.PREVIEW_PR;
const domain = process.env.PREVIEW_DOMAIN ?? "servicetest.richard-fischer.de";
const enabled = process.env.E2E === "1" && Boolean(pr);

if (!enabled) {
  test.skip("live preview: PREVIEW_PR and E2E=1 required", () => {});
} else {
  test(`live preview: PR ${pr} answers with 200`, async () => {
    const url = `https://pr-${pr}.${domain}/`;
    const response = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(20_000),
    });
    console.log(`${response.status === 200 ? "OK  " : "FAIL"} ${response.status} ${url}`);
    expect(response.status).toBe(200);
  });
}
