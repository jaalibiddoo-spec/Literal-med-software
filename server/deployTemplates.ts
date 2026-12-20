export interface GeneratedDeployFile {
  path: string;
  content: string;
  description: string;
  target: 'render' | 'docker' | 'vscode' | 'github' | 'npm' | 'pwa';
}

export function getGeneratedDeployFiles(): GeneratedDeployFile[] {
  return [
    {
      path: 'render.yaml',
      target: 'render',
      description: 'Render Blueprint for one-click web service deployment.',
      content: `services:
  - type: web
    name: qubee-fidel-studio
    runtime: node
    plan: starter
    buildCommand: npm install && npm run build
    startCommand: npx tsx server.ts
    healthCheckPath: /api/health
    envVars:
      - key: NODE_ENV
        value: production
      - key: PORT
        value: 3000
      - key: GEMINI_API_KEY
        sync: false
      - key: APP_URL
        sync: false
      - key: GITHUB_CLIENT_ID
        sync: false
      - key: GITHUB_CLIENT_SECRET
        sync: false
`,
    },
    {
      path: 'Dockerfile',
      target: 'docker',
      description: 'Production multi-stage Node 22 container image (non-root user).',
      content: `FROM node:22-alpine AS build
WORKDIR /app
COPY package.json ./
RUN npm install
COPY . .
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
COPY --from=build /app/package.json ./
RUN npm install --omit=dev && npm install --no-save tsx && addgroup -S app && adduser -S app -G app
COPY --from=build /app/dist ./dist
COPY --from=build /app/server.ts ./server.ts
COPY --from=build /app/server ./server
COPY --from=build /app/public ./public
RUN chown -R app:app /app
USER app
EXPOSE 3000
CMD ["./node_modules/.bin/tsx", "server.ts"]
`,
    },
    {
      path: '.dockerignore',
      target: 'docker',
      description: 'Prevents node_modules, local secrets, and build artifacts from entering image layers.',
      content: `node_modules
dist
.git
.env
.env.*
!.env.example
*.log
*.pem
*.key
`,
    },
    {
      path: '.github/workflows/ci.yml',
      target: 'github',
      description: 'GitHub Actions CI workflow running typecheck and production build on every push.',
      content: `name: CI Build & Typecheck

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '22'
      - run: npm install
      - run: npm run lint
      - run: npm run build
`,
    },
    {
      path: '.vscode/settings.json',
      target: 'vscode',
      description: 'Pre-configured VS Code editor formatting, TypeScript, and search defaults.',
      content: `{
  "editor.formatOnSave": true,
  "editor.tabSize": 2,
  "typescript.tsdk": "node_modules/typescript/lib",
  "search.exclude": {
    "**/node_modules": true,
    "**/dist": true
  },
  "files.exclude": {
    "**/.git": true
  }
}
`,
    },
    {
      path: '.vscode/extensions.json',
      target: 'vscode',
      description: 'Recommended VS Code extensions for React, Tailwind, TypeScript, and Docker.',
      content: `{
  "recommendations": [
    "dbaeumer.vscode-eslint",
    "esbenp.prettier-vscode",
    "bradlc.vscode-tailwindcss",
    "ms-azuretools.vscode-docker",
    "eamodio.gitlens"
  ]
}
`,
    },
    {
      path: '.vscode/launch.json',
      target: 'vscode',
      description: 'VS Code F5 debug configuration for the Express + Vite server.',
      content: `{
  "version": "0.2.0",
  "configurations": [
    {
      "name": "Run Full-Stack Server (tsx server.ts)",
      "type": "node",
      "request": "launch",
      "runtimeExecutable": "npm",
      "runtimeArgs": ["run", "dev"],
      "console": "integratedTerminal",
      "internalConsoleOptions": "neverOpen"
    }
  ]
}
`,
    },
    {
      path: '.vscode/tasks.json',
      target: 'vscode',
      description: 'One-click VS Code tasks for install, lint, build, and preview.',
      content: `{
  "version": "2.0.0",
  "tasks": [
    { "label": "npm: install", "type": "shell", "command": "npm install" },
    { "label": "npm: dev", "type": "shell", "command": "npm run dev", "isBackground": true },
    { "label": "npm: lint", "type": "shell", "command": "npm run lint" },
    { "label": "npm: build", "type": "shell", "command": "npm run build" }
  ]
}
`,
    },
    {
      path: 'README-DEPLOY.md',
      target: 'npm',
      description: 'Step-by-step deployment checklist for GitHub, Render, VS Code, npm, React/Vite, and PWA.',
      content: `# Qubee & Fidel Studio — Deployment Guide

## 1. Local / VS Code Setup
\`\`\`bash
npm install
cp .env.example .env
# Fill GEMINI_API_KEY and optional OAuth values in .env
npm run dev
\`\`\`
Open http://localhost:3000 (or press **F5** inside VS Code).

## 2. Typecheck & Production Build (React / Vite / PWA)
\`\`\`bash
npm run lint
npm run build
npx tsx server.ts
\`\`\`
The production bundle includes \`manifest.webmanifest\`, service worker caching, and installable PWA icons via \`vite-plugin-pwa\`.

## 3. GitHub Repository & CI
1. Push this codebase to GitHub directly from the **Code & Deploy Studio** tab (after connecting your GitHub account), or via git CLI:
   \`\`\`bash
   git init && git add . && git commit -m "Initial deploy"
   git branch -M main
   git remote add origin https://github.com/<your-user>/<your-repo>.git
   git push -u origin main
   \`\`\`
2. GitHub Actions (\`.github/workflows/ci.yml\`) automatically runs \`npm run lint\` and \`npm run build\`.

## 4. One-Click Deploy to Render
Once pushed to GitHub, open:
\`https://render.com/deploy?repo=https://github.com/<your-user>/<your-repo>\`
Render reads \`render.yaml\`, sets up the web service, health check (\`/api/health\`), and prompts you for secret env vars.
`,
    },
  ];
}
