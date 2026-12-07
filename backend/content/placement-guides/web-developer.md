---
role: Web Developer
slug: web-developer
icon: Layout
version: 1.0
reviewed: 2026-12-07
description: HTML, CSS, responsive design, JavaScript, browser fundamentals, REST APIs from the browser, and React, from basics to interview level.
---

# Web Developer Placement Guide

## HTML Fundamentals
difficulty: Beginner
The structure of web pages: elements, semantics, forms and accessibility.

### Learning objectives
- Write valid, semantic HTML documents.
- Build accessible forms with labels and correct input types.
- Explain the role of the `head` section and common meta tags.

### Key concepts
HTML describes the structure and meaning of content. A document starts with `<!DOCTYPE html>`, then `<html>` containing `<head>` (metadata, title, links to CSS) and `<body>` (visible content).

**Semantic elements** describe their purpose: `header`, `nav`, `main`, `article`, `section`, `aside`, `footer`. They help screen readers, search engines and other developers. Use headings `h1` to `h6` in order, without skipping levels for styling.

Block elements (`div`, `p`, `section`) start on a new line and take the full width. Inline elements (`span`, `a`, `strong`) flow within text.

Forms collect input. Every input needs a `label` linked with `for` and `id`. Choose the right type (`email`, `number`, `date`, `password`) for built-in validation and the right mobile keyboard. Images need `alt` text describing them, or an empty `alt=""` when they are decorative.

The `meta name="viewport"` tag makes pages scale correctly on phones.

### Interview questions
**Q: What is semantic HTML and why does it matter?**
A: Using elements that describe meaning, such as `nav` or `article`, instead of generic `div`s. It improves accessibility, SEO and readability.

**Q: What is the difference between `id` and `class`?**
A: An `id` must be unique in the page and identifies one element. A `class` can be shared by many elements and is used for styling groups.

**Q: Why is the `alt` attribute important?**
A: Screen readers read it to blind users, and browsers show it when an image fails to load. Decorative images should have an empty `alt`.

**Q: What does the `defer` attribute on a script do?**
A: The script downloads in parallel with HTML parsing and runs after parsing finishes, in order. `async` runs it as soon as it downloads, in any order.

**Q: What is the difference between `GET` and `POST` in a form?**
A: GET puts form data in the URL query string, suited to searches. POST sends it in the request body, suited to creating or changing data.

### Common mistakes
- Using `div` for everything, including buttons and links.
- Inputs without labels.
- Choosing heading levels by size instead of document structure.

### Revision summary
- Semantic elements give meaning.
- Every input has a label; every image has alt text.
- `defer` for scripts that need the DOM.

## CSS Fundamentals
difficulty: Beginner
Selectors, the cascade, the box model and modern layout with Flexbox and Grid.

### Learning objectives
- Explain specificity and the cascade.
- Use the box model and `box-sizing` correctly.
- Lay out pages with Flexbox and CSS Grid.

### Key concepts
CSS rules have a selector and declarations. When rules conflict, the browser decides by importance (`!important`), then **specificity** (inline styles, then IDs, then classes, attributes and pseudo-classes, then elements), then source order (later wins).

The **box model**: every element is content, padding, border and margin. With `box-sizing: border-box`, width includes padding and border, which makes sizing predictable.

Positioning: `static` (default), `relative` (offset from normal place), `absolute` (relative to nearest positioned ancestor), `fixed` (relative to the viewport), `sticky` (switches between relative and fixed while scrolling).

**Flexbox** lays out items in one dimension. Key properties: `display: flex`, `flex-direction`, `justify-content` (main axis), `align-items` (cross axis), `gap`, `flex-wrap`.

**Grid** lays out in two dimensions: `display: grid`, `grid-template-columns: repeat(3, 1fr)`, `gap`.

Units: `px` is fixed; `rem` is relative to the root font size; `%`, `vw` and `vh` are relative to the parent or viewport.

### Interview questions
**Q: What is the difference between margin and padding?**
A: Padding is space inside the border, part of the element's background. Margin is space outside the border, between elements.

