---
role: Data Analyst
slug: data-analyst
icon: BarChart3
version: 1.0
reviewed: 2026-12-07
description: SQL, Excel, Python, statistics and visualisation for data analyst interviews.
---

# Data Analyst Placement Guide

## SQL Fundamentals
difficulty: Beginner
matches: SQL
Selecting, filtering, sorting and aggregating data with SQL.

### Learning objectives
- Write SELECT queries with WHERE, ORDER BY and LIMIT.
- Aggregate with GROUP BY and filter groups with HAVING.
- Explain the logical order in which SQL clauses run.

### Key concepts
A query reads rows from tables and returns a result set. Clauses run in this logical order: `FROM`, `WHERE`, `GROUP BY`, `HAVING`, `SELECT`, `ORDER BY`, `LIMIT`. This is why a column alias defined in SELECT cannot be used in WHERE.

Aggregate functions: `COUNT`, `SUM`, `AVG`, `MIN`, `MAX`. `COUNT(*)` counts rows; `COUNT(column)` skips NULLs; `COUNT(DISTINCT column)` counts unique values.

`WHERE` filters rows before grouping; `HAVING` filters groups after aggregation.

```
SELECT city, COUNT(*) AS orders, SUM(amount) AS revenue
FROM orders
WHERE order_date >= '2026-01-01'
GROUP BY city
HAVING SUM(amount) > 50000
ORDER BY revenue DESC
LIMIT 5;
```

NULL means unknown. Compare with `IS NULL`, not `= NULL`. Use `COALESCE(col, 0)` to replace NULLs. `CASE WHEN ... THEN ... ELSE ... END` creates conditional columns. `LIKE 'A%'` matches patterns, `IN (...)` matches a list, `BETWEEN a AND b` is inclusive.

### Interview questions
**Q: What is the difference between WHERE and HAVING?**
A: WHERE filters individual rows before grouping. HAVING filters groups after aggregation, so it can use aggregate functions.

**Q: What is the difference between COUNT(*) and COUNT(column)?**
A: COUNT(*) counts all rows. COUNT(column) counts rows where that column is not NULL.

**Q: Why does `WHERE salary = NULL` return nothing?**
A: Any comparison with NULL is unknown, not true. Use `IS NULL` instead.

**Q: What is the difference between DELETE, TRUNCATE and DROP?**
A: DELETE removes chosen rows and can be rolled back in a transaction. TRUNCATE removes all rows quickly. DROP removes the whole table and its structure.

**Q: What is the difference between UNION and UNION ALL?**
A: UNION removes duplicate rows from the combined result. UNION ALL keeps all rows and is faster.

### Common mistakes
- Selecting columns that are neither grouped nor aggregated.
- Using a SELECT alias in WHERE.
- Forgetting that AVG ignores NULLs, which can change the meaning of an average.

### Revision summary
- Logical order: FROM, WHERE, GROUP BY, HAVING, SELECT, ORDER BY.
- WHERE for rows, HAVING for groups.
- Handle NULL with IS NULL and COALESCE.

## Advanced SQL
difficulty: Intermediate
Joins, subqueries, CTEs and window functions.

### Learning objectives
- Choose the right join and predict its row count.
- Use subqueries and common table expressions to structure queries.
- Rank and compare rows with window functions.

### Key concepts
**Joins**: `INNER JOIN` keeps matching rows; `LEFT JOIN` keeps all rows from the left table with NULLs where no match exists; `RIGHT JOIN` is the mirror; `FULL OUTER JOIN` keeps everything; `CROSS JOIN` makes every combination; a **self join** joins a table to itself (such as employees and their managers).

A **CTE** (`WITH name AS (...)`) names a subquery so long queries read top to bottom. A correlated subquery refers to the outer query and runs once per outer row.

**Window functions** compute over a set of rows without collapsing them:

```
SELECT name, department, salary,
       RANK() OVER (PARTITION BY department ORDER BY salary DESC) AS dept_rank,
       salary - AVG(salary) OVER (PARTITION BY department) AS diff_from_avg
FROM employees;
```

`ROW_NUMBER` gives unique numbers, `RANK` leaves gaps after ties, `DENSE_RANK` does not. `LAG` and `LEAD` read previous and next rows, useful for month over month change. `SUM(...) OVER (ORDER BY date)` gives a running total.

Classic question, second highest salary:

```
SELECT MAX(salary) FROM employees
WHERE salary < (SELECT MAX(salary) FROM employees);
```

