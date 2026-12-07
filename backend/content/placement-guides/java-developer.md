---
role: Java Developer
slug: java-developer
icon: Code
version: 1.0
reviewed: 2026-12-07
description: Java fundamentals, OOP, collections, exceptions, JDBC and Spring basics for Java developer interviews.
---

# Java Developer Placement Guide

## Java Fundamentals
difficulty: Beginner
How Java runs, its types, strings and memory basics.

### Learning objectives
- Explain JDK, JRE and JVM and how Java achieves platform independence.
- Use primitive types, wrapper classes and strings correctly.
- Describe stack, heap and garbage collection in Java.

### Key concepts
Java source code is compiled by `javac` into **bytecode** (`.class` files). The **JVM** (Java Virtual Machine) runs bytecode on any platform, which gives "write once, run anywhere". The **JRE** contains the JVM and core libraries to run programs; the **JDK** adds the compiler and tools to build them. The JIT compiler turns frequently used bytecode into native code at run time.

Java has eight primitive types: `byte`, `short`, `int`, `long`, `float`, `double`, `char`, `boolean`. Each has a wrapper class (`Integer`, `Double`) used in collections; conversion between them is autoboxing and unboxing.

`String` objects are **immutable**. String literals are stored in the string pool and shared. Use `StringBuilder` when building strings in a loop; `StringBuffer` is the synchronised, slower version.

`==` compares references for objects; `equals()` compares content. Primitives are stored directly; objects live on the **heap**, and local variables and references live on the **stack**. The garbage collector frees objects that are no longer reachable.

`static` members belong to the class rather than to instances. `final` prevents reassignment (variables), overriding (methods) or inheritance (classes).

```
public class Hello {
    public static void main(String[] args) {
        String a = "java";
        String b = new String("java");
        System.out.println(a == b);       // false: different objects
        System.out.println(a.equals(b));  // true: same content
    }
}
```

### Interview questions
**Q: What is the difference between JDK, JRE and JVM?**
A: The JVM runs bytecode. The JRE is the JVM plus libraries needed to run programs. The JDK is the JRE plus development tools such as the compiler.

**Q: Why are strings immutable in Java?**
A: For safety and efficiency: they can be shared in the string pool, used safely as hash keys and across threads, and cannot be changed after security checks.

**Q: What is the difference between `==` and `equals()`?**
A: `==` checks whether two references point to the same object. `equals()` checks logical equality as defined by the class.

**Q: Why is `main` declared `public static void`?**
A: `public` so the JVM can call it, `static` so it runs without creating an object, `void` because it returns nothing to the JVM.

**Q: What does `final` mean in different places?**
A: A final variable cannot be reassigned, a final method cannot be overridden, and a final class cannot be extended.

### Common mistakes
- Comparing strings with `==`.
- Concatenating strings in a loop instead of using `StringBuilder`.
- Assuming `final` makes an object immutable; it only fixes the reference.

### Revision summary
- JDK contains JRE contains JVM; bytecode runs anywhere.
- Eight primitives and their wrappers.
- Strings are immutable; use equals() to compare.

## Object-Oriented Programming in Java
difficulty: Intermediate
matches: OOP
Classes, inheritance, interfaces, abstract classes and polymorphism in Java.

### Learning objectives
- Apply the four OOP pillars with Java syntax.
- Choose between abstract classes and interfaces.
- Explain constructors, `this`, `super` and access modifiers.

### Key concepts
Access modifiers: `private` (class only), default or package-private (same package), `protected` (package and subclasses), `public` (everywhere). Encapsulation keeps fields private with getters and setters.

Java supports single inheritance of classes with `extends`, and multiple inheritance of type through interfaces with `implements`. `super` calls the parent constructor or method; `this` refers to the current object.

**Overloading** is compile-time polymorphism (same method name, different parameters). **Overriding** is run-time polymorphism (subclass method with the same signature); mark it with `@Override`.

An **abstract class** can have fields, constructors and implemented methods, but cannot be instantiated. An **interface** defines a contract; since Java 8 it can have `default` and `static` methods, and since Java 9 private methods. A class can implement many interfaces.

```
interface Shape { double area(); }

class Circle implements Shape {
    private final double r;
    Circle(double r) { this.r = r; }
    @Override public double area() { return Math.PI * r * r; }
}
```

### Interview questions
**Q: Why does Java not support multiple inheritance of classes?**
A: To avoid the diamond problem, where two parents provide conflicting implementations. Interfaces allow multiple inheritance of type instead.

