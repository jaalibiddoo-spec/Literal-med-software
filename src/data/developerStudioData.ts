export type DevTrackCategory = 'Frontend' | 'Backend' | 'Database' | 'Systems' | 'DevOps';

export interface DevLanguageTrack {
  id: string;
  name: string;
  category: DevTrackCategory;
  level: 'Core' | 'Intermediate' | 'Advanced';
  tagline: string;
  usedFor: string[];
  topics: string[];
  snippetTitle: string;
  snippetCode: string;
  pitfalls: string[];
  starterProjects: string[];
}

export interface DevReadingItem {
  id: string;
  title: string;
  source: string;
  url: string;
  category: 'Frontend' | 'Backend' | 'Databases' | 'Architecture' | 'Security' | 'DevOps' | 'Algorithms';
  format: 'Official Docs' | 'Handbook' | 'Guide' | 'Interactive';
  summary: string;
  estimatedRead: string;
}

export interface DevBuiltInGuide {
  id: string;
  title: string;
  category: string;
  readTime: string;
  summary: string;
  sections: Array<{
    heading: string;
    body: string;
    code?: string;
    bullets?: string[];
  }>;
}

export interface HttpStatusRef {
  code: number;
  label: string;
  group: '2xx Success' | '3xx Redirect' | '4xx Client Error' | '5xx Server Error';
  meaning: string;
}

