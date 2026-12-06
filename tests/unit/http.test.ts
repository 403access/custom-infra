import { afterEach, describe, expect, test } from "bun:test";
import { HttpClient, HttpError, getWithRetry } from "../../src/lib/http.ts";

let server: ReturnType<typeof Bun.serve> | undefined;

afterEach(() => {
  server?.stop(true);
  server = undefined;
});

function start(handler: (request: Request) => Response | Promise<Response>) {
  server = Bun.serve({ port: 0, fetch: handler });
  return `http://127.0.0.1:${server.port}`;
}

describe("HttpClient", () => {
  test("sends JSON and parses JSON responses", async () => {
    let seen: unknown;
    const baseUrl = start(async (request) => {
      seen = await request.json();
      return Response.json({ ok: true }, { status: 201 });
    });
    const client = new HttpClient({ baseUrl });
    const response = await client.post<{ ok: boolean }>("/things", { name: "x" }, [201]);
    expect(response.status).toBe(201);
    expect(response.body.ok).toBe(true);
    expect(seen).toEqual({ name: "x" });
  });

  test("adds basic auth and bearer tokens", async () => {
    const headers: string[] = [];
    const baseUrl = start((request) => {
      headers.push(request.headers.get("authorization") ?? "");
      return Response.json({});
    });
    await new HttpClient({
      baseUrl,
      basicAuth: { username: "admin", password: "secret" },
    }).get("/a");
    await new HttpClient({ baseUrl, bearerToken: "token" }).get("/b");
    expect(headers[0]).toBe(`Basic ${btoa("admin:secret")}`);
    expect(headers[1]).toBe("Bearer token");
  });

  test("throws HttpError with status and body", async () => {
    const baseUrl = start(() => Response.json({ error: "nope" }, { status: 401 }));
    const client = new HttpClient({ baseUrl });
    try {
      await client.get("/protected");
      throw new Error("should have failed");
    } catch (error) {
      expect(error).toBeInstanceOf(HttpError);
      expect((error as HttpError).status).toBe(401);
      expect((error as HttpError).body).toContain("nope");
    }
  });

  test("expect allows expected error statuses without throwing", async () => {
    const baseUrl = start(() => Response.json({ detail: "not found" }, { status: 404 }));
    const client = new HttpClient({ baseUrl });
    const response = await client.request<{ detail: string }>("GET", "/missing", { expect: [404] });
    expect(response.status).toBe(404);
    expect(response.body.detail).toBe("not found");
  });

  test("retries idempotent GETs on 5xx", async () => {
    let calls = 0;
    const baseUrl = start(() => {
      calls += 1;
      return calls < 3 ? new Response("busy", { status: 503 }) : Response.json({ ok: true });
    });
    const client = new HttpClient({ baseUrl });
    const response = await getWithRetry<{ ok: boolean }>(client, "/eventual", 3);
    expect(response.body.ok).toBe(true);
    expect(calls).toBe(3);
  });

  test("does not retry non-5xx errors", async () => {
    let calls = 0;
    const baseUrl = start(() => {
      calls += 1;
      return new Response("no", { status: 400 });
    });
    const client = new HttpClient({ baseUrl });
    await expect(getWithRetry(client, "/bad", 3)).rejects.toBeInstanceOf(HttpError);
    expect(calls).toBe(1);
  });
});