### Interview questions
**Q: What is the difference between INNER JOIN and LEFT JOIN?**
A: INNER JOIN returns only rows with matches in both tables. LEFT JOIN returns every row from the left table, with NULLs for missing matches.

**Q: What is the difference between RANK, DENSE_RANK and ROW_NUMBER?**
A: For salaries 100, 100, 90: ROW_NUMBER gives 1, 2, 3; RANK gives 1, 1, 3; DENSE_RANK gives 1, 1, 2.

**Q: How do you find duplicate emails in a table?**
A: `SELECT email, COUNT(*) FROM users GROUP BY email HAVING COUNT(*) > 1;`

**Q: When would you use a CTE instead of a subquery?**
A: When the logic has several steps or the same result is used more than once; CTEs make the query easier to read and debug.

**Q: How do you calculate month over month growth?**
A: Aggregate by month, then use `LAG(total) OVER (ORDER BY month)` and compute `(total - previous) / previous`.

### Common mistakes
- Joining on non-unique keys and silently multiplying rows.
- Filtering the right table of a LEFT JOIN in WHERE, which turns it into an inner join.
- Confusing GROUP BY with PARTITION BY.

### Revision summary
- Know join types and check row counts after joining.
- CTEs for readable multi-step queries.
- Window functions: ranking, LAG and LEAD, running totals.

## Excel and Spreadsheets
difficulty: Beginner
matches: Excel
Formulas, lookups, pivot tables and cleaning data in Excel.

### Learning objectives
- Use common formulas, absolute references and conditional functions.
- Look up values with XLOOKUP, VLOOKUP and INDEX MATCH.
- Summarise data with pivot tables and charts.

### Key concepts
References: `A1` is relative and shifts when copied; `$A$1` is absolute; `$A1` and `A$1` are mixed. Press F4 to toggle.

Conditional functions: `IF`, `IFS`, `SUMIF`, `SUMIFS`, `COUNTIF`, `COUNTIFS`, `AVERAGEIFS`. Text functions: `TRIM`, `LEFT`, `RIGHT`, `MID`, `LEN`, `UPPER`, `TEXTJOIN`. Date functions: `TODAY`, `EOMONTH`, `DATEDIF`, `NETWORKDAYS`.

**Lookups**: `VLOOKUP(value, range, col, FALSE)` searches only the first column and breaks if columns move. `INDEX(return_range, MATCH(value, lookup_range, 0))` works in any direction. `XLOOKUP(value, lookup_range, return_range, "Not found")` is the modern, simpler option.

**Pivot tables** group and summarise large tables by dragging fields into rows, columns, values and filters. Use slicers for interactive filtering.

Cleaning: remove duplicates, Text to Columns, Find and Replace, Flash Fill, `IFERROR` around formulas, data validation for inputs, and conditional formatting to highlight outliers. Store data as an Excel Table (Ctrl+T) so formulas and pivots grow with it.

### Interview questions
**Q: What is the difference between VLOOKUP and XLOOKUP?**
A: VLOOKUP looks only to the right of the first column and needs a column number. XLOOKUP looks in any direction, takes separate lookup and return ranges, and handles missing values directly.

**Q: Why use INDEX MATCH over VLOOKUP?**
A: It can look left, does not break when columns are inserted, and can be faster on large sheets.

**Q: What does `$` do in a cell reference?**
A: It locks the row, the column, or both so the reference does not change when the formula is copied.

**Q: What is a pivot table used for?**
A: To quickly summarise and compare large data, such as total sales by region and month, without writing formulas.

**Q: How do you find duplicate values in Excel?**
A: Use conditional formatting for duplicates, `COUNTIF(range, cell) > 1`, or Remove Duplicates.

### Common mistakes
- VLOOKUP without FALSE, which returns approximate matches.
- Hardcoding numbers inside formulas instead of referencing cells.
- Merged cells inside data tables, which break sorting and pivots.

### Revision summary
- Relative, absolute and mixed references.
- XLOOKUP or INDEX MATCH for lookups.
- Pivot tables for fast summaries; keep data in Tables.

## Python for Data Analysis
difficulty: Intermediate
matches: Python, Pandas
Cleaning, transforming and summarising data with pandas and NumPy.

### Learning objectives
- Load, inspect and filter data with pandas.
- Clean missing values, duplicates and wrong types.
- Group, merge and reshape DataFrames.

### Key concepts
**NumPy** provides fast arrays and vectorised maths. **pandas** provides `Series` (one column) and `DataFrame` (table).

