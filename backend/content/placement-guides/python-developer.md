---
role: Python Developer
slug: python-developer
icon: Terminal
version: 1.0
reviewed: 2026-12-07
description: Python fundamentals to interview-ready backend skills: OOP, exceptions, collections, SQL, REST APIs, FastAPI and Django basics, and Git.
---

# Python Developer Placement Guide

## Python Fundamentals
difficulty: Beginner
How Python runs your code, its core data types and the rules for names, mutability and functions.

### Learning objectives
- Explain how the Python interpreter runs a script and what bytecode is.
- Tell mutable and immutable types apart and predict what happens when they are passed to a function.
- Use functions with default, keyword, `*args` and `**kwargs` parameters correctly.

### Key concepts
Python is an interpreted, dynamically typed language. CPython, the standard implementation, compiles source code to bytecode and runs it on a virtual machine. Types belong to objects, not to variable names: a name is a label that points at an object.

Built-in types fall into two groups. Immutable types (`int`, `float`, `str`, `tuple`, `frozenset`, `bytes`) cannot change after creation; operations that look like changes create a new object. Mutable types (`list`, `dict`, `set`, `bytearray`) can change in place.

Python passes arguments by object reference (often called pass by assignment). A function receives a reference to the same object. If the object is mutable and the function changes it in place, the caller sees the change. Rebinding the parameter to a new object does not affect the caller.

Truthiness: `0`, `0.0`, `''`, `[]`, `{}`, `set()`, `None` and `False` are falsy; most other values are truthy. `is` compares identity (same object), `==` compares value.

```
def add_item(item, bucket=None):
    if bucket is None:
        bucket = []
    bucket.append(item)
    return bucket
```

### Interview questions
**Q: What is the difference between a list and a tuple?**
A: A list is mutable and is used for collections that change. A tuple is immutable, can be used as a dictionary key when all its items are hashable, and signals a fixed record of values.

**Q: Why is a mutable default argument a problem?**
A: Default values are evaluated once, when the function is defined. A default list or dict is shared by every call, so changes from one call leak into the next. Use `None` as the default and create the object inside the function.

**Q: What is the difference between `is` and `==`?**
A: `is` checks whether two names point to the same object. `==` checks whether the values are equal, using `__eq__`. Use `is` for `None` checks.

**Q: What do `*args` and `**kwargs` do?**
A: `*args` collects extra positional arguments into a tuple. `**kwargs` collects extra keyword arguments into a dict. They are also used to unpack a sequence or mapping when calling a function.

**Q: Is Python compiled or interpreted?**
A: Both, in a sense. CPython compiles source to bytecode (cached in `.pyc` files) and then interprets that bytecode on its virtual machine.

### Common mistakes
- Using a mutable object such as `[]` as a default argument.
- Comparing to `None` with `==` instead of `is`.
- Expecting a function that rebinds a parameter to change the caller's variable.

### Revision summary
- Names point to objects; types live on objects.
- Immutable: int, float, str, tuple, frozenset. Mutable: list, dict, set.
- Arguments are passed by object reference.
- Default values are evaluated once at definition time.

## Object-Oriented Programming
difficulty: Intermediate
matches: OOP
Classes, objects, inheritance and the four pillars of OOP as Python implements them.

### Learning objectives
- Write classes with instance attributes, class attributes and methods.
- Explain encapsulation, inheritance, polymorphism and abstraction with Python examples.
- Use special (dunder) methods and understand method resolution order.

### Key concepts
A class is a blueprint; an object is an instance of it. `__init__` initialises a new instance. Instance attributes belong to one object; class attributes are shared by all instances.

**Encapsulation** groups data with the methods that work on it. Python has no private keyword: a single underscore (`_name`) marks an attribute as internal by convention, and a double underscore (`__name`) triggers name mangling to avoid clashes in subclasses.

**Inheritance** lets a class reuse and extend another. `super()` calls the parent implementation. Python supports multiple inheritance and uses the Method Resolution Order (MRO, C3 linearisation) to decide which method runs; `ClassName.__mro__` shows it.

**Polymorphism** means different classes can be used through the same interface. Python relies on duck typing: if an object has the needed method, it can be used.