export const DEV_LANGUAGE_TRACKS: DevLanguageTrack[] = [
  {
    id: 'typescript',
    name: 'JavaScript & TypeScript',
    category: 'Frontend',
    level: 'Core',
    tagline: 'End-to-end language of modern web UIs, Node.js APIs, and full-stack apps.',
    usedFor: ['React / Next.js UIs', 'Express / Fastify APIs', 'CLI & Build Tooling', 'Edge Functions'],
    topics: [
      'Primitives, closures, lexical scope & this binding',
      'Event loop, microtasks, Promises & async/await',
      'Array methods (map, filter, reduce, flatMap) & immutability',
      'TypeScript unions, discriminated unions, generics & type guards',
      'Utility types (Partial, Pick, Omit, Record, ReturnType)',
      'ES Modules, tree-shaking & bundling fundamentals',
      'Error handling patterns with Result objects & AbortController',
      'Strict null checks & runtime validation (e.g. Zod)',
    ],
    snippetTitle: 'Discriminated Union + Exhaustive Check',
    snippetCode: `type ApiState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | { status: 'error'; message: string };

function renderStatus<T>(state: ApiState<T>): string {
  switch (state.status) {
    case 'idle': return 'Ready';
    case 'loading': return 'Fetching...';
    case 'success': return \`Loaded: \${JSON.stringify(state.data)}\`;
    case 'error': return \`Error: \${state.message}\`;
    default: {
      const _exhaustive: never = state;
      return _exhaustive;
    }
  }
}`,
    pitfalls: [
      'Using `any` disables safety; prefer `unknown` with type narrowing.',
      'Forgetting `await` inside loops or accidentally firing unhandled promise rejections.',
      'Mutating React state arrays/objects in place instead of creating new references.',
    ],
    starterProjects: [
      'Task & sprint tracker with drag/drop and localStorage persistence',
      'Full-stack Express + React REST API with validation and pagination',
      'Typed webhook inspector and event replay dashboard',
    ],
  },
  {
    id: 'html-css-tailwind',
    name: 'HTML5, CSS3 & Tailwind',
    category: 'Frontend',
    level: 'Core',
    tagline: 'Semantic structure, accessible interfaces, responsive grids, and design systems.',
    usedFor: ['Accessible UI Architecture', 'Responsive Layouts', 'Design Tokens & Themes', 'Animations'],
    topics: [
      'Semantic HTML landmarks (header, nav, main, section, article, footer)',
      'WCAG accessibility, keyboard navigation, focus rings & ARIA roles',
      'Flexbox vs CSS Grid & responsive fluid sizing (clamp, minmax)',
      'Box model, stacking contexts (z-index) & overflow behavior',
      'CSS Custom Properties for light/dark theming',
      'Tailwind utility composition & mobile-first breakpoints',
      'Forms, native validation attributes & autocomplete UX',
      'Core Web Vitals: CLS prevention, lazy media & font loading',
    ],
    snippetTitle: 'Responsive Auto-Fit Card Grid',
    snippetCode: `<section class="mx-auto max-w-6xl px-4 py-8">
  <div class="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(260px,1fr))]">
    <article class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <h3 class="text-sm font-semibold">Semantic Card</h3>
      <p class="mt-1 text-xs text-slate-600 dark:text-slate-400">
        Fluidly reflows from 1 column on phones to 3–4 on desktop.
      </p>
    </article>
  </div>
</section>`,
    pitfalls: [
      'Using clickable `<div>` instead of `<button>` breaks keyboard and screen-reader users.',
      'Fixed pixel widths cause horizontal overflow on mobile viewports.',
      'Low text contrast makes UI unreadable outdoors and fails WCAG AA (4.5:1).',
    ],
    starterProjects: [
      'Accessible multi-theme marketing landing page with dark mode',
      'Responsive analytics dashboard layout with collapsible sidebar',
      'Reusable component token sheet (inputs, cards, tables, modals)',
    ],
  },
  {
    id: 'python',
    name: 'Python',
    category: 'Backend',
    level: 'Core',
    tagline: 'Clean, expressive language for APIs, automation, data pipelines, and AI engineering.',
    usedFor: ['FastAPI / Django Backends', 'Automation Scripts', 'Data Engineering', 'AI / ML Workflows'],
    topics: [
      'List/dict/set comprehensions, generators & iterators',
      'Virtual environments (venv / uv), pyproject.toml & dependency pinning',
      'Type hints, dataclasses, Pydantic models & Protocol typing',
      'Decorators, context managers (with statements) & clean exceptions',
      'Async Python with asyncio, httpx & FastAPI endpoints',
      'Unit testing with pytest, fixtures & mocking',
      'File I/O, JSON/CSV streaming & pathlib',
      'Structured logging & environment configuration',
    ],
    snippetTitle: 'FastAPI Endpoint with Pydantic Validation',
    snippetCode: `from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

app = FastAPI()

class NoteCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    body: str

@app.post('/api/notes', status_code=201)
async def create_note(payload: NoteCreate) -> dict[str, str]:
    if not payload.body.strip():
        raise HTTPException(status_code=400, detail='Body cannot be empty')
    return {'title': payload.title.strip(), 'status': 'saved'}`,
    pitfalls: [
      'Using mutable default arguments like `def fn(items=[]):` shares state across calls.',
      'Blocking the asyncio event loop with synchronous I/O or heavy CPU work.',
      'Catching bare `except:` hides bugs and breaks Ctrl+C interruption.',
    ],
    starterProjects: [
      'Async FastAPI bookmark & note service backed by PostgreSQL',
      'CSV/JSON ETL cleaner CLI with pytest coverage',
      'Scheduled health-check & alert monitor script',
    ],
  },
  {
    id: 'sql-postgres',
    name: 'SQL & PostgreSQL',
    category: 'Database',
    level: 'Core',
    tagline: 'Relational data modeling, fast indexing, transactions, and rock-solid queries.',
    usedFor: ['Relational Schemas', 'Analytics Queries', 'Transactions & Locking', 'Full-Text Search'],
    topics: [
      'Schema design: primary keys, foreign keys, normalization & constraints',
      'INNER, LEFT, RIGHT, FULL OUTER JOIN & NULL semantics',
      'GROUP BY, HAVING, CTEs (WITH) & window functions (ROW_NUMBER, LAG)',
      'Parameterized queries to prevent SQL injection',
      'B-Tree, GIN, partial & composite indexes + EXPLAIN ANALYZE',
      'ACID transactions, isolation levels & avoiding deadlocks',
      'Schema migrations & zero-downtime column changes',
      'Pagination: keyset (cursor) vs OFFSET/LIMIT trade-offs',
    ],
    snippetTitle: 'Window Function & Cursor Pagination',
    snippetCode: `WITH ranked AS (
  SELECT
    id,
    user_id,
    title,
    created_at,
    ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY created_at DESC) AS rn
  FROM notes
  WHERE archived = false
)
SELECT id, user_id, title, created_at
FROM ranked
WHERE rn <= 3
ORDER BY created_at DESC, id DESC
LIMIT 30;`,
    pitfalls: [
      'Deep `OFFSET 100000` slows down linearly; prefer keyset pagination on `(created_at, id)`.',
      'Concatenating user input into SQL strings opens critical SQL injection holes.',
      'Adding unindexed foreign keys leads to slow joins and full table scans.',
    ],
    starterProjects: [
      'Multi-tenant SaaS schema with roles, audit logs, and soft deletes',
      'Financial ledger ensuring balanced double-entry transactions',
      'Full-text search index over a library of technical articles',
    ],
  },
  {
    id: 'go',
    name: 'Go (Golang)',
    category: 'Backend',
    level: 'Intermediate',
    tagline: 'Fast, compiled, concurrent servers that deploy as a single tiny binary.',
    usedFor: ['High-Throughput APIs', 'Microservices', 'CLI Tools', 'Cloud Infrastructure'],
    topics: [
      'Value vs pointer semantics, slices, maps & structs',
      'Explicit error wrapping (`fmt.Errorf("%w")`, `errors.Is`)',
      'Interfaces & implicit satisfaction for testable services',
      'Goroutines, channels, `select` & avoiding goroutine leaks',
      '`context.Context` for deadlines, cancellation & tracing',
      '`net/http` handlers, middleware & graceful shutdown',
      'Table-driven tests & race detector (`go test -race`)',
      'Module management, profiling & minimal Docker builds',
    ],
    snippetTitle: 'HTTP Handler with Context Timeout',
    snippetCode: `func healthHandler(w http.ResponseWriter, r *http.Request) {
    ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
    defer cancel()

    if err := ctx.Err(); err != nil {
        http.Error(w, "request canceled", http.StatusRequestTimeout)
        return
    }
    w.Header().Set("Content-Type", "application/json")
    _ = json.NewEncoder(w).Encode(map[string]string{"status": "ok"})
}`,
    pitfalls: [
      'Forgetting `defer resp.Body.Close()` leaks network connections.',
      'Starting goroutines without a clear exit condition leaks memory forever.',
      'Sharing maps concurrently without `sync.Mutex` or `sync.RWMutex` crashes the process.',
    ],
    starterProjects: [
      'Concurrent URL uptime checker with structured JSON output',
      'Rate-limited reverse proxy with graceful shutdown',
      'Single-binary job queue worker with retries',
    ],
  },
  {
    id: 'rust',
    name: 'Rust',
    category: 'Systems',
    level: 'Advanced',
    tagline: 'Memory safety and fearless concurrency without a garbage collector.',
    usedFor: ['Systems & Engines', 'WebAssembly (WASM)', 'High-Perf APIs (Axum)', 'CLI Utilities'],
    topics: [
      'Ownership, borrowing rules & lifetimes',
      'Structs, enums, exhaustive `match` & pattern matching',
      '`Option<T>`, `Result<T, E>` & the `?` propagation operator',
      'Traits, generics & trait bounds',
      'Iterators, closures & zero-cost abstractions',
      'Smart pointers (`Box`, `Rc`, `Arc`, `Mutex`)',
      'Async Rust with Tokio & Axum HTTP routes',
      'Cargo workspaces, clippy lints & integration tests',
    ],
    snippetTitle: 'Safe Error Propagation with Result',
    snippetCode: `use std::fs;
use std::io;

fn read_trimmed_config(path: &str) -> io::Result<String> {
    let raw = fs::read_to_string(path)?;
    Ok(raw.trim().to_string())
}

fn main() {
    match read_trimmed_config("app.toml") {
        Ok(cfg) => println!("Loaded {} bytes", cfg.len()),
        Err(err) => eprintln!("Config read failed: {err}"),
    }
}`,
    pitfalls: [
      'Overusing `.unwrap()` in production paths turns recoverable errors into panics.',
      'Cloning everything to dodge the borrow checker instead of restructuring ownership.',
      'Blocking inside Tokio async tasks instead of using `spawn_blocking`.',
    ],
    starterProjects: [
      'Fast CLI markdown/log analyzer compiled to a native binary',
      'WASM text utility imported inside a React app',
      'Axum + SQLx REST microservice',
    ],
  },
  {
    id: 'bash-git-docker',
    name: 'Shell, Git & Docker',
    category: 'DevOps',
    level: 'Intermediate',
    tagline: 'Operational mastery for local dev environments, CI/CD, and cloud deployments.',
    usedFor: ['Containerized Builds', 'Git Workflows', 'CI Pipelines', 'Server Debugging'],
    topics: [
      'Safe Bash scripts (`set -euo pipefail`, quoting variables)',
      'Core Unix tools: `grep`, `rg`, `find`, `awk`, `curl`, `jq`, `lsof`',
      'Git branching, interactive rebase, cherry-pick, bisect & reflog recovery',
      'Writing multi-stage Dockerfiles & minimal non-root images',
      'Docker Compose for local app + database + cache stacks',
      'Environment variables, secrets hygiene & `.dockerignore`/`.gitignore`',
      'CI/CD automation: lint, test, build & deploy stages',
      'Reading container logs, healthchecks & resource limits',
    ],
    snippetTitle: 'Multi-Stage Node.js Production Dockerfile',
    snippetCode: `FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/dist ./dist
COPY --from=build /app/package*.json ./
RUN npm ci --omit=dev && addgroup -S app && adduser -S app -G app
USER app
EXPOSE 3000
CMD ["node", "dist/server.js"]`,
    pitfalls: [
      'Copying `.env` or secrets into a Docker image layer exposes them permanently.',
      'Running containers as `root` widens the blast radius of vulnerabilities.',
      'Force-pushing shared branches (`git push --force`) overwrites teammates’ work; use `--force-with-lease`.',
    ],
    starterProjects: [
      'Docker Compose stack with API, Postgres, Redis, and healthchecks',
      'GitHub Actions CI pipeline running typecheck, tests, and image build',
      'Safe automated backup shell script with rotation',
    ],
  },
  {
    id: 'java-csharp',
    name: 'Java & C# (.NET)',
    category: 'Backend',
    level: 'Intermediate',
    tagline: 'Strongly-typed enterprise ecosystems for large teams, banking, and scalable APIs.',
    usedFor: ['Enterprise APIs', 'Android (Kotlin/Java)', 'Distributed Systems', 'Cloud Microservices'],
    topics: [
      'OOP fundamentals, composition over inheritance & SOLID principles',
      'Generics, records/DTOs, streams/LINQ & pattern matching',
      'Dependency injection, middleware & layered architecture',
      'ORM patterns (JPA/Hibernate, EF Core) & N+1 query detection',
      'Unit/integration testing with JUnit/xUnit & testcontainers',
      'Concurrency primitives & thread-safe collections',
      'Structured exception handling & OpenTelemetry tracing',
      'Package management (Maven/Gradle, NuGet)',
    ],
    snippetTitle: 'Immutable Record DTO & Service Interface (Java)',
    snippetCode: `public record UserDto(String id, String name, String role) {}

public interface UserService {
    UserDto findActiveById(String id);
}

// Prefer constructor injection for testability
public final class ProfileController {
    private final UserService users;
    public ProfileController(UserService users) {
        this.users = users;
    }
}`,
    pitfalls: [
      'Lazy-loaded ORM collections inside loops cause silent N+1 database queries.',
      'Swallowing checked exceptions breaks observability during incidents.',
      'Over-engineering simple CRUD apps with unnecessary abstract factory layers.',
    ],
    starterProjects: [
      'Role-based REST API with DTO mapping and integration tests',
      'Scheduled report export worker with retry backoff',
      'Audit-logged inventory management service',
    ],
  },
];

