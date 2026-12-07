import { expect, test } from "bun:test";

const enabled = process.env.E2E === "1";

if (!enabled) {
  test.skip("live deployments: TEST (develop) and PROD (main) return 200", () => {});
} else {
  test("live deployments: TEST (develop) and PROD (main) return 200", async () => {
    const checks = [
      ["TEST/develop", "https://servicetest.richard-fischer.de/"],
      ["PROD/main", "https://service.richard-fischer.de/"],
    ] as const;

    const results = await Promise.all(
      checks.map(async ([name, url]) => {
        try {
          const response = await fetch(url, {
            redirect: "follow",
            signal: AbortSignal.timeout(20_000),
          });
          return { name, url, status: response.status, ok: response.status === 200 };
        } catch (error) {
          return { name, url, status: 0, ok: false, error: (error as Error).message };
        }
      }),
    );

    for (const result of results) {
      console.log(
        `${result.ok ? "OK  " : "FAIL"} ${result.name} ${result.status} ${result.url}${
          "error" in result ? ` (${result.error})` : ""
        }`,
      );
    }

    expect(results.filter((result) => !result.ok)).toEqual([]);
  });
}