**Abstraction** hides details behind a simple interface. The `abc` module provides `ABC` and `@abstractmethod` to define methods that subclasses must implement.

Special methods customise behaviour: `__str__` and `__repr__` for text, `__eq__` and `__hash__` for comparison, `__len__`, `__iter__`, `__enter__` and `__exit__` for context managers.

```
class Account:
    bank = "AspireBank"          # class attribute

    def __init__(self, owner, balance=0):
        self.owner = owner       # instance attributes
        self._balance = balance

    @property
    def balance(self):
        return self._balance
```

### Interview questions
**Q: What is the difference between `@staticmethod` and `@classmethod`?**
A: A static method receives no automatic first argument and behaves like a plain function inside the class namespace. A class method receives the class as `cls`, so it can create instances or read class attributes; it is often used for alternative constructors.

**Q: What is `self`?**
A: The instance the method was called on. Python passes it automatically as the first argument of instance methods.

**Q: What is the difference between `__str__` and `__repr__`?**
A: `__str__` returns a readable description for users. `__repr__` returns an unambiguous description for developers, ideally one that could recreate the object. `print` uses `__str__` and falls back to `__repr__`.

**Q: How does Python resolve a method in multiple inheritance?**
A: It follows the MRO computed by C3 linearisation: the class itself, then its parents from left to right, keeping each class after all of its subclasses.

**Q: What is a property?**
A: A method exposed like an attribute using `@property`. It lets you add validation or computation later without changing how callers access the value.

### Common mistakes
- Defining a mutable class attribute (such as a list) and changing it through one instance, which changes it for all.
- Forgetting to call `super().__init__()` in a subclass that needs the parent's setup.
- Overriding `__eq__` without defining `__hash__`, which makes objects unhashable.

### Revision summary
- Four pillars: encapsulation, inheritance, polymorphism, abstraction.
- `_name` is a convention; `__name` is mangled.
- MRO decides method lookup in multiple inheritance.
- Use `@property` for controlled attribute access.

## Exceptions and Error Handling
difficulty: Beginner
matches: Exception Handling
How Python signals errors and how to handle, raise and define exceptions cleanly.

### Learning objectives
- Use `try`, `except`, `else` and `finally` correctly.
- Raise built-in and custom exceptions with useful messages.
- Use context managers to release resources reliably.

### Key concepts
An exception is an object that interrupts normal flow when an error occurs. Uncaught exceptions travel up the call stack and end the program with a traceback.

```
try:
    value = int(text)
except ValueError:
    value = 0
else:
    print("parsed")      # runs only if no exception
finally:
    print("always runs") # cleanup
```

Catch the most specific exception you can handle. A bare `except:` also catches `KeyboardInterrupt` and `SystemExit`, which hides real problems. `except Exception:` is the widest reasonable catch.

Custom exceptions subclass `Exception` and make errors meaningful to callers. `raise NewError(...) from err` keeps the original cause in the traceback.

Context managers (`with` statement) guarantee cleanup, such as closing files or releasing locks, even when an exception occurs. They are built with `__enter__` and `__exit__` or with `contextlib.contextmanager`.

### Interview questions
**Q: When does the `else` block of a try statement run?**
A: Only when the `try` block finishes without raising an exception. It keeps code that should not be protected by the `except` out of the `try` block.

**Q: Does `finally` run if the try block returns?**
A: Yes. `finally` runs on normal exit, on `return`, and when an exception is raised, before control leaves the statement.

**Q: Why avoid a bare `except:`?**
A: It catches everything, including `KeyboardInterrupt` and `SystemExit`, and hides bugs. Catch specific exceptions instead.

**Q: What is the difference between an error and an exception?**
A: In Python, errors are reported as exceptions. Syntax errors are found before the code runs; other exceptions occur at run time and can be handled.

**Q: How do you create a custom exception?**
A: Define a class that inherits from `Exception` (or a more specific built-in), optionally with extra attributes, and raise it where the error is detected.

### Common mistakes
- Catching an exception and silently passing, which hides the failure.
- Putting too much code inside `try`, so unrelated errors are caught by accident.
- Opening files without `with`, leaving them open after an error.