```
import pandas as pd

df = pd.read_csv("sales.csv", parse_dates=["order_date"])
df.info()
df = df.drop_duplicates()
df["amount"] = df["amount"].fillna(0)
summary = (df[df["status"] == "Delivered"]
           .groupby("region")["amount"]
           .agg(["count", "sum", "mean"])
           .sort_values("sum", ascending=False))
```

Inspect with `head()`, `info()`, `describe()`, `value_counts()`, `isna().sum()`. Select with `df["col"]`, `df.loc[rows, cols]` (by label) and `df.iloc[rows, cols]` (by position). Filter with boolean masks combined using `&` and `|` with brackets.

Missing data: `dropna()` or `fillna()` with a value, mean or median. Fix types with `astype()` and `pd.to_datetime()`.

Combine tables with `pd.merge(a, b, on="id", how="left")` (like SQL joins) or `pd.concat` to stack. Reshape with `pivot_table` and `melt`. Prefer vectorised operations over loops and `apply` for speed.

### Interview questions
**Q: What is the difference between loc and iloc?**
A: `loc` selects by labels and includes the end of a slice. `iloc` selects by integer positions and excludes the end.

**Q: How do you handle missing values?**
A: First find how many and why they are missing. Then drop rows or columns if few and random, or fill with a constant, mean, median, mode or forward fill depending on meaning.

**Q: What is the difference between merge and concat?**
A: merge joins tables on key columns like SQL. concat stacks tables along rows or columns.

**Q: Why are vectorised operations faster than loops?**
A: They run in optimised C code on whole arrays instead of Python code row by row.

**Q: How do you remove duplicates on specific columns?**
A: `df.drop_duplicates(subset=["email"], keep="first")`.

### Common mistakes
- Using `and` and `or` instead of `&` and `|` in pandas filters.
- Chained assignment that modifies a copy (SettingWithCopyWarning).
- Filling missing values without thinking about what they mean.

### Revision summary
- Inspect first: info, describe, isna.
- loc by label, iloc by position.
- groupby, merge, pivot_table cover most analysis.

## Statistics for Analysts
difficulty: Intermediate
matches: Statistics
Descriptive statistics, distributions, hypothesis testing and correlation.

### Learning objectives
- Summarise data with measures of centre and spread.
- Explain sampling, p values and confidence intervals.
- Distinguish correlation from causation and design a simple A/B test.

### Key concepts
**Centre**: mean (sensitive to outliers), median (robust), mode (most frequent). **Spread**: range, variance, standard deviation, interquartile range (IQR = Q3 minus Q1). Outliers are often defined as values beyond 1.5 times IQR from the quartiles.

**Distributions**: the normal distribution is symmetric; about 68, 95 and 99.7 percent of values fall within 1, 2 and 3 standard deviations. Income data is usually right skewed, so the mean exceeds the median. The **central limit theorem** says sample means are roughly normal for large samples, whatever the population shape.

**Hypothesis testing**: the null hypothesis says there is no effect. The **p value** is the probability of seeing a result at least this extreme if the null were true. If p is below the significance level (often 0.05), reject the null. A Type I error is a false positive; a Type II error is a false negative.

A **confidence interval** gives a range of plausible values for a parameter, such as a 95 percent interval for average order value.

**Correlation** (from -1 to 1) measures linear relationship, not causation. A third variable can drive both.

**A/B testing**: randomly split users, change one thing, choose a primary metric and sample size in advance, run for full business cycles, then test the difference for significance.

### Interview questions
**Q: When would you use the median instead of the mean?**
A: When data is skewed or has outliers, such as salaries or house prices, because the median is not pulled by extreme values.

**Q: Explain a p value simply.**
A: It is how surprising the result would be if there were really no effect. A small p value means the data is unlikely under that assumption.

**Q: What is the difference between correlation and causation?**
A: Correlation shows two variables move together. Causation means one changes the other, which needs controlled experiments or careful analysis to show.

**Q: What are Type I and Type II errors?**
A: Type I is rejecting a true null (false positive). Type II is failing to reject a false null (false negative).

**Q: How would you run an A/B test for a new checkout button?**
A: Define conversion as the metric, calculate sample size, randomly split traffic, run for a fixed period, then compare conversion rates with a significance test and check for practical impact.

### Common mistakes
- Reporting averages without spread or sample size.
- Stopping an A/B test as soon as it looks significant.
- Treating correlation as proof of cause.

### Revision summary
- Mean, median, mode; standard deviation and IQR.
- p value below alpha means reject the null.
- Correlation is not causation; plan A/B tests in advance.

## Data Visualisation and Storytelling
difficulty: Beginner
matches: Power BI
Choosing charts, building dashboards and presenting insights.

