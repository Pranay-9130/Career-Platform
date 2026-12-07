---
role: Software Developer
slug: software-developer
icon: Cpu
version: 1.0
reviewed: 2026-12-07
description: Core computer science for software roles: programming fundamentals, data structures and algorithms, OOP, DBMS, operating systems, networking and software engineering.
---

# Software Developer Placement Guide

## Programming Fundamentals
difficulty: Beginner
Variables, control flow, functions, recursion and how memory is used.

### Learning objectives
- Explain variables, types, control flow and functions in any mainstream language.
- Write and trace recursive functions.
- Describe stack and heap memory and pass by value versus pass by reference.

### Key concepts
Every program combines data (variables of some type), control flow (sequence, conditions with `if`/`else` or `switch`, loops with `for`/`while`) and functions that group reusable logic.

**Static typing** (C, C++, Java) checks types at compile time; **dynamic typing** (Python, JavaScript) checks at run time. **Compiled** languages translate to machine code or bytecode before running; **interpreted** languages are executed by an interpreter, often after compiling to bytecode.

**Recursion** is a function calling itself. It needs a base case that stops it and a step that moves toward the base case. Each call adds a frame to the call stack, so very deep recursion can cause a stack overflow.

```
int factorial(int n) {
    if (n <= 1) return 1;       // base case
    return n * factorial(n - 1);
}
```

Memory: the **stack** stores function frames and local variables, is fast and freed automatically when a function returns. The **heap** stores dynamically allocated objects that live beyond a single call; it is freed manually (C, C++) or by a garbage collector (Java, Python).

Pass by value copies the argument; pass by reference passes access to the original. Java passes object references by value; C++ supports both with references and pointers.

### Interview questions
**Q: What is the difference between the stack and the heap?**
A: The stack holds call frames and local variables with automatic, last in first out allocation. The heap holds dynamically allocated objects that live until freed or garbage collected.

**Q: What is a stack overflow?**
A: Running out of stack space, usually from infinite or very deep recursion.

**Q: What makes a recursive function correct?**
A: A base case that ends the recursion and a recursive step that always moves closer to the base case.

**Q: What is the difference between compiled and interpreted languages?**
A: Compiled code is translated ahead of time into machine code or bytecode; interpreted code is executed by an interpreter at run time. Many languages mix both.

**Q: What is the difference between `while` and `do while`?**
A: A `while` loop checks the condition before each run, so it may run zero times. A `do while` loop runs the body once before checking.

### Common mistakes
- Recursion without a reachable base case.
- Off-by-one errors in loop bounds.
- Assuming a function can change a caller's primitive variable in a pass by value language.

### Revision summary
- Data, control flow, functions.
- Recursion needs a base case.
- Stack for frames, heap for dynamic objects.

## Data Structures
difficulty: Intermediate
Arrays, linked lists, stacks, queues, hash tables, trees and graphs.

### Learning objectives
- State the time complexity of common operations on each structure.
- Choose the right structure for a problem.
- Explain trees, heaps and graph representations.

### Key concepts
| Structure | Access | Search | Insert or delete |
|---|---|---|---|
| Array | O(1) | O(n) | O(n) |
| Linked list | O(n) | O(n) | O(1) at a known node |
| Stack or queue | top or front only | O(n) | O(1) |
| Hash table | n/a | O(1) average | O(1) average |
| Balanced BST | O(log n) | O(log n) | O(log n) |

A **stack** is last in, first out (undo, function calls, bracket matching). A **queue** is first in, first out (scheduling, breadth-first search).

A **hash table** maps keys to slots with a hash function. Collisions are handled by chaining or open addressing. Average operations are O(1); the worst case is O(n).

A **binary search tree** keeps smaller keys left and larger keys right. Balanced trees (AVL, red-black) keep height O(log n). A **heap** is a complete binary tree where each parent is smaller (min heap) or larger (max heap) than its children; it gives O(1) access to the min or max and O(log n) insert and remove, and is used for priority queues.

A **graph** has vertices and edges, directed or undirected, weighted or not. It is stored as an adjacency list (good for sparse graphs) or an adjacency matrix (good for dense graphs).