### Revision summary
- `try` / `except` / `else` / `finally`, each with a clear role.
- Catch specific exceptions; never a bare `except:`.
- Use `raise ... from ...` to keep the cause.
- Use `with` for resources.

## Collections and Built-in Data Structures
difficulty: Intermediate
matches: Data Structures
Lists, dictionaries, sets, tuples and the `collections` module, with their time complexity.

### Learning objectives
- Pick the right built-in structure for a task based on its operations and cost.
- Use comprehensions and generators.
- Use `Counter`, `defaultdict`, `deque` and `namedtuple`.

### Key concepts
| Structure | Ordered | Mutable | Typical lookup |
|---|---|---|---|
| list | Yes | Yes | O(1) by index, O(n) search |
| tuple | Yes | No | O(1) by index |
| dict | Insertion order | Yes | O(1) average by key |
| set | No | Yes | O(1) average membership |

Dictionaries and sets are hash tables, so keys and set items must be hashable. Since Python 3.7 dictionaries keep insertion order.

Comprehensions build collections concisely: `[x * x for x in nums if x > 0]`. Generator expressions use parentheses and produce items lazily, saving memory for large data. A function with `yield` is a generator function.

The `collections` module adds: `Counter` (count items), `defaultdict` (default value for missing keys), `deque` (O(1) appends and pops at both ends, good for queues), `namedtuple` (tuple with named fields) and `OrderedDict` (order-aware operations such as `move_to_end`).

### Interview questions
**Q: Why is checking membership in a set faster than in a list?**
A: A set uses hashing, so membership is O(1) on average. A list must be scanned item by item, which is O(n).

**Q: What is the difference between a list comprehension and a generator expression?**
A: A list comprehension builds the whole list in memory. A generator expression yields one item at a time on demand, which uses less memory for large or infinite sequences.

**Q: How would you count word frequencies?**
A: Use `collections.Counter(words)`, then `most_common(n)` for the top items.

**Q: Why should you use a deque for a queue instead of a list?**
A: `list.pop(0)` is O(n) because every item shifts. `deque.popleft()` is O(1).

**Q: Can a list be a dictionary key?**
A: No. Lists are mutable and unhashable. Use a tuple of hashable items instead.

### Common mistakes
- Changing a list while iterating over it.
- Using `list.pop(0)` in a loop for queue processing.
- Copying nested lists with `list.copy()` and expecting a deep copy; use `copy.deepcopy` when needed.

### Revision summary
- list: ordered, mutable. tuple: ordered, immutable. dict: key value, hashed. set: unique, hashed.
- Generators save memory by producing values lazily.
- Counter, defaultdict, deque and namedtuple solve common tasks.

## SQL for Python Developers
difficulty: Intermediate
matches: SQL
Relational database basics and how Python code talks to SQL databases safely.

### Learning objectives
- Write SELECT queries with filtering, joins, grouping and ordering.
- Explain primary keys, foreign keys, normalisation and indexes.
- Run parameterised queries from Python and describe what an ORM does.

### Key concepts
A relational database stores data in tables of rows and columns. A **primary key** uniquely identifies a row. A **foreign key** references a primary key in another table and enforces the relationship.

Core query pattern:

```
SELECT d.name, COUNT(e.id) AS staff
FROM departments d
LEFT JOIN employees e ON e.department_id = d.id
WHERE d.active = TRUE
GROUP BY d.name
HAVING COUNT(e.id) > 5
ORDER BY staff DESC;
```

`WHERE` filters rows before grouping; `HAVING` filters groups after aggregation. `INNER JOIN` keeps only matching rows; `LEFT JOIN` keeps every row from the left table.

**Normalisation** removes duplicated data by splitting it into related tables (1NF, 2NF, 3NF). **Indexes** speed up reads on searched columns but slow down writes and use space.

**Transactions** group statements so they succeed or fail together, following ACID: atomicity, consistency, isolation, durability.