**Q: Abstract class or interface?**
A: Use an abstract class for closely related classes that share state and code. Use an interface for a capability that unrelated classes can provide.

**Q: Can you override a static method?**
A: No. A static method in a subclass with the same signature hides the parent method; the call is resolved by reference type at compile time.

**Q: What is constructor chaining?**
A: Calling another constructor with `this(...)` in the same class or `super(...)` in the parent, as the first statement.

**Q: What is the difference between `private` and `protected`?**
A: Private members are visible only inside the class. Protected members are visible in the same package and in subclasses.

### Common mistakes
- Forgetting `@Override`, so a typo creates a new method instead of overriding.
- Public fields that break encapsulation.
- Deep inheritance trees where composition would be simpler.

### Revision summary
- Four access levels.
- Single class inheritance, many interfaces.
- Overloading compile time, overriding run time.

## Collections Framework
difficulty: Intermediate
matches: Collections
List, Set, Map and Queue implementations and how to choose between them.

### Learning objectives
- Compare ArrayList, LinkedList, HashSet, TreeSet, HashMap and TreeMap.
- Explain how HashMap works and the equals and hashCode contract.
- Use iterators, Comparable and Comparator safely.

### Key concepts
The framework is built on interfaces: `List` (ordered, duplicates allowed), `Set` (no duplicates), `Queue` and `Deque`, and `Map` (key value pairs, not a `Collection`).

| Class | Order | Lookup | Notes |
|---|---|---|---|
| ArrayList | Insertion | O(1) by index | Fast reads, slow middle inserts |
| LinkedList | Insertion | O(n) by index | Fast inserts at ends |
| HashSet / HashMap | None | O(1) average | Uses hashCode and equals |
| LinkedHashMap | Insertion | O(1) average | Predictable iteration |
| TreeSet / TreeMap | Sorted | O(log n) | Red-black tree |

**HashMap** stores entries in buckets chosen by the key's `hashCode`. Collisions share a bucket; since Java 8, a long bucket turns into a balanced tree. When the size passes capacity times load factor (default 0.75), the table resizes. Keys must follow the contract: equal objects must have equal hash codes, and both methods must use the same fields.

`Comparable` defines a natural order inside the class (`compareTo`). `Comparator` defines external orders, such as `Comparator.comparing(Person::getAge)`.

Changing a collection while looping with a for-each loop throws `ConcurrentModificationException`; use the iterator's `remove()` or `removeIf`. For threads, use `ConcurrentHashMap` rather than synchronising a `HashMap` by hand.

### Interview questions
**Q: How does HashMap work internally?**
A: It hashes the key to find a bucket, stores entries there, uses equals() to find the right one among collisions, and resizes when the load factor is exceeded.

**Q: What happens if you override equals() but not hashCode()?**
A: Equal objects may get different hash codes, so HashMap and HashSet fail to find them or store duplicates.

**Q: ArrayList or LinkedList?**
A: ArrayList for frequent reads by index, which is most cases. LinkedList when you mostly add or remove at the ends or through an iterator.

**Q: What is the difference between HashMap and Hashtable?**
A: Hashtable is synchronised and legacy, and does not allow null keys or values. HashMap is not synchronised and allows one null key. For concurrency, prefer ConcurrentHashMap.

**Q: Comparable or Comparator?**
A: Comparable gives a class one natural order. Comparator supplies any number of separate orders without changing the class.

### Common mistakes
- Using mutable objects as map keys and changing them after insertion.
- Removing items inside a for-each loop.
- Using raw types without generics.

### Revision summary
- List, Set, Queue, Map and their main classes.
- equals and hashCode go together.
- TreeMap sorted, HashMap fast, LinkedHashMap ordered.

## Exception Handling
difficulty: Beginner
Checked and unchecked exceptions, try-catch-finally and resource handling.

### Learning objectives
- Distinguish checked exceptions, unchecked exceptions and errors.
- Use try-catch-finally and try-with-resources.
- Create and throw custom exceptions.

### Key concepts
All exceptions extend `Throwable`. `Error` signals serious problems (such as `OutOfMemoryError`) that programs should not catch. `Exception` covers recoverable problems.

**Checked exceptions** (such as `IOException`, `SQLException`) must be caught or declared with `throws`; the compiler enforces this. **Unchecked exceptions** extend `RuntimeException` (such as `NullPointerException`, `IllegalArgumentException`, `ArrayIndexOutOfBoundsException`) and usually indicate programming errors.