### Interview questions
**Q: When would you use a linked list over an array?**
A: When you insert or delete often in the middle at known positions and do not need random access by index.

**Q: How does a hash table handle collisions?**
A: Chaining stores colliding entries in a list per slot; open addressing probes for another free slot.

**Q: What is the difference between a BST and a heap?**
A: A BST keeps a sorted order for searching; a heap only guarantees that each parent beats its children, giving fast access to the minimum or maximum.

**Q: How do you implement a queue using two stacks?**
A: Push onto the first stack; to dequeue, if the second stack is empty, move all items from the first to the second, then pop from the second. Each item moves once, so operations are amortised O(1).

**Q: Adjacency list or matrix?**
A: A list uses O(V + E) space and suits sparse graphs; a matrix uses O(V squared) space but checks an edge in O(1).

### Common mistakes
- Forgetting that hash table operations are O(n) in the worst case.
- Assuming any BST is O(log n); an unbalanced one can be O(n).
- Losing the next pointer while editing a linked list.

### Revision summary
- Know the complexity table.
- Stack LIFO, queue FIFO, heap for priorities.
- Balanced trees keep log n height.

## Algorithms and Complexity
difficulty: Intermediate
Big O, sorting, searching, recursion patterns, graph traversal and dynamic programming.

### Learning objectives
- Analyse time and space complexity with Big O.
- Explain common sorting algorithms and binary search.
- Apply BFS, DFS and basic dynamic programming.

### Key concepts
**Big O** describes how running time or memory grows with input size in the worst case, ignoring constants. Common orders: O(1) < O(log n) < O(n) < O(n log n) < O(n squared) < O(2 to the n).

Sorting:

| Algorithm | Average | Worst | Stable |
|---|---|---|---|
| Bubble or insertion | O(n squared) | O(n squared) | Yes |
| Merge sort | O(n log n) | O(n log n) | Yes |
| Quick sort | O(n log n) | O(n squared) | No |
| Heap sort | O(n log n) | O(n log n) | No |

**Binary search** finds a value in a sorted array in O(log n) by halving the search range each step.

**BFS** explores a graph level by level with a queue and finds shortest paths in unweighted graphs. **DFS** goes deep first with a stack or recursion and is used for cycle detection, topological sorting and connected components.

**Dynamic programming** solves problems with overlapping subproblems and optimal substructure by storing results, either top down with memoisation or bottom up with a table. Classic examples: Fibonacci, coin change, longest common subsequence, 0/1 knapsack.

**Greedy** algorithms pick the best local choice each step; they work only when that leads to a global optimum, for example activity selection.

### Interview questions
**Q: Why is quick sort fast in practice despite an O(n squared) worst case?**
A: With good pivots it averages O(n log n), sorts in place and has good cache behaviour. Random or median pivots make the worst case unlikely.

**Q: What does stable sorting mean?**
A: Equal elements keep their original relative order.

**Q: When do you use BFS instead of DFS?**
A: For the shortest path in an unweighted graph or level-order processing. DFS suits exploring all paths, cycle detection and topological order.

**Q: What is the difference between memoisation and tabulation?**
A: Memoisation caches results of a top-down recursive solution. Tabulation fills a table bottom up iteratively.

**Q: What is the time complexity of binary search and why?**
A: O(log n), because each comparison halves the remaining range.

### Common mistakes
- Binary search on unsorted data.
- Integer overflow in `(low + high) / 2`; use `low + (high - low) / 2`.
- Using greedy where it does not give the optimal answer.

### Revision summary
- Big O compares growth rates.
- Merge sort is stable and always n log n.
- BFS shortest path, DFS deep exploration.
- DP stores subproblem results.

## Object-Oriented Programming
difficulty: Intermediate
Classes, the four pillars and design principles that interviewers ask about.

### Learning objectives
- Explain encapsulation, abstraction, inheritance and polymorphism.
- Compare overloading and overriding, abstract classes and interfaces.
- Describe the SOLID principles with simple examples.

### Key concepts
A **class** defines state and behaviour; an **object** is an instance.