From Python, always pass values as parameters, never by string formatting, to prevent SQL injection: `cursor.execute("SELECT * FROM users WHERE email = %s", (email,))`. ORMs such as SQLAlchemy and the Django ORM map tables to classes and build parameterised SQL for you.

### Interview questions
**Q: What is the difference between WHERE and HAVING?**
A: WHERE filters individual rows before grouping. HAVING filters groups after aggregate functions are applied.

**Q: What is SQL injection and how do you prevent it?**
A: It is an attack where user input changes the meaning of a query. Prevent it with parameterised queries or an ORM, never by concatenating input into SQL.

**Q: What is the difference between INNER JOIN and LEFT JOIN?**
A: INNER JOIN returns only rows with a match in both tables. LEFT JOIN returns all rows from the left table, with NULLs where the right table has no match.

**Q: When would you add an index?**
A: On columns used often in WHERE, JOIN or ORDER BY on large tables, when reads matter more than the extra write cost.

**Q: What does ACID stand for?**
A: Atomicity, Consistency, Isolation and Durability: the guarantees that make transactions reliable.

### Common mistakes
- Building SQL strings with f-strings and user input.
- Selecting every column with `SELECT *` when only a few are needed.
- Forgetting that comparing with NULL needs `IS NULL`, not `= NULL`.

### Revision summary
- Keys: primary identifies, foreign relates.
- WHERE before grouping, HAVING after.
- Parameterise every query.
- Indexes trade write speed for read speed.

## REST APIs
difficulty: Intermediate
How web APIs are designed with HTTP methods, status codes and JSON.

### Learning objectives
- Explain REST principles and resource-based URLs.
- Use the right HTTP method and status code for each operation.
- Describe authentication with tokens and common API security basics.

### Key concepts
REST (Representational State Transfer) models data as resources identified by URLs, such as `/users/42`. Clients use HTTP methods to act on them, and requests are stateless: each one carries everything the server needs.

| Method | Use | Idempotent |
|---|---|---|
| GET | Read | Yes |
| POST | Create | No |
| PUT | Replace | Yes |
| PATCH | Partial update | Not guaranteed |
| DELETE | Remove | Yes |

Status codes tell the client what happened: 200 OK, 201 Created, 204 No Content, 400 Bad Request, 401 Unauthorized (not signed in), 403 Forbidden (signed in but not allowed), 404 Not Found, 409 Conflict, 422 Unprocessable Entity (validation failed), 429 Too Many Requests, 500 Internal Server Error.

APIs usually exchange JSON. Large lists are paginated with `limit` and `offset` or cursors. Authentication commonly uses tokens such as JWT sent in the `Authorization: Bearer` header. Validate all input on the server, use HTTPS, and rate limit sensitive endpoints.

### Interview questions
**Q: What does idempotent mean?**
A: Repeating the same request has the same effect as sending it once. GET, PUT and DELETE are idempotent; POST is not.

**Q: What is the difference between 401 and 403?**
A: 401 means the client is not authenticated. 403 means the client is authenticated but does not have permission.

**Q: What is the difference between PUT and PATCH?**
A: PUT replaces the whole resource with the request body. PATCH changes only the fields that are sent.

**Q: Why should a REST API be stateless?**
A: Each request is self-contained, so any server can handle it. This makes scaling and caching simpler.

**Q: How do you version an API?**
A: Common ways are a path prefix such as `/v1/`, a header, or a query parameter. A path prefix is the most visible and widely used.

### Common mistakes
- Using GET for actions that change data.
- Returning 200 with an error message instead of a proper error status.
- Trusting client-side validation only.

### Revision summary
- Resources in URLs, actions in HTTP methods.
- Know the common status codes, especially 401 vs 403 and 400 vs 422.
- Stateless, paginated, validated, authenticated.

## FastAPI and Django Basics
difficulty: Intermediate
The two most common Python web frameworks and when to use each.

### Learning objectives
- Build a small FastAPI endpoint with validation using Pydantic.
- Describe Django's MVT structure, ORM and admin.
- Compare FastAPI and Django for a given project.

### Key concepts
**FastAPI** is a modern, asynchronous framework. Routes are functions decorated with the HTTP method. Type hints and Pydantic models validate input and generate interactive OpenAPI documentation automatically. Dependencies (`Depends`) share logic such as database sessions or the current user.