export const DEV_READING_LIBRARY: DevReadingItem[] = [
  {
    id: 'mdn',
    title: 'MDN Web Docs (HTML, CSS, JS, Web APIs)',
    source: 'Mozilla',
    url: 'https://developer.mozilla.org/en-US/docs/Web',
    category: 'Frontend',
    format: 'Official Docs',
    summary: 'The canonical reference for browser APIs, HTTP headers, accessibility, CSS layout, and modern JavaScript.',
    estimatedRead: 'Ongoing reference',
  },
  {
    id: 'react-dev',
    title: 'React Official Learn Guide',
    source: 'React Team',
    url: 'https://react.dev/learn',
    category: 'Frontend',
    format: 'Interactive',
    summary: 'Deep mental model of components, state, effects, custom hooks, and avoiding unnecessary re-renders.',
    estimatedRead: '4–6 hrs',
  },
  {
    id: 'ts-handbook',
    title: 'The TypeScript Handbook',
    source: 'Microsoft',
    url: 'https://www.typescriptlang.org/docs/handbook/intro.html',
    category: 'Frontend',
    format: 'Handbook',
    summary: 'Narrowing, generics, conditional types, mapped types, and strict configuration for reliable codebases.',
    estimatedRead: '3–5 hrs',
  },
  {
    id: 'tailwind-docs',
    title: 'Tailwind CSS Documentation',
    source: 'Tailwind Labs',
    url: 'https://tailwindcss.com/docs',
    category: 'Frontend',
    format: 'Official Docs',
    summary: 'Utility-first styling reference, responsive design tokens, grids, dark mode, and layout composition.',
    estimatedRead: 'Ongoing reference',
  },
  {
    id: 'web-dev-vitals',
    title: 'Learn Performance & Core Web Vitals',
    source: 'web.dev',
    url: 'https://web.dev/learn/performance',
    category: 'Frontend',
    format: 'Guide',
    summary: 'Practical ways to speed up LCP, INP, CLS, asset delivery, and browser rendering pipelines.',
    estimatedRead: '2–3 hrs',
  },
  {
    id: 'nodejs-docs',
    title: 'Node.js Documentation & Guides',
    source: 'OpenJS Foundation',
    url: 'https://nodejs.org/en/learn/getting-started/introduction-to-nodejs',
    category: 'Backend',
    format: 'Official Docs',
    summary: 'Event loop mechanics, streams, filesystem I/O, worker threads, and secure production server practices.',
    estimatedRead: '3 hrs',
  },
  {
    id: 'python-tutorial',
    title: 'The Official Python Tutorial',
    source: 'Python Software Foundation',
    url: 'https://docs.python.org/3/tutorial/',
    category: 'Backend',
    format: 'Official Docs',
    summary: 'Structured walkthrough of Python data structures, modules, classes, error handling, and standard library.',
    estimatedRead: '4 hrs',
  },
  {
    id: 'fastapi-docs',
    title: 'FastAPI Tutorial & User Guide',
    source: 'FastAPI',
    url: 'https://fastapi.tiangolo.com/tutorial/',
    category: 'Backend',
    format: 'Guide',
    summary: 'Type-safe Python REST APIs with automatic OpenAPI schemas, async endpoints, and dependency injection.',
    estimatedRead: '3 hrs',
  },
  {
    id: 'go-tour',
    title: 'A Tour of Go',
    source: 'Go Team',
    url: 'https://go.dev/tour/welcome/1',
    category: 'Backend',
    format: 'Interactive',
    summary: 'Hands-on introduction to Go types, methods, interfaces, goroutines, and channel concurrency.',
    estimatedRead: '2–3 hrs',
  },
  {
    id: 'rust-book',
    title: 'The Rust Programming Language',
    source: 'Rust Project',
    url: 'https://doc.rust-lang.org/book/',
    category: 'Backend',
    format: 'Handbook',
    summary: 'The classic book covering ownership, borrowing, traits, lifetimes, error handling, and fearless concurrency.',
    estimatedRead: '12+ hrs',
  },
  {
    id: 'postgres-docs',
    title: 'PostgreSQL Official Documentation',
    source: 'PostgreSQL Global Dev Group',
    url: 'https://www.postgresql.org/docs/current/',
    category: 'Databases',
    format: 'Official Docs',
    summary: 'Authoritative guide to indexing, CTEs, JSONB, transactions, query planning, and replication.',
    estimatedRead: 'Ongoing reference',
  },
  {
    id: 'use-the-index',
    title: 'Use The Index, Luke (SQL Performance)',
    source: 'Markus Winand',
    url: 'https://use-the-index-luke.com/',
    category: 'Databases',
    format: 'Handbook',
    summary: 'Visual, practical explanation of B-Tree indexes, joins, sorting, and diagnosing slow database queries.',
    estimatedRead: '4–5 hrs',
  },
  {
    id: 'system-design-primer',
    title: 'The System Design Primer',
    source: 'Community Open Source',
    url: 'https://github.com/donnemartin/system-design-primer',
    category: 'Architecture',
    format: 'Handbook',
    summary: 'Caching, load balancing, sharding, queues, CAP theorem, and real-world architecture case studies.',
    estimatedRead: '8+ hrs',
  },
  {
    id: 'twelve-factor',
    title: 'The Twelve-Factor App',
    source: '12factor.net',
    url: 'https://12factor.net/',
    category: 'Architecture',
    format: 'Guide',
    summary: 'Timeless methodology for building portable, resilient, config-driven cloud-native services.',
    estimatedRead: '45 min',
  },
  {
    id: 'owasp-top-10',
    title: 'OWASP Top 10 Web Application Security Risks',
    source: 'OWASP Foundation',
    url: 'https://owasp.org/www-project-top-ten/',
    category: 'Security',
    format: 'Official Docs',
    summary: 'Essential checklist covering broken access control, injection, SSRF, auth flaws, and secure defaults.',
    estimatedRead: '1–2 hrs',
  },
  {
    id: 'pro-git',
    title: 'Pro Git Book',
    source: 'git-scm.com',
    url: 'https://git-scm.com/book/en/v2',
    category: 'DevOps',
    format: 'Handbook',
    summary: 'Complete free book from everyday branching and merging to rebasing, hooks, and Git internals.',
    estimatedRead: '6 hrs',
  },
  {
    id: 'docker-docs',
    title: 'Docker Get Started & Best Practices',
    source: 'Docker',
    url: 'https://docs.docker.com/get-started/',
    category: 'DevOps',
    format: 'Guide',
    summary: 'Containers, multi-stage builds, layer caching, networking, volumes, and Compose workflows.',
    estimatedRead: '2 hrs',
  },
  {
    id: 'big-o-cheatsheet',
    title: 'Big-O Algorithm Complexity Cheat Sheet',
    source: 'bigocheatsheet.com',
    url: 'https://www.bigocheatsheet.com/',
    category: 'Algorithms',
    format: 'Guide',
    summary: 'Quick time & space complexity comparison for arrays, trees, hash maps, sorting, and graph search.',
    estimatedRead: '15 min',
  },
];