- **Encapsulation**: keep data private and expose it through methods, protecting invariants.
- **Abstraction**: show what an object does, hide how.
- **Inheritance**: a subclass reuses and extends a parent (an "is a" relationship).
- **Polymorphism**: one interface, many forms. Compile-time polymorphism is method overloading (same name, different parameters). Run-time polymorphism is method overriding (subclass replaces a parent method, chosen by the actual object type).

An **abstract class** can have state and some implemented methods but cannot be instantiated. An **interface** defines a contract that unrelated classes can implement; a class can implement many interfaces.

**Composition** ("has a") often beats inheritance because it is more flexible and avoids deep hierarchies.

**SOLID**:
- Single responsibility: one reason to change per class.
- Open/closed: open for extension, closed for modification.
- Liskov substitution: subclasses must work wherever the parent is expected.
- Interface segregation: many small interfaces beat one large one.
- Dependency inversion: depend on abstractions, not concrete classes.

### Interview questions
**Q: What is the difference between overloading and overriding?**
A: Overloading is several methods with the same name and different parameters in one class, resolved at compile time. Overriding is a subclass redefining a parent method with the same signature, resolved at run time.

**Q: Abstract class or interface?**
A: Use an abstract class to share code and state among closely related classes. Use an interface to define a capability that unrelated classes can implement.

**Q: Why prefer composition over inheritance?**
A: Composition combines behaviour from parts that can change independently, avoiding tight coupling and fragile base classes.

**Q: Explain the Liskov substitution principle.**
A: Code that works with a parent type must keep working when given any subclass, without surprises.

**Q: What is a constructor?**
A: A special method that initialises a new object. It has no return type and can be overloaded in languages such as Java and C++.

### Common mistakes
- Using inheritance only to reuse code where no "is a" relationship exists.
- Exposing internal fields publicly.
- Large classes that handle many responsibilities.

### Revision summary
- Four pillars with examples.
- Overloading compile time, overriding run time.
- SOLID and composition over inheritance.

## Database Management Systems
difficulty: Intermediate
Relational model, SQL, normalisation, transactions and indexing.

### Learning objectives
- Write SQL queries with joins, grouping and subqueries.
- Explain normal forms, keys and ACID properties.
- Describe indexes and isolation levels.

### Key concepts
A **DBMS** stores and manages data; a relational DBMS organises it in tables linked by keys. Keys: **primary** (unique row identifier), **candidate** (any column set that could be primary), **foreign** (reference to another table), **composite** (several columns together).

**Normalisation** reduces redundancy: 1NF (atomic values, no repeating groups), 2NF (1NF and no partial dependency on part of a composite key), 3NF (2NF and no transitive dependency between non-key columns), BCNF (every determinant is a candidate key).

**ACID** transactions: atomicity (all or nothing), consistency (rules hold before and after), isolation (concurrent transactions do not interfere), durability (committed data survives crashes).

Isolation problems: dirty read (reading uncommitted data), non-repeatable read (a row changes between reads), phantom read (new rows appear). Isolation levels from weakest to strongest: read uncommitted, read committed, repeatable read, serializable.

An **index** (usually a B-tree) speeds up lookups and range queries at the cost of extra storage and slower writes. A clustered index orders the table itself; a table has at most one.

SQL commands: DDL (`CREATE`, `ALTER`, `DROP`), DML (`SELECT`, `INSERT`, `UPDATE`, `DELETE`), DCL (`GRANT`, `REVOKE`), TCL (`COMMIT`, `ROLLBACK`).

### Interview questions
**Q: What is the difference between DELETE, TRUNCATE and DROP?**
A: DELETE removes chosen rows and can be rolled back in a transaction. TRUNCATE removes all rows quickly without row-by-row logging. DROP removes the whole table and its structure.

**Q: What is a deadlock in databases?**
A: Two transactions each hold a lock the other needs, so both wait forever. The DBMS detects it and rolls one back.

**Q: Explain 2NF and 3NF.**
A: 2NF removes columns that depend on only part of a composite key. 3NF removes columns that depend on other non-key columns instead of the key.

