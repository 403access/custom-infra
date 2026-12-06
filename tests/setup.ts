// Global test setup. Kept deliberately small: tests must run on Windows, Linux and CI
// without Docker, network access or a populated environment.
process.env.TZ = "UTC";
