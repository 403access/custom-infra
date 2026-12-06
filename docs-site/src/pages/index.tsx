import React from "react";
import Layout from "@theme/Layout";
import Link from "@docusaurus/Link";

export default function Home(): React.JSX.Element {
  return (
    <Layout
      title="Platform"
      description="Gitea, Coolify, Uptime Kuma und Sentry auf getrennten DEV- und PROD-Servern"
    >
      <main
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          minHeight: "60vh",
          padding: "2rem",
          textAlign: "center",
        }}
      >
        <h1>Platform</h1>
        <p style={{ maxWidth: 720, fontSize: "1.15rem" }}>
          Gitea, Coolify, Uptime Kuma und self-hosted Sentry – minimal, reproduzierbar und mit
          strikter Trennung zwischen DEV und PROD.
        </p>
        <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap", justifyContent: "center" }}>
          <Link className="button button--primary button--lg" to="/docs/intro">
            Dokumentation
          </Link>
          <Link className="button button--secondary button--lg" to="/docs/installation">
            Installation
          </Link>
        </div>
      </main>
    </Layout>
  );
}