```
try (BufferedReader reader = new BufferedReader(new FileReader("data.txt"))) {
    System.out.println(reader.readLine());
} catch (IOException e) {
    System.err.println("Could not read file: " + e.getMessage());
}
```

**try-with-resources** closes any `AutoCloseable` resource automatically. `finally` runs whether or not an exception occurs, except when the JVM exits. `throw` raises an exception; `throws` declares that a method may raise one. Catch blocks go from most specific to most general.

### Interview questions
**Q: What is the difference between checked and unchecked exceptions?**
A: Checked exceptions must be handled or declared and are checked by the compiler. Unchecked exceptions extend RuntimeException and need no declaration.

**Q: What is the difference between `throw` and `throws`?**
A: `throw` raises an exception object. `throws` in a method signature declares exceptions the method may pass to its caller.

**Q: Does `finally` always run?**
A: Yes, except when the JVM stops, such as on `System.exit()` or a crash.

**Q: Why use try-with-resources?**
A: It closes resources automatically and correctly even when exceptions occur, with less code than `finally`.

**Q: Error or Exception?**
A: Errors are serious system problems that applications should not handle. Exceptions are conditions applications can catch and recover from.

### Common mistakes
- Empty catch blocks that hide failures.
- Catching `Exception` everywhere instead of specific types.
- Putting a general catch before a specific one, which does not compile.

### Revision summary
- Throwable: Error and Exception.
- Checked must be handled; unchecked are RuntimeException.
- Use try-with-resources for closeable resources.

## Multithreading Basics
difficulty: Advanced
matches: Multithreading
Threads, synchronisation and the executor framework.

### Learning objectives
- Create threads with Runnable and executors.
- Explain synchronized, volatile and thread safety.
- Recognise deadlocks and race conditions.

### Key concepts
A thread runs code concurrently inside a process. Create work as a `Runnable` or `Callable` and run it with an `ExecutorService` rather than creating raw threads:

```
ExecutorService pool = Executors.newFixedThreadPool(4);
Future<Integer> result = pool.submit(() -> 6 * 7);
System.out.println(result.get());
pool.shutdown();
```

Thread states: new, runnable, blocked, waiting, timed waiting, terminated.

When threads share data, a **race condition** can corrupt it. `synchronized` methods or blocks allow one thread at a time per lock and make changes visible to other threads. `volatile` guarantees visibility of a variable's latest value but not atomicity of compound actions such as `count++`. Atomic classes (`AtomicInteger`) and concurrent collections (`ConcurrentHashMap`) give thread-safe operations.

`wait()` and `notify()` coordinate threads on a shared lock. `sleep()` pauses without releasing locks. **Deadlock** occurs when threads wait on each other's locks; acquiring locks in a fixed order prevents it.

### Interview questions
**Q: What is the difference between `Runnable` and `Callable`?**
A: Runnable's `run()` returns nothing and cannot throw checked exceptions. Callable's `call()` returns a value and can throw.

**Q: What does `volatile` do?**
A: It makes reads and writes of a variable go straight to main memory, so all threads see the latest value. It does not make compound operations atomic.

**Q: What is the difference between `sleep()` and `wait()`?**
A: `sleep()` pauses the thread and keeps its locks. `wait()` releases the lock and waits until notified; it must be called inside synchronized code.

**Q: Why use a thread pool?**
A: Creating threads is costly. A pool reuses a fixed number of threads, limits resource use and queues extra tasks.

**Q: How do you avoid deadlock?**
A: Acquire locks in a consistent order, hold them briefly, and use timeouts such as `tryLock`.

### Common mistakes
- Assuming `volatile` makes `count++` safe.
- Calling `run()` instead of `start()` on a Thread, which runs it on the current thread.
- Forgetting to shut down executors.

### Revision summary
- Use executors, not raw threads.
- synchronized for mutual exclusion, volatile for visibility.
- Lock ordering prevents deadlock.

## JDBC
difficulty: Intermediate
matches: SQL
Connecting Java programs to relational databases.

### Learning objectives
- Describe the JDBC workflow from connection to result set.
- Use PreparedStatement to run safe parameterised queries.
- Manage transactions and connection pools.

### Key concepts
**JDBC** (Java Database Connectivity) is the standard API for SQL databases. A driver for each database implements it.

Workflow: get a `Connection` from `DriverManager` or, better, a pooled `DataSource`; create a `PreparedStatement`; set parameters; execute; read a `ResultSet`; close resources.

