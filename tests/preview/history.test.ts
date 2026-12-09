import { expect, test } from "bun:test";
import {
  type Entry,
  type PageMeta,
  page,
  previewPr,
  previewUrl,
} from "../../deploy/intern/history-server.ts";

const base: Entry = {
  ts: "2026-12-09T12:00:00+01:00",
  target: "preview-11",
  commit: "abcdef1234567",
  build: "ok",
  coolify: "ok",
};

const meta = (overrides: Partial<PageMeta> = {}): PageMeta => ({
  previews: overrides.previews ?? new Map(),
  pulls: overrides.pulls ?? new Map(),
});

test("preview targets link to the live preview", () => {
  expect(previewUrl("preview-11")).toBe("https://pr-11.servicetest.richard-fischer.de/");
  const html = page([base]);
  expect(html).toContain(
    '<a href="https://pr-11.servicetest.richard-fischer.de/">preview-11</a>',
  );
});

test("preview availability and PR state are rendered", () => {
  const html = page(
    [base],
    meta({
      previews: new Map([
        [11, { pr: 11, url: "https://pr-11.servicetest.richard-fischer.de/", state: "live" }],
      ]),
      pulls: new Map([
        [
          11,
          {
            number: 11,
            state: "merged",
            title: "Example PR",
            url: "http://gitea.intern.richard-fischer.de/Richard-Fischer/fischer-portal/pulls/11",
          },
        ],
      ]),
    }),
  );

  expect(html).toContain('<span class="badge live">live</span>');
  expect(html).toContain("#11 merged");
  expect(html).toContain("<details>");
  expect(html).toContain('<span class="muted">Build</span>');
  expect(html).toContain('<span class="muted">Coolify</span>');
});

test("removed previews are shown as removed", () => {
  const html = page(
    [{ ...base, build: "remove", commit: "-" }],
    meta({
      previews: new Map([
        [11, { pr: 11, url: "https://pr-11.servicetest.richard-fischer.de/", state: "removed" }],
      ]),
      pulls: new Map([[11, { number: 11, state: "merged" }]]),
    }),
  );

  expect(html).toContain('<span class="badge removed">removed</span>');
  expect(html).toContain('<summary class="removed">removed</summary>');
});

test("non-preview targets stay plain text", () => {
  expect(previewPr("prod")).toBeNull();
  const html = page([{ ...base, target: "prod" }]);
  expect(html).toContain("<td>prod</td>");
  expect(html).not.toContain("pr-11");
});

test("preview ids and domains are parsed", () => {
  expect(previewPr("preview-7")).toBe(7);
  expect(previewUrl("preview-7", "example.test")).toBe("https://pr-7.example.test/");
});

test("history values are escaped", () => {
  const html = page([{ ...base, target: "preview-<img>" }]);
  expect(html).toContain("preview-&lt;img&gt;");
  expect(html).not.toContain("<img>");
});