```
from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI()

class Item(BaseModel):
    name: str
    price: float

@app.post("/items", status_code=201)
async def create_item(item: Item):
    return item
```

**Django** is a full-featured framework with an ORM, migrations, authentication, an admin site and templates included. It follows Model, View, Template (MVT): models define data, views handle requests, templates render HTML. Django REST Framework adds serializers and viewsets for APIs. URLs map to views in `urls.py`; migrations are created with `makemigrations` and applied with `migrate`.

Choose FastAPI for fast, typed APIs and async workloads. Choose Django when you want many built-in features such as admin, auth and templating in one package.

### Interview questions
**Q: What is Pydantic used for in FastAPI?**
A: It validates and parses request data into typed models and serialises responses. Invalid input returns a 422 response automatically.

**Q: What is dependency injection in FastAPI?**
A: Declaring a parameter with `Depends(func)` makes FastAPI call `func` and pass its result, which is used for sessions, auth and shared settings.

**Q: What is a Django migration?**
A: A versioned file describing a database schema change, generated from model changes and applied in order to keep the database in sync.

**Q: What does async give you in FastAPI?**
A: The server can handle other requests while one waits on I/O such as a database or HTTP call, improving throughput for I/O-bound work.

**Q: What is the N+1 query problem?**
A: Loading a list and then running one extra query per item to fetch related data. Fix it with joins or eager loading such as `select_related` in Django or `selectinload` in SQLAlchemy.

### Common mistakes
- Calling blocking code inside an `async` endpoint, which stalls the event loop.
- Editing the database schema by hand instead of through migrations.
- Returning ORM objects with sensitive fields such as password hashes.

### Revision summary
- FastAPI: async, typed, Pydantic validation, automatic docs.
- Django: batteries included, ORM, migrations, admin, MVT.
- Watch for blocking calls and N+1 queries.

## Git and Version Control
difficulty: Beginner
The daily Git workflow and the concepts interviewers expect you to know.

### Learning objectives
- Use the basic commands: clone, status, add, commit, push, pull.
- Work with branches, merges and pull requests.
- Resolve a merge conflict and undo common mistakes safely.

### Key concepts
Git is a distributed version control system: every clone has the full history. Changes move through three areas: the working directory, the staging area (index) and the repository (commits).

```
git checkout -b feature/login   # new branch
git add app.py                  # stage
git commit -m "Add login form"  # record
git push -u origin feature/login
```

A branch is a movable pointer to a commit. **Merge** combines branches and may create a merge commit. **Rebase** replays commits on top of another branch for a linear history; do not rebase commits others already use. A **merge conflict** happens when both sides change the same lines; edit the file, keep the right code, then add and commit.

Undo safely: `git restore file` discards working changes, `git restore --staged file` unstages, `git revert <commit>` creates a new commit that undoes an old one (safe on shared branches). `git reset --hard` discards history and work and should be used with care. `.gitignore` keeps files such as secrets and build output out of the repository.

### Interview questions
**Q: What is the difference between git fetch and git pull?**
A: `fetch` downloads new commits without changing your branch. `pull` is `fetch` followed by a merge (or rebase) into the current branch.

**Q: What is the difference between merge and rebase?**
A: Merge keeps both histories and adds a merge commit. Rebase rewrites your commits on top of the target branch for a straight history.

**Q: How do you undo a commit that is already pushed?**
A: Use `git revert <commit>`, which adds a new commit reversing it without rewriting shared history.

**Q: What is a pull request?**
A: A request to merge a branch into another on a hosting service, where teammates review and discuss the change first.

**Q: Why should secrets never be committed?**
A: Anyone with access to the history can read them, even after deletion. Keep them in environment variables and list secret files in `.gitignore`.

### Common mistakes
- Committing directly to the main branch instead of using a feature branch.
- Using `git push --force` on a shared branch.
- Writing vague commit messages such as "changes".

### Revision summary
- Working directory, staging area, repository.
- Branch for each change; merge through pull requests.
- Revert on shared branches; reset only locally.
