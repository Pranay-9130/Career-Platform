---
role: Full Stack Developer
slug: full-stack-developer
icon: Layers
version: 1.0
reviewed: 2026-12-07
description: Frontend, backend, APIs, databases, authentication and deployment for full stack developer interviews.
---

# Full Stack Developer Placement Guide

## How the Web Works
difficulty: Beginner
Requests, responses and everything between the browser and the server.

### Learning objectives
- Describe what happens when a user opens a URL.
- Explain HTTP methods, status codes and headers.
- Compare client side and server side rendering.

### Key concepts
Opening a URL: the browser resolves the domain with **DNS**, opens a TCP connection, performs a **TLS** handshake for HTTPS, sends an HTTP request, receives HTML, then parses it and requests CSS, JavaScript and images. It builds the DOM and CSSOM, lays out the page and paints it.

**HTTP methods**: GET reads, POST creates, PUT replaces, PATCH updates part, DELETE removes. GET, PUT and DELETE should be **idempotent** (repeating them has the same effect).

**Status codes**: 2xx success (200 OK, 201 Created, 204 No Content), 3xx redirect (301, 302, 304 Not Modified), 4xx client error (400, 401 Unauthorized, 403 Forbidden, 404, 409 Conflict, 422, 429 Too Many Requests), 5xx server error (500, 502, 503).

HTTP is stateless; state is kept with cookies, tokens or server sessions. Headers carry metadata such as `Content-Type`, `Authorization`, `Cache-Control` and `Set-Cookie`.

**Rendering**: client side rendering (CSR) sends a small HTML shell and builds the page in JavaScript; server side rendering (SSR) sends ready HTML, which is faster to first paint and better for SEO; static generation builds pages at deploy time.

### Interview questions
**Q: What happens when you type a URL and press Enter?**
A: DNS lookup, TCP and TLS connection, HTTP request, server response, then the browser parses HTML, loads assets, builds the DOM and CSSOM, lays out and paints the page.

**Q: What is the difference between 401 and 403?**
A: 401 means the user is not authenticated. 403 means the user is authenticated but not allowed to access the resource.

**Q: What is the difference between PUT and PATCH?**
A: PUT replaces the whole resource. PATCH changes only the fields sent.

**Q: What is the difference between HTTP and HTTPS?**
A: HTTPS is HTTP over TLS, which encrypts traffic and verifies the server's identity with a certificate.

**Q: When would you choose SSR over CSR?**
A: When first load speed and search engine indexing matter, such as for public marketing or content pages.

### Common mistakes
- Using GET for actions that change data.
- Returning 200 with an error message instead of a proper status code.
- Confusing authentication with authorisation.

### Revision summary
- DNS, TCP, TLS, request, response, render.
- Know methods, idempotency and status code families.
- CSR, SSR and static generation trade offs.

## Frontend: HTML, CSS and JavaScript
difficulty: Beginner
Semantic markup, layout and the core language of the browser.

### Learning objectives
- Write semantic, accessible HTML.
- Build responsive layouts with Flexbox and Grid.
- Explain closures, the event loop and promises in JavaScript.

### Key concepts
**Semantic HTML** (`header`, `nav`, `main`, `article`, `button`, `label`) improves accessibility and SEO. Images need `alt` text; form inputs need labels.

**CSS**: the box model (content, padding, border, margin), `box-sizing: border-box`, specificity (inline, then IDs, then classes, then elements), **Flexbox** for one dimensional layouts and **Grid** for two dimensional layouts. Responsive design uses fluid widths and media queries, mobile first.

**JavaScript**: `let` and `const` are block scoped; `var` is function scoped and hoisted. `===` compares without type conversion. A **closure** is a function that remembers variables from the scope where it was created.

The **event loop** runs synchronous code first, then microtasks (promise callbacks), then macrotasks (timers, events). `async` and `await` make promise code read like synchronous code.