**Q: Find the second highest salary.**
A: `SELECT MAX(salary) FROM employees WHERE salary < (SELECT MAX(salary) FROM employees);` or use `DENSE_RANK()` in a window function.

**Q: SQL or NoSQL?**
A: SQL for structured data, relationships and strong consistency. NoSQL (document, key-value, column, graph) for flexible schemas or very large scale with simpler access patterns.

### Common mistakes
- Comparing with NULL using `=`.
- Over-indexing tables with heavy writes.
- Confusing WHERE (rows) with HAVING (groups).

### Revision summary
- Keys, normal forms, ACID.
- Isolation levels and their anomalies.
- Indexes speed reads, slow writes.

## Operating Systems
difficulty: Advanced
Processes, threads, scheduling, synchronisation, deadlocks and memory management.

### Learning objectives
- Distinguish processes and threads and explain context switching.
- Describe CPU scheduling and synchronisation tools.
- Explain deadlock conditions, paging and virtual memory.

### Key concepts
A **process** is a running program with its own memory space. A **thread** is a unit of execution inside a process; threads share the process's memory, so they are lighter but need synchronisation. A **context switch** saves one task's state and loads another's.

**CPU scheduling** decides which ready task runs: FCFS (first come first served), SJF (shortest job first), Round Robin (time slices), and priority scheduling (risk of starvation, solved by ageing).

A **race condition** happens when the result depends on timing of threads accessing shared data. The code that touches shared data is the **critical section**. Tools: a **mutex** (one owner at a time), a **semaphore** (a counter allowing a set number of holders), and monitors or condition variables.

**Deadlock** needs all four conditions: mutual exclusion, hold and wait, no preemption, circular wait. Prevent it by breaking one, for example by always acquiring locks in the same order. The banker's algorithm avoids unsafe states.

**Virtual memory** gives each process its own address space, mapped to physical memory in fixed-size **pages**. A **page fault** occurs when a page is not in RAM and must be loaded. Replacement policies include FIFO, LRU and optimal. **Thrashing** is when the system spends more time swapping pages than doing work.

### Interview questions
**Q: What is the difference between a process and a thread?**
A: A process has its own address space; threads within a process share it. Creating and switching threads is cheaper, but shared memory needs synchronisation.

**Q: What are the four conditions for deadlock?**
A: Mutual exclusion, hold and wait, no preemption, and circular wait. All four must hold.

**Q: Mutex or semaphore?**
A: A mutex allows one owner and is released by that owner. A semaphore is a counter that allows up to N concurrent holders and can be signalled by any thread.

**Q: What is virtual memory?**
A: An abstraction giving each process a large private address space, backed by RAM and disk, managed with paging.

**Q: What is thrashing?**
A: Excessive paging where the working set does not fit in memory, so the CPU mostly waits for disk.

### Common mistakes
- Saying threads have separate memory.
- Listing deadlock conditions incompletely.
- Confusing paging (fixed-size) with segmentation (variable-size).

### Revision summary
- Process vs thread.
- Scheduling algorithms and starvation.
- Four deadlock conditions; lock ordering prevents circular wait.
- Paging, page faults, LRU, thrashing.

## Computer Networks
difficulty: Advanced
OSI and TCP/IP models, TCP vs UDP, IP addressing, DNS and HTTP.

### Learning objectives
- Name the OSI and TCP/IP layers with example protocols.
- Compare TCP and UDP and describe the TCP handshake.
- Explain DNS, HTTP, HTTPS and basic addressing.

### Key concepts
**OSI model** (7 layers): physical, data link, network, transport, session, presentation, application. The practical **TCP/IP model** has 4: link, internet (IP), transport (TCP, UDP), application (HTTP, DNS, SMTP).

**TCP** is connection oriented and reliable: it orders data, retransmits lost packets and controls flow and congestion. It starts with a **three-way handshake**: SYN, SYN-ACK, ACK. **UDP** is connectionless and faster with no delivery guarantee; it suits streaming, gaming and DNS queries.

