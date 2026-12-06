import type { Config } from "@docusaurus/types";
import type { Options as PresetOptions } from "@docusaurus/preset-classic";

const config: Config = {
  title: "Platform",
  tagline: "Gitea · Coolify · Uptime Kuma · Sentry – DEV and PROD",
  favicon: "img/favicon.svg",
  url: "https://403access.github.io",
  baseUrl: "/custom-infra/",
  organizationName: "403access",
  projectName: "custom-infra",
  onBrokenLinks: "throw",
  markdown: {
    mermaid: true,
    hooks: {
      onBrokenMarkdownLinks: "throw",
    },
  },
  themes: ["@docusaurus/theme-mermaid"],
  i18n: {
    defaultLocale: "de",
    locales: ["de"],
  },
  presets: [
    [
      "classic",
      {
        docs: {
          sidebarPath: "./sidebars.ts",
          routeBasePath: "docs",
        },
        blog: false,
        theme: {
          customCss: "./src/css/custom.css",
        },
      } satisfies PresetOptions,
    ],
  ],
  themeConfig: {
    mermaid: {
      theme: { light: "neutral", dark: "dark" },
      options: {
        flowchart: { curve: "basis", htmlLabels: true },
        sequence: { mirrorActors: false },
      },
    },
    navbar: {
      title: "Platform",
      logo: { alt: "Platform", src: "img/logo.svg" },
      items: [
        { type: "docSidebar", sidebarId: "mainSidebar", position: "left", label: "Dokumentation" },
        { href: "https://gitea.example.com", label: "Gitea", position: "right" },
      ],
    },
    footer: {
      style: "dark",
      links: [
        {
          title: "Docs",
          items: [
            { label: "Installation", to: "/docs/installation" },
            { label: "Betrieb", to: "/docs/operations/backup" },
            { label: "Workflows", to: "/docs/workflows" },
          ],
        },
      ],
      copyright: `Platform documentation · ${new Date().getFullYear()}`,
    },
    prism: {
      additionalLanguages: ["bash", "yaml", "json", "typescript"],
    },
  },
};

export default config;
