import type { SidebarsConfig } from "@docusaurus/plugin-content-docs";

const sidebars: SidebarsConfig = {
  mainSidebar: [
    "intro",
    "architecture",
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
        "workflows/backup-restore",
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
        "operations/dns-tls",
        "operations/dns-wildcard",
        "operations/upgrade",
        "operations/security",
        "operations/host-changes",
        "operations/production",
        "operations/cheatsheet",
        "operations/verification",
        "operations/troubleshooting",
      ],
    },
    "testing",
    "roadmap",
    "adr/index",
  ],
};

export default sidebars;