**Q: When do you use Flexbox and when Grid?**
A: Flexbox for one-dimensional layouts such as a row of buttons. Grid for two-dimensional layouts with rows and columns such as page layouts or card grids.

**Q: How is specificity calculated?**
A: Count inline styles, then IDs, then classes, attributes and pseudo-classes, then element selectors. The higher count in the first differing group wins.

**Q: What is the difference between `display: none` and `visibility: hidden`?**
A: `display: none` removes the element from layout. `visibility: hidden` hides it but keeps its space.

**Q: How do you center a div?**
A: With Flexbox on the parent: `display: flex; justify-content: center; align-items: center;`. With Grid: `display: grid; place-items: center;`.

### Common mistakes
- Overusing `!important` to win specificity battles.
- Forgetting `box-sizing: border-box`, so padding breaks widths.
- Using absolute positioning for layout instead of Flexbox or Grid.

### Revision summary
- Cascade: importance, specificity, order.
- Box model: content, padding, border, margin.
- Flexbox for one direction, Grid for two.

## Responsive Design
difficulty: Intermediate
Making pages work on phones, tablets and desktops.

### Learning objectives
- Apply a mobile-first approach with media queries.
- Use fluid units and responsive images.
- Check accessibility basics such as contrast and touch targets.

### Key concepts
Responsive design adapts layout to the screen. **Mobile first** means writing base styles for small screens and adding `min-width` media queries for larger ones:

```
.cards { display: grid; grid-template-columns: 1fr; gap: 1rem; }
@media (min-width: 768px) {
  .cards { grid-template-columns: repeat(3, 1fr); }
}
```

Use relative units (`rem`, `%`, `fr`) and `max-width` instead of fixed widths. Images should scale with `max-width: 100%; height: auto;`. The `srcset` and `sizes` attributes let the browser download a suitable image size, and `loading="lazy"` delays offscreen images.

The viewport meta tag is required for mobile scaling. Touch targets should be at least about 44 by 44 pixels. Text needs enough contrast against its background (WCAG AA asks for 4.5 to 1 for normal text).

### Interview questions
**Q: What does mobile first mean?**
A: Designing and writing CSS for small screens first, then enhancing for larger screens with `min-width` media queries.

**Q: What is a breakpoint?**
A: A screen width where the layout changes, set with a media query, usually where the content starts to look cramped.

**Q: How do you make images responsive?**
A: `max-width: 100%` and `height: auto`, plus `srcset` and `sizes` so smaller devices download smaller files.

**Q: Why is the viewport meta tag needed?**
A: Without it, mobile browsers render the page at a desktop width and zoom out, making text tiny.

**Q: What is the difference between `em` and `rem`?**
A: `em` is relative to the element's own font size (for `font-size` itself, the parent's), so nested values compound. `rem` is relative to the root element's font size, so it does not compound.

### Common mistakes
- Fixed pixel widths that overflow on small screens.
- Hiding important content on mobile instead of rearranging it.
- Tiny tap targets placed close together.

### Revision summary
- Mobile first with min-width media queries.
- Fluid units and responsive images.
- Contrast and touch target size matter.

## JavaScript Fundamentals
difficulty: Intermediate
Variables, types, functions, scope, closures and asynchronous code.

### Learning objectives
- Use `let`, `const` and the main data types correctly.
- Explain scope, hoisting, closures and `this`.
- Write asynchronous code with promises and `async`/`await`.

### Key concepts
`const` creates a binding that cannot be reassigned (the object it holds can still change); `let` is block scoped and can be reassigned; `var` is function scoped and hoisted, and is best avoided.

Primitive types: string, number, bigint, boolean, undefined, null, symbol. Everything else is an object. `===` compares without type conversion; `==` converts types first and causes surprises, so prefer `===`.

**Hoisting**: declarations are moved to the top of their scope. `var` variables start as `undefined`; `let` and `const` are in a temporal dead zone until declared; function declarations are fully hoisted.

A **closure** is a function that remembers variables from the scope where it was created:

```
function counter() {
  let count = 0;
  return () => ++count;
}
const next = counter();
next(); // 1
next(); // 2
```

`this` depends on how a function is called. Arrow functions do not have their own `this`; they use the surrounding one.