```
async function loadUser(id) {
  try {
    const res = await fetch(`/api/users/${id}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    console.error(err);
    return null;
  }
}
```

**Event delegation** attaches one listener to a parent and uses `event.target`, which suits long or changing lists. **Debounce** delays a function until input pauses, useful for search boxes.

### Interview questions
**Q: What is a closure?**
A: A function bundled with the variables of its outer scope, so it can still use them after the outer function has returned.

**Q: Explain the event loop.**
A: JavaScript runs one call stack. When it is empty, the loop first runs all queued microtasks such as resolved promises, then takes the next macrotask such as a timer callback.

**Q: What is the difference between Flexbox and Grid?**
A: Flexbox arranges items along one axis. Grid controls rows and columns together.

**Q: What is the difference between `==` and `===`?**
A: `==` converts types before comparing; `===` compares value and type without conversion.

**Q: What are debounce and throttle?**
A: Debounce runs a function only after calls stop for a set time. Throttle runs it at most once per interval.

### Common mistakes
- Clickable `div` elements instead of buttons.
- Not checking `res.ok` after fetch.
- Fixed pixel widths that break on small screens.

### Revision summary
- Semantic, accessible HTML.
- Box model, Flexbox, Grid, media queries.
- Closures, event loop, promises and async await.

## React and Frontend Frameworks
difficulty: Intermediate
Components, state, hooks and data fetching in React.

### Learning objectives
- Build components with props and state.
- Use useState, useEffect, useMemo and context correctly.
- Fetch data and manage loading and error states.

### Key concepts
React builds UIs from **components**: functions that take **props** and return JSX. **State** is data that changes and triggers a re-render. React compares the new virtual DOM with the previous one and updates only what changed (**reconciliation**). Lists need stable `key` props.

Hooks:
- `useState` holds local state; update with a new value, never mutate.
- `useEffect` runs side effects after render; its dependency array controls when it re-runs, and its cleanup function cancels subscriptions or requests.
- `useMemo` and `useCallback` cache values and functions to avoid needless work.
- `useRef` holds a mutable value or DOM node without re-rendering.
- `useContext` reads shared values such as the current user or theme without passing props through every level.

```
function Projects() {
  const [items, setItems] = useState([]);
  const [error, setError] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/projects", { signal: controller.signal })
      .then((r) => r.json())
      .then(setItems)
      .catch((e) => { if (e.name !== "AbortError") setError(e); });
    return () => controller.abort();
  }, []);

  if (error) return <p>Could not load projects.</p>;
  return <ul>{items.map((p) => <li key={p.id}>{p.title}</li>)}</ul>;
}
```

**Controlled inputs** keep form values in state. **Routing** (React Router) maps URLs to components. Larger apps add state libraries (Redux Toolkit, Zustand) or data libraries (React Query) for caching server data.

### Interview questions
**Q: What is the difference between props and state?**
A: Props are passed in by the parent and are read only. State is owned by the component and changes over time.

**Q: Why are keys needed in lists?**
A: They let React match items between renders so it updates, moves or removes the right elements.

**Q: What does the useEffect dependency array do?**
A: An empty array runs the effect once after mount; listed values re-run it when they change; omitting it runs it after every render.

**Q: What is prop drilling and how do you avoid it?**
A: Passing props through many layers that do not use them. Use context or a state library for widely shared data.

**Q: How do you improve React performance?**
A: Avoid unnecessary renders with memoisation, split code with lazy loading, virtualise long lists and keep state close to where it is used.

### Common mistakes
- Mutating state arrays or objects directly.
- Missing dependencies in useEffect, causing stale data.
- Using array index as key in lists that reorder.

### Revision summary
- Components, props, state, reconciliation.
- Core hooks and effect cleanup.
- Handle loading, error and empty states.

## Backend Development and REST APIs
difficulty: Intermediate
Building servers with Node.js and Express or Python frameworks.

### Learning objectives
- Structure a backend into routes, services and data access.
- Design consistent REST endpoints with validation and errors.
- Explain middleware, pagination and caching.

### Key concepts
A backend receives requests, validates input, applies business logic, talks to the database and returns responses. Popular stacks: **Node.js with Express**, Python with FastAPI or Django, Java with Spring Boot.

Node.js runs JavaScript on a single threaded event loop with non-blocking I/O, so it handles many concurrent connections well, but CPU heavy work blocks it.

```
const express = require("express");
const app = express();
app.use(express.json());

