import React from "react";
import Layout from "@theme/Layout";
import Link from "@docusaurus/Link";

export default function Home(): React.JSX.Element {
  return (
    <Layout
      title="Platform"
      description="Gitea, Coolify und Uptime Kuma auf TEST; Fischer Portal als Compose-Stack auf PROD"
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
          Eine kleine Plattform für TEST und PROD: Gitea, Coolify, Uptime Kuma und optional Sentry
          auf TEST; das Fischer Portal als Docker-Compose-Stack auf PROD.
        </p>
        <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap", justifyContent: "center" }}>
          <Link className="button button--primary button--lg" to="/docs/intro">
            Dokumentation
          </Link>
          <Link className="button button--secondary button--lg" to="/docs/status">
            Status &amp; offene Punkte
          </Link>
          <Link className="button button--secondary button--lg" to="/docs/architecture">
            Architektur
          </Link>
        </div>
      </main>
    </Layout>
  );
}