JavaScript runs on one thread with an **event loop**. Promises represent future values; `async` functions return promises and `await` pauses until one settles. Use `try`/`catch` around `await` to handle errors.

Useful array methods: `map`, `filter`, `reduce`, `find`, `some`, `every`.

### Interview questions
**Q: What is the difference between `let`, `const` and `var`?**
A: `var` is function scoped and hoisted as undefined. `let` and `const` are block scoped with a temporal dead zone; `const` cannot be reassigned.

**Q: What is a closure?**
A: A function together with the variables from its outer scope that it keeps access to after that scope has finished.

**Q: What is the event loop?**
A: The mechanism that runs queued callbacks when the call stack is empty. Microtasks (promise callbacks) run before the next macrotask (timers, events).

**Q: What is the difference between `null` and `undefined`?**
A: `undefined` means a value was never assigned. `null` is an intentional empty value set by the developer.

**Q: What is the difference between `map` and `forEach`?**
A: `map` returns a new array of transformed values. `forEach` returns nothing and is used for side effects.

### Common mistakes
- Using `==` and getting unexpected type conversion.
- Forgetting `await`, so a promise is used as if it were the value.
- Losing `this` when passing a method as a callback.

### Revision summary
- Prefer `const`, then `let`; avoid `var`.
- Use `===`.
- Closures keep outer variables alive.
- Promises and async/await for asynchronous work.

## Browser Fundamentals
difficulty: Intermediate
What happens between typing a URL and seeing a page, plus the DOM, events and storage.

### Learning objectives
- Describe the steps from a URL to a rendered page.
- Manipulate the DOM and handle events, including delegation.
- Compare cookies, localStorage and sessionStorage and know basic web security.

### Key concepts
Loading a page: the browser resolves the domain with DNS, opens a TCP connection with a TLS handshake for HTTPS, sends an HTTP request, and receives HTML. It parses HTML into the **DOM** and CSS into the **CSSOM**, combines them into a render tree, calculates layout, then paints. Scripts can block parsing unless they use `defer` or `async`.

The DOM is a tree of objects. `document.querySelector` finds elements; `addEventListener` attaches handlers. Events bubble from the target up to ancestors, which enables **event delegation**: one listener on a parent handles events for many children.

Storage: **cookies** are small, sent with every request to their domain, and can be `HttpOnly`, `Secure` and `SameSite`. **localStorage** keeps data with no expiry; **sessionStorage** keeps it for one tab session. Neither is sent automatically to the server, and both are readable by any script on the page.

Security basics: **XSS** injects scripts into a page; prevent it by escaping output and avoiding `innerHTML` with user data. **CSRF** tricks a signed-in browser into sending a request; prevent it with SameSite cookies and tokens. **CORS** controls which origins may read responses from another origin.

### Interview questions
**Q: What happens when you type a URL and press Enter?**
A: DNS lookup, TCP and TLS connection, HTTP request, response, HTML parsing into the DOM, CSS into the CSSOM, render tree, layout, paint, and script execution along the way.

**Q: What is event delegation?**
A: Attaching one listener to a parent and using `event.target` to handle events from its children, which works for elements added later and saves listeners.

**Q: What is the difference between localStorage and cookies?**
A: Cookies are sent with requests and can be HttpOnly; localStorage stays in the browser, holds more data and is readable by scripts.

**Q: What is CORS?**
A: A browser rule that blocks reading responses from another origin unless that server allows it with `Access-Control-Allow-Origin` headers.

**Q: What are reflow and repaint?**
A: Reflow recalculates layout after size or position changes; repaint redraws pixels after visual changes. Reflow is more expensive.

### Common mistakes
- Storing auth tokens or secrets in localStorage without considering XSS.
- Inserting user text with `innerHTML`.
- Reading layout values in a loop, forcing repeated reflows.

### Revision summary
- URL to pixels: DNS, connection, request, DOM, CSSOM, layout, paint.
- Events bubble; use delegation.
- Know XSS, CSRF and CORS.

## Working with REST APIs
difficulty: Intermediate
Calling backend APIs from the browser and handling the results well.

