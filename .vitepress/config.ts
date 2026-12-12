import { defineConfig } from 'vitepress'

const repository = 'https://github.com/Kevinjohn/oss-adonisjs-audit-log'

export default defineConfig({
  srcDir: 'docs',
  outDir: 'docs/.vitepress/dist',
  cacheDir: 'docs/.vitepress/cache',
  title: 'AdonisJS Audit Log',
  description:
    'Explicit transactional security and domain audit logging for AdonisJS 7 and Lucid on SQLite and PostgreSQL 16',
  base: '/oss-adonisjs-audit-log/',
  cleanUrls: true,
  lastUpdated: true,
  rewrites: { 'README.md': 'index.md', 'reference/README.md': 'reference/index.md' },
  transformPageData(pageData) {
    if (pageData.relativePath.startsWith('reference/api/')) {
      pageData.frontmatter.editLink = false
    }
  },
  themeConfig: {
    search: { provider: 'local' },
    socialLinks: [{ icon: 'github', link: repository }],
    editLink: { pattern: `${repository}/edit/main/docs/:path` },
    nav: [
      { text: 'Guide', link: '/guide/getting-started' },
      { text: 'Suite Integration', link: '/guide/suite-integration' },
      { text: 'API Reference', link: '/reference/' },
    ],
    sidebar: [
      {
        text: 'Guide',
        items: [
          { text: 'Getting Started', link: '/guide/getting-started' },
          { text: 'Suite Integration', link: '/guide/suite-integration' },
          { text: 'Querying, Exporting & Pruning', link: '/guide/pruning-and-querying' },
          { text: 'Security & Redaction', link: '/guide/security-and-redaction' },
          { text: 'Schema & Operations', link: '/guide/schema-and-operations' },
        ],
      },
      {
        text: 'Reference',
        items: [
          { text: 'Overview', link: '/reference/' },
          { text: 'Generated API', link: '/reference/api/' },
        ],
      },
    ],
  },
})