```
String sql = "SELECT id, name FROM students WHERE branch = ?";
try (Connection con = dataSource.getConnection();
     PreparedStatement ps = con.prepareStatement(sql)) {
    ps.setString(1, "CSE");
    try (ResultSet rs = ps.executeQuery()) {
        while (rs.next()) {
            System.out.println(rs.getInt("id") + " " + rs.getString("name"));
        }
    }
}
```

`executeQuery` returns rows; `executeUpdate` returns the number of changed rows; `execute` handles either. **PreparedStatement** precompiles SQL and binds parameters, which prevents SQL injection and can be faster than `Statement` for repeated queries. `CallableStatement` runs stored procedures.

Transactions: call `con.setAutoCommit(false)`, run statements, then `commit()`, or `rollback()` on failure. **Connection pools** such as HikariCP reuse connections because opening one is slow.

### Interview questions
**Q: Statement or PreparedStatement?**
A: PreparedStatement, because it binds parameters safely (preventing SQL injection) and can reuse the compiled query.

**Q: What are the steps to connect to a database with JDBC?**
A: Load or register the driver (automatic in modern JDBC), get a connection, create a statement, execute the query, process results, and close resources.

**Q: How do you manage a transaction in JDBC?**
A: Turn off auto commit, execute the statements, commit if all succeed, and roll back in the catch block if any fail.

**Q: What is a connection pool?**
A: A cache of open database connections that the application borrows and returns, avoiding the cost of opening a new connection per request.

**Q: What is the difference between `executeQuery` and `executeUpdate`?**
A: `executeQuery` is for SELECT and returns a ResultSet. `executeUpdate` is for INSERT, UPDATE and DELETE and returns the number of affected rows.

### Common mistakes
- Concatenating user input into SQL strings.
- Not closing connections, statements and result sets.
- Leaving auto commit on during multi-step updates that must succeed together.

### Revision summary
- Connection, PreparedStatement, ResultSet, close.
- Parameters prevent SQL injection.
- Manual commit and rollback for transactions; pool connections.

## Spring and Spring Boot Basics
difficulty: Advanced
Dependency injection, Spring Boot applications and REST controllers.

### Learning objectives
- Explain inversion of control and dependency injection.
- Build a REST endpoint with Spring Boot.
- Describe Spring Data JPA and common annotations.

### Key concepts
**Spring** manages application objects (beans) in an **IoC container**. Instead of creating dependencies with `new`, classes receive them through **dependency injection**, usually constructor injection, which makes code easier to test and change.

Common stereotypes: `@Component` (general bean), `@Service` (business logic), `@Repository` (data access, with exception translation), `@Controller` and `@RestController` (web layer). `@Autowired` asks Spring to inject a dependency; with a single constructor it is optional.

**Spring Boot** adds auto-configuration, embedded servers (Tomcat) and starter dependencies so an application runs with minimal setup. Configuration goes in `application.properties` or `application.yml`.

```
@RestController
@RequestMapping("/api/students")
public class StudentController {
    private final StudentService service;

    public StudentController(StudentService service) {
        this.service = service;
    }

    @GetMapping("/{id}")
    public Student get(@PathVariable Long id) {
        return service.find(id);
    }
}
```

**Spring Data JPA** maps entities (`@Entity`, `@Id`) to tables and generates repository methods from interfaces such as `JpaRepository<Student, Long>`, including derived queries like `findByBranch(String branch)`. `@Transactional` wraps a method in a transaction.

Bean scopes: singleton (default, one per container) and prototype (new per request for the bean); web apps also have request and session scopes.

### Interview questions
**Q: What is dependency injection?**
A: A design where an object receives its dependencies from outside, here from the Spring container, instead of creating them itself.

**Q: What is the difference between Spring and Spring Boot?**
A: Spring is the framework. Spring Boot is an opinionated layer that auto-configures Spring, embeds a server and simplifies dependencies.

**Q: What is the difference between `@Controller` and `@RestController`?**
A: `@RestController` combines `@Controller` and `@ResponseBody`, so return values are written as JSON instead of resolved as view names.

**Q: Why is constructor injection preferred?**
A: Dependencies are explicit and can be final, objects are always fully built, and tests can pass mocks easily.

**Q: What does `@Transactional` do?**
A: It runs the method in a database transaction, committing on success and rolling back on runtime exceptions by default.

### Common mistakes
- Field injection everywhere, which hides dependencies and complicates tests.
- Returning JPA entities with lazy relations directly from controllers.
- Putting business logic in controllers instead of services.

### Revision summary
- IoC container and dependency injection.
- Spring Boot: auto-configuration, starters, embedded server.
- Controller, service, repository layers; JPA repositories.