### Learning objectives
- Call APIs with `fetch` and handle JSON, errors and loading states.
- Use HTTP methods and status codes correctly from the client side.
- Send authenticated requests safely.

### Key concepts
`fetch` returns a promise that resolves on any HTTP response, even 404 or 500; check `response.ok` before reading data:

```
async function loadUser(id) {
  const res = await fetch(`/api/users/${id}`);
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return res.json();
}
```

Send JSON with `method: 'POST'`, a `Content-Type: application/json` header and `body: JSON.stringify(data)`. Show loading and error states so users know what is happening, and disable buttons while a request runs to avoid duplicates.

Common status codes for the client: 200 and 201 for success, 400 and 422 for invalid input (show the message), 401 to send the user to sign in, 403 for no permission, 404 for missing data, 429 to slow down, 5xx for server problems (offer a retry).

Authentication tokens usually go in the `Authorization: Bearer` header. HttpOnly cookies cannot be read by scripts, which protects them from XSS. Libraries such as Axios add interceptors for tokens and errors.

### Interview questions
**Q: Does `fetch` reject on a 404?**
A: No. It rejects only on network failure. You must check `response.ok` or `response.status`.

**Q: How do you cancel a fetch request?**
A: Pass an `AbortController` signal and call `controller.abort()`, for example when a component unmounts or a newer search starts.

**Q: What is debouncing and when is it used with APIs?**
A: Waiting until the user stops typing for a short time before sending a request, used for search boxes to avoid a request per keystroke.

**Q: Where should you validate data?**
A: On the client for quick feedback and always on the server for security.

**Q: What is a preflight request?**
A: An `OPTIONS` request the browser sends before some cross-origin requests to check that the server allows the method and headers.

### Common mistakes
- Assuming every response is successful JSON.
- No loading or error state.
- Firing a request on every keystroke.

### Revision summary
- Check `response.ok`.
- Loading, error and empty states for every request.
- Debounce searches; abort stale requests.

## React Fundamentals
difficulty: Advanced
Components, props, state, hooks and rendering, as asked in frontend interviews.

### Learning objectives
- Build components with props and state.
- Use `useState`, `useEffect`, `useMemo`, `useCallback` and `useRef` correctly.
- Explain rendering, keys and when components re-render.

### Key concepts
React builds UIs from **components**: functions that return JSX. **Props** pass data from parent to child and are read only. **State** is data a component owns; changing it with its setter re-renders the component.

```
function Counter() {
  const [count, setCount] = useState(0);
  return <button onClick={() => setCount((c) => c + 1)}>Clicked {count}</button>;
}
```

`useEffect` runs side effects after render, such as fetching data or subscriptions. Its dependency array controls when it re-runs; returning a function cleans up. `useMemo` caches a computed value and `useCallback` caches a function between renders. `useRef` holds a mutable value or a DOM reference without causing re-renders.

React compares the new element tree with the previous one (reconciliation) and updates only what changed in the DOM. Lists need a stable, unique `key` so React can match items; array indexes are unsafe when items can move.

A component re-renders when its state changes, its parent re-renders, or a context it uses changes. Lift state up to the closest common parent when siblings need it; use Context for data many components need, such as the signed-in user.

### Interview questions
**Q: What is the difference between props and state?**
A: Props come from the parent and are read only. State belongs to the component and changes over time through its setter.

**Q: Why do lists need keys?**
A: Keys let React match old and new items, so it updates, moves or removes the right elements and keeps their state.

**Q: When does `useEffect` run?**
A: After the render is committed. With no array it runs after every render, with `[]` once after mount, and with dependencies whenever they change. The cleanup runs before the next effect and on unmount.

**Q: What is the virtual DOM?**
A: A lightweight description of the UI that React compares between renders to compute the minimal changes to the real DOM.

**Q: What are controlled components?**
A: Form inputs whose value comes from React state and changes through an `onChange` handler, so React is the single source of truth.

### Common mistakes
- Mutating state directly instead of creating a new object or array.
- Missing dependencies in `useEffect`, causing stale data.
- Using the array index as a key for lists that change order.

### Revision summary
- Components, props (read only), state (owned).
- Effects for side effects, with correct dependencies and cleanup.
- Stable keys for lists.