export const DEV_BUILTIN_GUIDES: DevBuiltInGuide[] = [
  {
    id: 'rest-api-design',
    title: 'REST API Design & Pagination Checklist',
    category: 'Backend',
    readTime: '4 min',
    summary: 'Clean resource naming, idempotency, error envelopes, and cursor pagination rules.',
    sections: [
      {
        heading: 'Resource Naming & HTTP Verbs',
        body: 'Use plural nouns for collections and let HTTP methods express intent.',
        bullets: [
          'GET /api/books — list collection (safe, cacheable)',
          'POST /api/books — create a new record (returns 201 Created)',
          'PATCH /api/books/:id — partial update',
          'DELETE /api/books/:id — remove record (204 No Content or 200)',
        ],
      },
      {
        heading: 'Consistent Error Envelope',
        body: 'Always return structured JSON errors with a machine-readable code and a safe user message (never raw stack traces).',
        code: `{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Title must be between 1 and 120 characters.",
    "field": "title"
  }
}`,
      },
      {
        heading: 'Pagination & Rate Limiting',
        body: 'Prefer cursor/keyset pagination on large tables and protect write endpoints with per-user rate limits and idempotency keys.',
      },
    ],
  },
  {
    id: 'security-checklist',
    title: 'Full-Stack Security Launch Checklist',
    category: 'Security',
    readTime: '5 min',
    summary: 'Practical defenses to verify before shipping any web or mobile backend.',
    sections: [
      {
        heading: 'Authentication & Authorization',
        body: 'Verify ownership and role server-side on every protected endpoint—never trust client-supplied user IDs.',
        bullets: [
          'Use HttpOnly, Secure, SameSite cookies or short-lived access tokens',
          'Hash passwords with Argon2id or bcrypt (never SHA-256 or MD5)',
          'Enforce least-privilege database rules and RBAC checks',
        ],
      },
      {
        heading: 'Input, Output & Secrets Hygiene',
        body: 'Validate every payload at the boundary and keep all private keys in server environment variables.',
        bullets: [
          'Parameterize SQL queries; never concatenate untrusted input',
          'Avoid raw HTML injection (dangerouslySetInnerHTML / innerHTML)',
          'Restrict CORS origins and set security headers (CSP, X-Content-Type-Options)',
        ],
      },
    ],
  },
  {
    id: 'sql-quick-guide',
    title: 'SQL Joins, Indexes & Query Tuning',
    category: 'Databases',
    readTime: '4 min',
    summary: 'How to model relationships, choose the right join, and diagnose slow queries quickly.',
    sections: [
      {
        heading: 'Join Types at a Glance',
        body: 'Pick the join that matches whether unmatched rows should stay in the result set.',
        bullets: [
          'INNER JOIN — only rows matching in both tables',
          'LEFT JOIN — all left rows + matching right rows (NULL when missing)',
          'EXISTS — often faster than IN for large correlated existence checks',
        ],
      },
      {
        heading: 'Composite Index Rule (Leftmost Prefix)',
        body: 'Put equality columns before range/sort columns so PostgreSQL can satisfy both filtering and ordering from one index scan.',
        code: `CREATE INDEX idx_orders_user_created
  ON orders (user_id, created_at DESC)
  WHERE status <> 'cancelled';`,
      },
    ],
  },
  {
    id: 'git-recovery',
    title: 'Git Everyday Flow & Emergency Recovery',
    category: 'DevOps',
    readTime: '3 min',
    summary: 'High-signal Git commands for clean history and getting unstaged or lost commits back.',
    sections: [
      {
        heading: 'Clean Branching & Rebase',
        body: 'Keep commits focused and sync feature branches cleanly before opening a PR.',
        code: `git fetch origin
git rebase origin/main
git push --force-with-lease`,
      },
      {
        heading: 'Recovering Mistakes Safely',
        body: 'Git rarely deletes committed work immediately—check reflog before panicking.',
        code: `# Undo last commit but keep edits staged
git reset --soft HEAD~1

# Find a lost commit hash after a bad reset
git reflog
git checkout -b rescue-branch <commit-hash>`,
      },
    ],
  },
  {
    id: 'big-o-guide',
    title: 'Big-O Complexity & Data Structures',
    category: 'Algorithms',
    readTime: '3 min',
    summary: 'Practical performance intuition for everyday backend and UI code.',
    sections: [
      {
        heading: 'Common Complexity Classes',
        body: 'Watch out for nested loops over growing arrays—a Map or Set often turns O(n²) into O(n).',
        bullets: [
          'O(1) — Hash Map / Set lookup, array index access',
          'O(log n) — Binary search, balanced tree / B-Tree index lookup',
          'O(n) — Single scan, two-pointer pass, streaming transform',
          'O(n log n) — Efficient sorting (Timsort, Mergesort)',
          'O(n²) — Nested scans over the same list (optimize early!)',
        ],
      },
      {
        heading: 'Instant UI Optimization Pattern',
        body: 'Convert lookup lists into a Map once instead of calling .find() inside a .map() render loop.',
        code: `const userById = new Map(users.map((u) => [u.id, u]));
const rows = orders.map((o) => ({
  ...o,
  customerName: userById.get(o.userId)?.name ?? 'Unknown',
}));`,
      },
    ],
  },
];

