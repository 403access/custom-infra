import type { SidebarsConfig } from "@docusaurus/plugin-content-docs";

const sidebars: SidebarsConfig = {
  mainSidebar: [
    "intro",
    "architecture",
    "status",
    "installation",
    "configuration",
    {
      type: "category",
      label: "Workflows",
      link: { type: "doc", id: "workflows/index" },
      items: [
        "workflows/push-to-deploy",
        "workflows/dev-to-prod",
        "workflows/monitoring-alerting",
        "workflows/sentry-error-triage",
        "workflows/onboarding-access",
        "workflows/incident-response",
        "workflows/secret-rotation",
      ],
    },
    {
      type: "category",
      label: "Betrieb",
      items: [
        "operations/backup",
        "operations/email",
        "operations/production",
        "operations/data-storage",
        "operations/previews",
        "operations/wildcard-tls",
        "operations/dns-tls",
        "operations/dns-wildcard",
        "operations/upgrade",
        "operations/security",
        "operations/host-changes",
        "operations/vpn-macos",
        "operations/cheatsheet",
        "operations/verification",
        "operations/troubleshooting",
        "operations/migration-test-consolidation",
      ],
    },
    "testing",
    "roadmap",
    {
      type: "category",
      label: "Architekturentscheidungen",
      link: { type: "doc", id: "adr/index" },
      items: [
        "adr/kuma-outside-coolify",
        "adr/separate-dev-prod",
        "adr/declarative-desired-state",
        "adr/self-hosted-sentry",
        "adr/bun-typescript",
        "adr/consolidate-test-onto-prod-host",
      ],
    },
  ],
};

export default sidebars;
