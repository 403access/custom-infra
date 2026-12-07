import type { Config } from "@docusaurus/types";
import type { Options as PresetOptions } from "@docusaurus/preset-classic";

/** Canonical project links, kept in one place so the navbar and footer cannot drift apart. */
const repoUrl = "https://github.com/403access/custom-infra";
const giteaUrl = "https://gitea.servicetest.richard-fischer.de";

const config: Config = {
  title: "Platform",
  tagline: "Gitea · Coolify · Uptime Kuma · Sentry – TEST und PROD",
  favicon: "img/favicon.svg",
  url: "https://403access.github.io",
  baseUrl: "/custom-infra/",
  organizationName: "403access",
  projectName: "custom-infra",
  onBrokenLinks: "throw",
  onBrokenAnchors: "throw",
  markdown: {
    mermaid: true,
    hooks: {
      onBrokenMarkdownLinks: "throw",
      onBrokenMarkdownImages: "throw",
    },
  },
  themes: [
    "@docusaurus/theme-mermaid",
    [
      require.resolve("@easyops-cn/docusaurus-search-local"),
      {
        hashed: true,
        language: ["de"],
        indexBlog: false,
        docsRouteBasePath: "/docs",
        highlightSearchTermsOnTargetPage: true,
        explicitSearchResultPath: true,
      },
    ],
  ],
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
          editUrl: `${repoUrl}/edit/main/docs-site/`,
          breadcrumbs: true,
        },
        blog: false,
        theme: {
          customCss: "./src/css/custom.css",
        },
      } satisfies PresetOptions,
    ],
  ],
  themeConfig: {
    docs: {
      sidebar: {
        hideable: true,
        autoCollapseCategories: true,
      },
    },
    image: "img/social-card.png",
    metadata: [
      {
        name: "description",
        content:
          "Betriebsdokumentation der Fischer-Plattform: Gitea, Coolify und Uptime Kuma auf TEST sowie das Portal auf PROD.",
      },
      {
        name: "keywords",
        content: "Gitea, Coolify, Uptime Kuma, Sentry, Docusaurus, PROD, TEST, Fischer Portal",
      },
    ],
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
        { to: "/docs/status", label: "Status", position: "left" },
        { href: giteaUrl, label: "Gitea (TEST)", position: "right" },
        { href: repoUrl, label: "GitHub", position: "right" },
      ],
    },
    footer: {
      style: "dark",
      links: [
        {
          title: "Docs",
          items: [
            { label: "Überblick", to: "/docs/intro" },
            { label: "Architektur", to: "/docs/architecture" },
            { label: "Installation", to: "/docs/installation" },
            { label: "Betrieb", to: "/docs/operations/backup" },
            { label: "Workflows", to: "/docs/workflows" },
          ],
        },
        {
          title: "Projekt",
          items: [
            { label: "Status & offene Punkte", to: "/docs/status" },
            { label: "Roadmap", to: "/docs/roadmap" },
            { label: "GitHub-Repository", href: repoUrl },
            { label: "Gitea (TEST)", href: giteaUrl },
          ],
        },
      ],
      copyright: `Platform documentation · ${new Date().getFullYear()}`,
    },
    tableOfContents: {
      minHeadingLevel: 2,
      maxHeadingLevel: 4,
    },
    prism: {
      additionalLanguages: ["bash", "yaml", "json", "typescript", "ini", "docker", "diff"],
    },
  },
};

export default config;