export const HTTP_STATUS_REFS: HttpStatusRef[] = [
  { code: 200, label: 'OK', group: '2xx Success', meaning: 'Request succeeded and returned the expected payload.' },
  { code: 201, label: 'Created', group: '2xx Success', meaning: 'A new resource was successfully created.' },
  { code: 204, label: 'No Content', group: '2xx Success', meaning: 'Succeeded with no response body (common for DELETE).' },
  { code: 301, label: 'Moved Permanently', group: '3xx Redirect', meaning: 'Permanent URL redirect (cached by browsers).' },
  { code: 304, label: 'Not Modified', group: '3xx Redirect', meaning: 'Cached response is still valid (ETag/Last-Modified).' },
  { code: 400, label: 'Bad Request', group: '4xx Client Error', meaning: 'Malformed JSON, missing fields, or validation failure.' },
  { code: 401, label: 'Unauthorized', group: '4xx Client Error', meaning: 'Authentication required or token invalid/expired.' },
  { code: 403, label: 'Forbidden', group: '4xx Client Error', meaning: 'Authenticated, but lacks permission for this action.' },
  { code: 404, label: 'Not Found', group: '4xx Client Error', meaning: 'Requested route or resource does not exist.' },
  { code: 409, label: 'Conflict', group: '4xx Client Error', meaning: 'Duplicate key, version mismatch, or state conflict.' },
  { code: 422, label: 'Unprocessable Entity', group: '4xx Client Error', meaning: 'Syntax valid, semantic validation failed.' },
  { code: 429, label: 'Too Many Requests', group: '4xx Client Error', meaning: 'Rate limit exceeded — back off and retry later.' },
  { code: 500, label: 'Internal Server Error', group: '5xx Server Error', meaning: 'Unexpected server exception or unhandled error.' },
  { code: 502, label: 'Bad Gateway', group: '5xx Server Error', meaning: 'Upstream service or proxy returned an invalid response.' },
  { code: 503, label: 'Service Unavailable', group: '5xx Server Error', meaning: 'Temporarily overloaded or under maintenance.' },
  { code: 504, label: 'Gateway Timeout', group: '5xx Server Error', meaning: 'Upstream server timed out before responding.' },
];