**IP addresses** identify hosts: IPv4 is 32 bits, IPv6 is 128 bits. A subnet mask splits an address into network and host parts. Private ranges (such as 192.168.x.x) are translated to a public address by **NAT**. **MAC addresses** identify network interfaces on a local link; **ARP** maps IP to MAC.

**DNS** translates domain names to IP addresses through resolvers, root, top-level domain and authoritative servers, with caching at each level.

**HTTP** is a request-response protocol on top of TCP. **HTTPS** adds TLS encryption, which authenticates the server with a certificate and encrypts traffic. Common ports: 80 HTTP, 443 HTTPS, 22 SSH, 53 DNS.

### Interview questions
**Q: What is the difference between TCP and UDP?**
A: TCP is reliable, ordered and connection oriented, with more overhead. UDP is connectionless and faster but may lose or reorder packets.

**Q: Explain the TCP three-way handshake.**
A: The client sends SYN, the server replies SYN-ACK, the client sends ACK, and the connection is established.

**Q: What happens in a DNS lookup?**
A: The resolver checks its cache, then asks a root server, then the top-level domain server, then the authoritative server for the IP, caching the answer.

**Q: What is the difference between a router and a switch?**
A: A switch forwards frames within a local network using MAC addresses. A router forwards packets between networks using IP addresses.

**Q: How does HTTPS keep data safe?**
A: TLS verifies the server certificate and agrees on keys, then encrypts traffic so it cannot be read or changed in transit.

### Common mistakes
- Mixing up the order of OSI layers.
- Saying UDP is never used for important data; DNS and video calls rely on it.
- Confusing MAC and IP addresses.

### Revision summary
- OSI 7 layers, TCP/IP 4 layers.
- TCP reliable with handshake; UDP fast without guarantees.
- DNS resolves names; HTTPS is HTTP over TLS.

## Software Engineering Practices
difficulty: Intermediate
SDLC models, testing, version control and writing maintainable code.

### Learning objectives
- Compare Waterfall and Agile and describe Scrum basics.
- Explain unit, integration and system testing.
- Describe code review, version control and CI/CD.

### Key concepts
The **SDLC** covers requirements, design, implementation, testing, deployment and maintenance. **Waterfall** runs these phases in sequence and suits fixed, well-understood requirements. **Agile** delivers in short iterations with frequent feedback. **Scrum** organises work in sprints (often two weeks) with roles (product owner, scrum master, developers) and events (planning, daily stand-up, review, retrospective).

Testing levels: **unit** tests check single functions or classes; **integration** tests check parts working together; **system** tests check the whole application; **acceptance** tests confirm it meets user needs. **Regression** testing confirms old features still work after changes. Black box testing uses only inputs and outputs; white box testing uses knowledge of the code.

**Version control** (Git) tracks changes and supports branches and pull requests. **Code review** catches bugs and shares knowledge. **CI/CD** automatically builds and tests every change (continuous integration) and deploys passing builds (continuous delivery or deployment).

Clean code: meaningful names, small functions, no duplication (DRY), simple solutions first (KISS), and not building features before they are needed (YAGNI).

### Interview questions
**Q: What is the difference between Agile and Waterfall?**
A: Waterfall completes each phase before the next, with change being costly. Agile works in short iterations and adapts to feedback continuously.

**Q: What is the difference between unit and integration testing?**
A: Unit tests check one small piece in isolation, often with mocks. Integration tests check that several pieces work correctly together.

**Q: What is CI/CD?**
A: Continuous integration merges and tests changes automatically and often. Continuous delivery or deployment automatically prepares or releases tested builds.

**Q: What is technical debt?**
A: The future cost of shortcuts taken now, such as missing tests or messy code, which slows later changes until it is repaid by refactoring.

**Q: What makes a good bug report?**
A: Steps to reproduce, expected and actual results, environment details, and screenshots or logs.

### Common mistakes
- Treating testing as a final phase instead of continuous work.
- Large pull requests that are hard to review.
- Skipping documentation of decisions.

### Revision summary
- SDLC phases; Waterfall vs Agile; Scrum events.
- Unit, integration, system, acceptance, regression.
- Version control, code review, CI/CD, clean code.