### Learning objectives
- Pick the right chart for the question.
- Design clear dashboards in Power BI or Tableau.
- Present findings as a story with a recommendation.

### Key concepts
Match the chart to the question:

| Question | Chart |
|---|---|
| Compare categories | Bar chart |
| Trend over time | Line chart |
| Part of a whole (few parts) | Stacked bar or pie |
| Relationship between two numbers | Scatter plot |
| Distribution | Histogram or box plot |
| Single key number | KPI card |

Good design: start bar axes at zero, label axes and units, remove clutter (heavy gridlines, 3D effects), use one highlight colour for the point you want noticed, and sort bars by value.

**Dashboards** (Power BI, Tableau, Looker Studio): put the most important KPIs at the top left, add filters and slicers, keep each page focused on one audience and question, and refresh from a reliable source. In Power BI, measures are written in **DAX** (such as `Total Sales = SUM(Sales[Amount])`), and the model should use a star schema with fact and dimension tables.

**Storytelling**: state the question, show the key finding, explain why it matters, and end with a recommendation and its expected impact. Tailor detail to the audience: executives want the answer first.

### Interview questions
**Q: How do you choose a chart type?**
A: Start from the question: comparison uses bars, trends use lines, relationships use scatter plots, distributions use histograms.

**Q: Why are pie charts often discouraged?**
A: People compare angles poorly, so with many slices or similar values a bar chart is clearer.

**Q: What makes a good dashboard?**
A: A clear purpose, the key metrics first, consistent colours and scales, few but useful filters, and fast loading.

**Q: What is the difference between a measure and a calculated column in Power BI?**
A: A calculated column is computed for each row and stored. A measure is computed on the fly for the current filter context, such as a total.

**Q: How do you present findings to non-technical stakeholders?**
A: Lead with the conclusion and recommendation, use one clear chart per point, avoid jargon and explain the business impact.

### Common mistakes
- Truncated axes that exaggerate differences.
- Too many colours and charts on one page.
- Showing data without a clear takeaway.

### Revision summary
- Question decides the chart.
- Clean, labelled, highlighted visuals.
- Answer first, then evidence, then recommendation.

## Analytics Case Studies
difficulty: Advanced
matches: Data Analysis Questions
Structuring business problems, metrics and guesstimates in interviews.

### Learning objectives
- Break an open business question into measurable parts.
- Define and choose metrics and KPIs.
- Solve guesstimates with clear assumptions.

### Key concepts
A structured approach for "sales dropped 20 percent, why?":
1. **Clarify**: which metric, time period, region, and is the data correct?
2. **Segment**: split by time, product, region, channel, new versus returning customers.
3. **Separate internal and external causes**: pricing changes, outages, tracking bugs, releases; versus seasonality, competitors, holidays.
4. **Form hypotheses and test them** with data.
5. **Recommend** actions and how to monitor them.

Common metrics: revenue, conversion rate, average order value, customer acquisition cost (CAC), customer lifetime value (LTV), churn rate, retention, daily and monthly active users (DAU and MAU). A **funnel** shows drop off between steps such as visit, add to cart, checkout, purchase.

**Guesstimates**: state assumptions, break the problem into smaller factors, calculate step by step and sanity check. Example: daily food delivery orders in a city equals population times share who order online times average orders per person per day.

Also expect a short take home or live task: clean a dataset, answer business questions with SQL or pandas, and present three insights.

### Interview questions
**Q: Daily active users dropped 15 percent yesterday. How do you investigate?**
A: Check data and tracking first, then segment by platform, region, app version and traffic source, look for releases or outages, compare with the same day last week, and narrow to the segment that explains the drop.

**Q: What is the difference between a metric and a KPI?**
A: A metric is any measured value. A KPI is a metric chosen because it reflects progress toward a key business goal.

**Q: How would you measure the success of a new feature?**
A: Define its goal, pick a primary metric such as adoption or conversion plus guardrail metrics, compare against a control group, and track over time.

**Q: Estimate the number of laptops sold in India per year.**
A: Start from households or students and workers, estimate the share who need a laptop and how often they replace it, and multiply. State each assumption and check the final number for reasonableness.

**Q: What is cohort analysis?**
A: Grouping users by a shared start event, such as signup month, and tracking their behaviour over time to compare retention between groups.

### Common mistakes
- Jumping to a cause before checking data quality.
- Giving a guesstimate number without stated assumptions.
- Analysis without a recommendation.

### Revision summary
- Clarify, segment, hypothesise, test, recommend.
- Know core business metrics and funnels.
- Guesstimates: assumptions first, then simple maths.
