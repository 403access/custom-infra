import { expect, test } from "bun:test";
import { type Entry, page, previewUrl } from "../../deploy/intern/history-server.ts";

const base: Entry = {
  ts: "2026-12-09T12:00:00+01:00",
  target: "preview-11",
  commit: "abcdef1234567",
  build: "ok",
  coolify: "ok",
};

test("preview targets link to the live preview", () => {
  expect(previewUrl("preview-11")).toBe("https://pr-11.servicetest.richard-fischer.de/");
  const html = page([base]);
  expect(html).toContain(
    '<a href="https://pr-11.servicetest.richard-fischer.de/">preview-11</a>',
  );
});

test("non-preview targets stay plain text", () => {
  expect(previewUrl("prod")).toBeNull();
  const html = page([{ ...base, target: "prod" }]);
  expect(html).toContain("<td>prod</td>");
  expect(html).not.toContain("pr-11");
});

test("the preview domain is configurable", () => {
  expect(previewUrl("preview-7", "example.test")).toBe("https://pr-7.example.test/");
});

test("history values are escaped", () => {
  const html = page([{ ...base, target: "preview-<img>" }]);
  expect(html).toContain("preview-&lt;img&gt;");
  expect(html).not.toContain("<img>");
});