app.get("/api/projects/:id", async (req, res, next) => {
  try {
    const project = await db.findProject(req.params.id);
    if (!project) return res.status(404).json({ error: "Not found" });
    res.json(project);
  } catch (err) {
    next(err);
  }
});
```

**Middleware** functions run in order on each request: parsing JSON, logging, authentication, error handling.

**REST design**: nouns for resources (`/users/42/projects`), HTTP methods for actions, correct status codes, consistent error format, **pagination** (`?page=2&limit=20` or cursor based), filtering and sorting through query parameters, and versioning (`/api/v1`). Validate every input on the server even if the frontend validates too.

Keep layers separate: routes handle HTTP, services hold business logic, repositories handle data. Use environment variables for configuration and secrets. Cache expensive reads (Redis) and move slow work (emails, reports) to background jobs.

### Interview questions
**Q: What is middleware?**
A: A function in the request pipeline that can read or change the request and response, end the request, or pass control to the next function.

**Q: Why is Node.js good for I/O heavy apps?**
A: Its non-blocking event loop handles many waiting connections without a thread per request.

**Q: How do you design pagination?**
A: Offset pagination with page and limit is simple; cursor pagination using the last seen id is faster and stable for large or changing data.

**Q: Why validate on the server if the frontend already does?**
A: Clients can be bypassed; the server is the only place where validation can be trusted.

**Q: REST or GraphQL?**
A: REST is simple and cache friendly. GraphQL lets clients request exactly the fields they need from one endpoint, which helps complex UIs but adds complexity.

### Common mistakes
- Business logic inside route handlers.
- Leaking stack traces in error responses.
- Returning unbounded lists without pagination.

### Revision summary
- Routes, services, data access.
- Middleware pipeline and central error handling.
- Consistent REST design, validation, pagination.

## Databases for Full Stack Developers
difficulty: Intermediate
Relational and NoSQL databases, schema design and performance.

### Learning objectives
- Design normalised relational schemas with keys and relations.
- Choose between SQL and NoSQL for a use case.
- Use indexes, transactions and ORMs well.

### Key concepts
**Relational databases** (PostgreSQL, MySQL) store data in tables with fixed schemas, enforce relations with foreign keys and support ACID transactions and joins. **NoSQL** databases such as MongoDB store flexible JSON documents and scale horizontally easily; Redis is an in-memory key value store for caching and sessions.

Schema design: give each table a primary key, use foreign keys for relations, a junction table for many to many (students and courses), and **normalise** to remove duplication. Denormalise carefully for read heavy paths.

**Indexes** speed up lookups on columns used in WHERE, JOIN and ORDER BY, at the cost of slower writes and extra storage. Check slow queries with `EXPLAIN`.

**Transactions** group operations so they all succeed or all fail (ACID: atomicity, consistency, isolation, durability).

**ORMs** (Prisma, Sequelize, SQLAlchemy, Hibernate) map tables to objects. Watch for the **N+1 query problem**: loading a list then running one extra query per item; fix it with joins or eager loading.

Use migrations to change schemas safely, parameterised queries to prevent SQL injection, and connection pooling.

### Interview questions
**Q: SQL or NoSQL?**
A: SQL for structured data with relations and strong consistency, such as orders and payments. NoSQL for flexible or rapidly changing data, very high write scale or simple key based access.

**Q: What is the N+1 problem?**
A: Fetching N parent rows and then running one query for each child set. Fix it with a join, eager loading or batching.

**Q: When should you not add an index?**
A: On small tables, on columns with few distinct values, or on write heavy tables where the read benefit is small.

**Q: What is normalisation?**
A: Organising tables so each fact is stored once, reducing duplication and update anomalies.

**Q: How do you model a many to many relationship?**
A: With a junction table holding foreign keys to both tables, often with a unique constraint on the pair.

### Common mistakes
- Storing comma separated ids instead of a junction table.
- Missing indexes on foreign keys used in joins.
- Changing production schemas by hand instead of migrations.

### Revision summary
- Relational versus document databases.
- Keys, normalisation, junction tables.
- Indexes, transactions, avoid N+1.

## Authentication and Security
difficulty: Advanced
Login, sessions, tokens and protecting web applications.

### Learning objectives
- Compare session based and token based authentication.
- Store passwords and tokens safely.
- Prevent common web attacks from the OWASP Top 10.

### Key concepts
**Authentication** verifies who the user is; **authorisation** decides what they may do (for example role based access control).

**Sessions**: the server stores session data and the browser holds a session id in a cookie. **JWT**: the server signs a token containing claims; the client sends it in the `Authorization: Bearer` header. Short lived access tokens plus longer lived refresh tokens (rotated on use) limit damage if a token leaks. Store refresh tokens in `HttpOnly`, `Secure`, `SameSite` cookies so JavaScript cannot read them.

**Passwords** are never stored in plain text; hash them with a slow, salted algorithm such as bcrypt or Argon2. **OAuth 2.0** with OpenID Connect powers "Sign in with Google".

Common attacks and defences:
- **SQL injection**: parameterised queries.
- **XSS** (injected scripts): escape output, avoid raw HTML, set a Content Security Policy.
- **CSRF** (forged requests using the user's cookies): SameSite cookies, CSRF tokens, origin checks.
- **Brute force**: rate limiting and account lockout.
- **Broken access control**: check ownership on every request, not only in the UI.

Use HTTPS everywhere, configure **CORS** to allow only trusted origins, keep secrets in environment variables, and keep dependencies updated.

### Interview questions
**Q: Sessions or JWT?**
A: Sessions are easy to revoke and keep data on the server. JWTs are stateless and suit multiple services, but need short expiry and refresh tokens because they are hard to revoke.

**Q: How should passwords be stored?**
A: As salted hashes from a slow algorithm such as bcrypt or Argon2, never encrypted or plain.

**Q: What is CORS?**
A: A browser rule that blocks cross origin requests unless the server allows the origin with specific response headers.

**Q: How do you prevent XSS?**
A: Escape user content on output, avoid inserting raw HTML, sanitise when HTML is required, and set a Content Security Policy.

**Q: Where should a JWT be stored in the browser?**
A: Refresh tokens in HttpOnly secure cookies; short lived access tokens in memory where possible, because localStorage is readable by any script on the page.

### Common mistakes
- Checking permissions only in the frontend.
- Long lived tokens with no way to revoke them.
- Allowing all origins in CORS together with credentials.

### Revision summary
- Authentication versus authorisation.
- Hash passwords; HttpOnly cookies for refresh tokens.
- Defend against injection, XSS, CSRF and brute force.

## Deployment and DevOps Basics
difficulty: Advanced
Git workflows, environments, CI/CD, containers and cloud hosting.

### Learning objectives
- Use Git branches and pull requests in a team.
- Explain CI/CD pipelines and environment configuration.
- Deploy frontend and backend apps and monitor them.

### Key concepts
**Git workflow**: create a feature branch, commit small focused changes, open a pull request, get a review, pass automated checks and merge. Use `git rebase` to keep history linear and `git merge` to combine branches.

**Environments**: development, staging and production, each with its own configuration through environment variables. Never commit secrets.

**CI/CD**: continuous integration runs tests, linting and builds on every push; continuous delivery deploys automatically after checks pass (GitHub Actions, GitLab CI).

**Docker** packages an app and its dependencies into an image that runs the same everywhere:

```
FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
CMD ["node", "server.js"]
```

**Hosting**: static frontends on a CDN (Vercel, Netlify), backends on platforms such as Render, Railway or cloud VMs and containers (AWS, GCP, Azure), managed databases for storage. A **reverse proxy** or load balancer (Nginx) routes traffic and terminates TLS.

**Operations**: run database migrations during deploys, add health check endpoints, collect logs and errors (Sentry), watch metrics (latency, error rate), and keep a rollback plan. Scale horizontally by running more instances behind a load balancer, which requires stateless servers.

### Interview questions
**Q: What is CI/CD?**
A: Continuous integration automatically builds and tests every change; continuous delivery or deployment automatically releases changes that pass.

**Q: What problem does Docker solve?**
A: It packages the app with its dependencies so it runs identically on every machine, removing environment differences.

**Q: What is the difference between merge and rebase?**
A: Merge combines histories with a merge commit. Rebase replays commits on top of another branch for a linear history; avoid rebasing shared branches.

**Q: How do you handle configuration across environments?**
A: Use environment variables or a secrets manager per environment, with the same code deployed everywhere.

**Q: What is horizontal scaling?**
A: Adding more instances behind a load balancer instead of a bigger machine; servers must be stateless with shared sessions or tokens.

### Common mistakes
- Committing `.env` files or API keys.
- Deploying without a health check or rollback plan.
- Storing session state in server memory when scaling out.

### Revision summary
- Feature branches, pull requests, reviews.
- CI/CD, environment variables, Docker.
- Deploy, monitor, roll back, scale horizontally.
