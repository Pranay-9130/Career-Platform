"""Built-in practice questions, on top of the first set in career_discovery_service.

Each row is: concept, difficulty, question, correct answer, three wrong answers, explanation.
IDs come from the prefix and the row number, so add new rows at the end of a block only.
Every aptitude answer was worked out by hand; keep it that way when adding rows.
"""

B, I, A = "beginner", "intermediate", "advanced"

APTITUDE_SECTIONS = ("Quantitative aptitude", "Logical reasoning", "Verbal ability", "Data interpretation")

QUANTITATIVE = [
    ("Percentages", B, "A phone costs Rs 8,000 after a 20% discount. What was the original price?", "Rs 10,000", "Rs 9,600", "Rs 9,000", "Rs 12,000", "80% of the original price is 8,000, so the original is 8,000 / 0.8 = 10,000."),
    ("Percentages", I, "A salary rises by 10% and then falls by 10%. What is the overall change?", "1% decrease", "No change", "1% increase", "2% decrease", "1.1 x 0.9 = 0.99, which is a fall of 1%."),
    ("Profit and loss", B, "An item bought for Rs 400 is sold for Rs 500. What is the profit percentage?", "25%", "20%", "10%", "15%", "Profit is 100 on a cost of 400, which is 25%."),
    ("Averages", B, "The average of five numbers is 18. Four of them add up to 70. What is the fifth?", "20", "18", "22", "16", "The total is 5 x 18 = 90, and 90 - 70 = 20."),
    ("Averages", I, "Ten students average 60 marks. One more student joins and the average becomes 62. What did the new student score?", "82", "62", "72", "80", "The new total is 11 x 62 = 682. The old total is 600, so the new score is 82."),
    ("Time and work", B, "A can finish a job in 10 days and B in 15 days. How long do they take together?", "6 days", "5 days", "12.5 days", "8 days", "1/10 + 1/15 = 1/6 of the job each day, so 6 days."),
    ("Time and work", I, "12 workers build a wall in 8 days. How many days do 16 workers need at the same rate?", "6", "7", "10", "4", "The work is 96 worker days, and 96 / 16 = 6."),
    ("Speed and distance", B, "A train travels 180 km in 3 hours. What is its speed in metres per second?", "16.67 m/s", "60 m/s", "20 m/s", "10 m/s", "60 km/h x 5/18 is about 16.67 m/s."),
    ("Speed and distance", I, "A 150 m train passes a pole in 10 seconds. How long does it take to cross a 300 m platform?", "30 seconds", "20 seconds", "25 seconds", "40 seconds", "The speed is 15 m/s. It must cover 450 m, which takes 30 seconds."),
    ("Interest", B, "What is the simple interest on Rs 5,000 at 8% a year for 3 years?", "Rs 1,200", "Rs 400", "Rs 1,298", "Rs 1,500", "5,000 x 0.08 x 3 = 1,200."),
    ("Interest", I, "What is the compound interest on Rs 10,000 at 10% a year for 2 years?", "Rs 2,100", "Rs 2,000", "Rs 2,200", "Rs 1,100", "10,000 x 1.1 x 1.1 = 12,100, so the interest is 2,100."),
    ("Probability", B, "Two fair coins are tossed. What is the probability of exactly one head?", "1/2", "1/4", "3/4", "1/3", "HT and TH are 2 of the 4 equally likely results."),
    ("Permutations and combinations", I, "In how many ways can 3 people be chosen from 7?", "35", "21", "210", "42", "7 x 6 x 5 / (3 x 2 x 1) = 35."),
    ("Number systems", B, "What is the remainder when 2 to the power 10 is divided by 7?", "2", "1", "4", "6", "1,024 = 7 x 146 + 2."),
    ("Mixtures", A, "How many litres of water must be added to 20 litres of a 30% salt solution to make it 20%?", "10", "5", "15", "20", "There are 6 litres of salt. 6 is 20% of 30 litres, so add 10 litres."),
    ("Permutations and combinations", A, "In how many ways can the letters of LEVEL be arranged?", "30", "120", "60", "20", "5! / (2! x 2!) = 120 / 4 = 30, because L and E both repeat."),
]

LOGICAL = [
    ("Number series", B, "What comes next: 2, 6, 12, 20, 30?", "42", "40", "36", "44", "The gaps are 4, 6, 8, 10 and then 12."),
    ("Number series", I, "What comes next: 1, 1, 2, 3, 5, 8, 13?", "21", "18", "20", "26", "Each number is the sum of the two before it."),
    ("Letter series", B, "What comes next: A, C, F, J?", "O", "N", "M", "P", "The steps are 2, 3, 4 and then 5 letters."),
    ("Coding and decoding", B, "If CAT is written as DBU, how is DOG written?", "EPH", "CNF", "EPG", "FQI", "Each letter moves forward by one."),
    ("Coding and decoding", I, "In a code, 'sky is blue' is 'ta ro mi' and 'sea is deep' is 'ro ki la'. What is the code for 'is'?", "ro", "ta", "mi", "ki", "'is' is the only shared word and 'ro' is the only shared code."),
    ("Blood relations", B, "Pointing to a man, Asha says, 'He is my mother's only son.' How is the man related to Asha?", "Brother", "Father", "Uncle", "Cousin", "Her mother's only son is Asha's brother."),
    ("Directions", B, "You walk 3 km north, then 4 km east. How far are you from the start in a straight line?", "5 km", "7 km", "1 km", "6 km", "The path forms a right triangle with sides 3 and 4, so the distance is 5."),
    ("Directions", I, "Facing north, you turn right, then right again, then left. Which direction do you face?", "East", "West", "South", "North", "North to east, east to south, then left from south is east."),
    ("Syllogisms", B, "All roses are flowers. All flowers are plants. What follows?", "All roses are plants", "All plants are roses", "No rose is a plant", "All plants are flowers", "Roses sit inside flowers, which sit inside plants."),
    ("Syllogisms", I, "Some engineers are writers. All writers are readers. What must be true?", "Some engineers are readers", "All engineers are readers", "No engineer is a reader", "All readers are writers", "The engineers who are writers must also be readers."),
    ("Seating arrangement", I, "Five people sit in a row. Ravi is in the middle, Sana is at the left end and Tara sits immediately to the right of Ravi. Which seat, counted from the left, is Tara in?", "Fourth", "Second", "Third", "Fifth", "The middle is the third seat, so the seat to its right is the fourth."),
    ("Clocks", I, "What is the smaller angle between the clock hands at 3:30?", "75 degrees", "90 degrees", "60 degrees", "105 degrees", "The hour hand is at 105 degrees and the minute hand is at 180 degrees."),
    ("Statement and conclusion", A, "If it rains, the match is cancelled. The match was not cancelled. What follows?", "It did not rain", "It rained", "The match was delayed", "Nothing can be concluded", "If it had rained, the match would have been cancelled, so it did not rain."),
]

VERBAL = [
    ("Synonyms", B, "Which word is closest in meaning to 'concise'?", "Brief", "Lengthy", "Unclear", "Careful", "Concise means short and clear."),
    ("Antonyms", B, "Which word is the opposite of 'scarce'?", "Plentiful", "Rare", "Costly", "Small", "Scarce means in short supply."),
    ("Grammar", B, "Choose the correct sentence.", "Each of the students has a laptop.", "Each of the students have a laptop.", "Each of the student has a laptop.", "Each of the students having a laptop.", "'Each' takes a singular verb."),
    ("Grammar", I, "Choose the correct sentence.", "If I had known, I would have called.", "If I would have known, I had called.", "If I knew, I would have call.", "If I have known, I would called.", "A past condition uses 'had' with the past participle, then 'would have'."),
    ("Prepositions", B, "Complete the sentence: She is responsible ___ the release.", "for", "of", "to", "with", "The fixed phrase is 'responsible for'."),
    ("Prepositions", I, "Complete the sentence: The report consists ___ three sections.", "of", "in", "with", "from", "The fixed phrase is 'consists of'."),
    ("Spelling", B, "Which spelling is correct?", "Accommodate", "Acommodate", "Accomodate", "Acomodate", "It has a double c and a double m."),
    ("Sentence improvement", I, "Choose the clearest way to write: 'Due to the fact that the server failed, the site was down.'", "Because the server failed, the site was down.", "Due to the server failing, the site it was down.", "The fact that the server failed, the site was down.", "Owing to the fact of failure, the site was down.", "'Because' says the same thing in one word."),
    ("Reading comprehension", I, "'The team shipped early, but support tickets doubled.' What does the sentence suggest?", "The early release may have had problems", "The release was late", "Support tickets fell", "The team refused to ship", "'But' contrasts the early release with a rise in problems."),
    ("Reading comprehension", A, "'Few candidates finished the test, although most found it fair.' Which statement is supported?", "Most candidates did not finish", "Most candidates found it unfair", "Nobody finished", "The test was too easy", "'Few finished' means that most did not."),
    ("Idioms", B, "What does 'to be on the same page' mean?", "To agree or share the same understanding", "To read a book together", "To work in one room", "To repeat a task", "It describes people who share an understanding."),
]

DATA_INTERPRETATION = [
    ("Tables", B, "Sales were: January 40, February 50, March 60. What was the average monthly sale?", "50", "45", "55", "60", "150 / 3 = 50."),
    ("Tables", B, "Units sold: A 120, B 80, C 200. What share of the total did C sell?", "50%", "40%", "60%", "20%", "The total is 400, and 200 is half of it."),
    ("Tables", I, "Applicants and offers: X 200 and 20, Y 150 and 18, Z 300 and 27. Which has the highest offer rate?", "Y", "X", "Z", "X and Z are equal", "X is 10%, Y is 12% and Z is 9%."),
    ("Pie charts", B, "In a pie chart, a department takes a 90 degree slice of a Rs 8 lakh budget. How much does it get?", "Rs 2 lakh", "Rs 1 lakh", "Rs 4 lakh", "Rs 90,000", "90 of 360 degrees is one quarter."),
    ("Pie charts", I, "Rent is 30% and food is 20% of a budget. Food costs Rs 6,000. How much is rent?", "Rs 9,000", "Rs 8,000", "Rs 12,000", "Rs 30,000", "The budget is 6,000 / 0.2 = 30,000, and 30% of that is 9,000."),
    ("Growth rates", I, "Users grew from 200 to 250 and then to 300. Which statement is true?", "The second growth rate was lower", "Both growth rates were equal", "The second growth rate was higher", "Users fell in the second period", "50 on 200 is 25%, and 50 on 250 is 20%."),
    ("Growth rates", B, "Traffic falls from 500 visits to 400. What is the percentage fall?", "20%", "25%", "10%", "80%", "100 / 500 = 20%."),
    ("Line charts", I, "A line chart shows profit of 10, 15, 5 and 20 across four quarters. Between which quarters was the largest change?", "Third and fourth", "First and second", "Second and third", "All changes were equal", "The changes are +5, -10 and +15."),
    ("Ratios", I, "A class of 40 has boys and girls in the ratio 3 to 5. How many more girls than boys are there?", "10", "5", "15", "8", "There are 15 boys and 25 girls."),
    ("Data sufficiency", A, "Is x greater than y? (1) x + y = 10. (2) x = 7. What is needed to answer?", "Both statements together", "Statement 1 alone", "Statement 2 alone", "Neither is enough, even together", "Together they give x = 7 and y = 3. Neither gives both values alone."),
]

PYTHON = [
    ("Lists", B, "What does [1, 2, 3][-1] return?", "3", "1", "An IndexError", "[3]", "A negative index counts from the end."),
    ("Dictionaries", B, "What does d.get('x') return when the key 'x' is missing?", "None", "0", "A KeyError", "An empty string", "get returns None, or the default you pass, instead of raising an error."),
    ("Functions", I, "Why is def add(item, items=[]) risky?", "The same list is reused across calls", "Lists cannot be arguments", "It raises a SyntaxError", "The list is copied on every call", "Default values are created once, when the function is defined."),
    ("Exceptions", B, "Which block always runs, whether or not an exception happens?", "finally", "except", "else", "raise", "finally runs in both cases, which makes it right for cleanup."),
    ("Files", B, "Why use 'with open(path) as f'?", "It closes the file even if an error happens", "It reads the file faster", "It locks the file for other programs", "It creates a backup", "The context manager closes the file when the block ends."),
    ("Comprehensions", B, "What does [n * n for n in range(4) if n % 2] produce?", "[1, 9]", "[0, 4]", "[0, 1, 4, 9]", "[1, 3]", "Only 1 and 3 are odd, and their squares are 1 and 9."),
    ("Copying", A, "After b = copy.copy(a), where a is a list of lists, what happens if you run b[0].append(1)?", "a[0] changes too", "Only b changes", "A TypeError is raised", "Both lists become empty", "A shallow copy shares the inner lists."),
]

JAVA = [
    ("Exceptions", B, "Which kind of exception must be caught or declared?", "Checked exceptions", "Runtime exceptions", "Errors", "None of them", "The compiler enforces handling only for checked exceptions."),
    ("Interfaces", B, "How many interfaces can one Java class implement?", "Any number", "Only one", "At most two", "None", "A class extends one class but can implement many interfaces."),
    ("Keywords", B, "What does 'final' on a local variable mean?", "It cannot be reassigned", "Its object cannot change", "It is visible everywhere", "It is stored on disk", "final fixes the reference, not the contents of the object."),
    ("Collections", I, "Which collection keeps insertion order and allows fast lookup by key?", "LinkedHashMap", "HashMap", "TreeSet", "ArrayList", "LinkedHashMap adds a linked list to a hash map."),
    ("Equality", I, "If you override equals(), what else must you override?", "hashCode()", "toString()", "clone()", "finalize()", "Equal objects must have equal hash codes for hash collections to work."),
    ("Streams", I, "What does a stream's filter operation return?", "Another stream", "A list", "A boolean", "The first match", "filter is an intermediate operation, so it returns a stream."),
    ("Generics", A, "Which parameter type accepts a List<Integer> and also a List<Double>, for reading numbers?", "List<? extends Number>", "List<Number>", "List<? super Double>", "List<Object>", "Generics are invariant, so an upper bounded wildcard is needed."),
]

WEB = [
    ("HTTP", B, "Which HTTP method is normally used to fetch data without changing it?", "GET", "POST", "DELETE", "PATCH", "GET is safe and should not change server state."),
    ("Cookies", I, "What does the HttpOnly flag on a cookie do?", "Stops JavaScript from reading it", "Encrypts it", "Sends it only over HTTPS", "Makes it last forever", "HttpOnly hides the cookie from document.cookie. Secure is the flag for HTTPS."),
    ("Security", I, "What is the main defence against cross-site scripting?", "Escaping untrusted output", "Longer passwords", "Database indexes", "Faster servers", "Escaped output is shown as text and is not run as code."),
    ("Performance", B, "Which change usually helps a page with large photos load faster?", "Compressing and resizing the images", "Adding more fonts", "Removing alt text", "Loading every script first", "Smaller images mean fewer bytes to download."),
    ("Caching", I, "What does a 304 response tell the browser?", "Its cached copy is still valid", "The page was deleted", "Login is required", "The server failed", "304 Not Modified means the browser can reuse its copy."),
    ("JavaScript", I, "What does 'await' do inside an async function?", "Pauses that function until the promise settles", "Blocks the whole browser", "Starts a new thread", "Cancels the promise", "Other work continues while the function waits."),
    ("Authentication", A, "Why should the server check permissions even if the page hides a button?", "Requests can be sent without using the page", "Hidden buttons are slower", "Browsers show hidden buttons again", "HTML cannot hide buttons", "Anyone can call the API directly, so only a server check protects data."),
]

FRONTEND = [
    ("CSS layout", B, "Which CSS value lays out items in a row or column with flexible spacing?", "display: flex", "display: inline", "position: fixed", "float: none", "Flexbox arranges items along one axis."),
    ("Specificity", I, "Which selector has the highest specificity?", "#menu", ".menu", "nav", "nav .menu", "An id selector outranks classes and elements."),
    ("React state", B, "What happens when a React state setter is called with a new value?", "The component renders again", "The page reloads", "The state changes at once in the same line", "Nothing until refresh", "React schedules a new render with the updated state."),
    ("React lists", I, "Why should list items have a stable key?", "So React can match items between renders", "To style them", "To sort them", "To make them clickable", "Stable keys stop React from mixing up items when the list changes."),
    ("React effects", I, "When does useEffect with an empty dependency list run?", "After the first render", "Before every render", "On every state change", "Never", "With no dependencies to change, it does not run again after mounting. Development strict mode may run it one extra time."),
    ("Accessibility", B, "What should an informative image have?", "Alternative text that describes it", "A border", "A large file size", "An empty title", "Screen readers read the alternative text."),
    ("Forms", B, "What links a label to an input?", "The label's for value matching the input's id", "The same colour", "Being on the same line", "The placeholder text", "The link lets people click the label and lets screen readers announce it."),
    ("Rendering performance", A, "A long list is slow because thousands of rows are in the page. What helps most?", "Rendering only the visible rows", "Adding more CSS", "Using inline styles", "Moving the list to the footer", "Windowing keeps the number of page elements small."),
]

BACKEND = [
    ("SQL joins", B, "Which join keeps every row of the left table even without a match?", "LEFT JOIN", "INNER JOIN", "CROSS JOIN", "SELF JOIN", "Unmatched columns from the right table are filled with NULL."),
    ("Transactions", I, "Money moves between two accounts in two updates. What keeps the data correct if one fails?", "A transaction", "An index", "A view", "A longer timeout", "A transaction applies both updates or neither."),
    ("Indexing", I, "What is a cost of adding many indexes to a table?", "Inserts and updates get slower", "Selects stop working", "Rows are duplicated", "Primary keys are removed", "Every write must also update each index."),
    ("Passwords", B, "How should passwords be stored?", "As salted hashes from a slow algorithm", "As plain text", "As Base64 text", "Encrypted with a key in the page", "A slow salted hash makes stolen data hard to crack."),
    ("Status codes", B, "A signed-in user asks for a page they are not allowed to see. Which status fits best?", "403", "200", "301", "500", "403 Forbidden means the user is known but not allowed."),
    ("Idempotency", A, "A payment request may be retried after a timeout. What prevents a double charge?", "An idempotency key checked by the server", "A longer timeout", "A bigger server", "A GET request", "The server recognises the repeated key and returns the first result."),
    ("Normalization", I, "Why store customers and orders in separate tables?", "To avoid repeating customer data in every order", "To make every query a single table read", "To remove primary keys", "To hide orders", "Each fact is stored once, so an update happens in one place."),
    ("N+1 queries", A, "A page loads 50 orders and then runs one query per order for its customer. What is the best fix?", "Load the customers in one joined or batched query", "Add 50 more servers", "Remove the index", "Run the queries in reverse order", "One batched query replaces 50 round trips."),
]

DATA_ANALYSIS = [
    ("SQL", B, "Which SQL clause filters groups after aggregation?", "HAVING", "WHERE", "ORDER BY", "DISTINCT", "WHERE filters rows before grouping and HAVING filters the groups."),
    ("SQL", I, "How does COUNT(column) differ from COUNT(*)?", "It skips NULL values", "It is always faster", "It counts unique values only", "It counts columns", "COUNT(*) counts every row, including those with NULL."),
    ("SQL", I, "Which query finds the second highest distinct salary?", "SELECT MAX(salary) FROM emp WHERE salary < (SELECT MAX(salary) FROM emp)", "SELECT MAX(salary) - 1 FROM emp", "SELECT MIN(salary) FROM emp", "SELECT salary FROM emp ORDER BY salary LIMIT 2", "It takes the largest salary that is below the maximum."),
    ("Statistics", B, "Values are 2, 4, 4, 5 and 10. What is the mode?", "4", "5", "2", "10", "The mode is the most common value."),
    ("Statistics", I, "Ice cream sales and sunburn rise together. What is the best explanation?", "Hot weather may cause both", "Ice cream causes sunburn", "Sunburn causes ice cream sales", "The data must be wrong", "Correlation does not prove that one causes the other."),
    ("Spreadsheets", B, "Which spreadsheet tool summarises rows by category without writing formulas?", "Pivot table", "Freeze panes", "Merge cells", "Spell check", "A pivot table groups and totals the data."),
    ("Data cleaning", B, "What should you do first with missing values?", "Find out why they are missing", "Replace them all with zero", "Delete the whole dataset", "Ignore them", "The reason decides whether to fill, remove or keep them."),
    ("Visualization", B, "Which chart compares sales across eight products most clearly?", "Bar chart", "Pie chart", "Line chart", "Scatter plot", "Bars make it easy to compare the sizes of categories."),
    ("Sampling", A, "A survey about internet access is run only online. What is the main problem?", "People without internet are left out", "The sample is too random", "The answers are too long", "The chart type is wrong", "The sample is biased toward people who already have access."),
]

DATA_SCIENCE = [
    ("Learning types", B, "Predicting house prices from past sales is an example of what?", "Regression", "Clustering", "Classification", "Reinforcement learning", "The target is a continuous number."),
    ("Learning types", B, "Grouping customers without any labels is called what?", "Clustering", "Regression", "Classification", "Validation", "Clustering is unsupervised, so it needs no labels."),
    ("Overfitting", B, "Training accuracy is 99% and test accuracy is 70%. What is the likely problem?", "Overfitting", "Underfitting", "Too little training accuracy", "A perfect model", "The model has learned the training data but does not generalise."),
    ("Evaluation metrics", I, "Missing a disease is very costly. Which metric matters most?", "Recall", "Precision", "Training speed", "Model size", "Recall measures how many real cases are found."),
    ("Data leakage", A, "Why should a scaler be fitted on the training set only?", "Fitting on all data leaks test information", "Test data cannot be scaled", "It makes training slower", "Scalers need labels", "Information from the test set would make the results look too good."),
    ("Language models", I, "What is the purpose of retrieval in a question answering system built on a language model?", "To give the model relevant source text", "To train the model again", "To translate the question", "To remove the need for checking", "Retrieved text grounds the answer in known documents."),
]

CLOUD = [
    ("Containers", B, "What does a Docker image contain?", "The application and what it needs to run", "A full physical server", "Only the source code history", "User passwords", "An image packages the code, runtime and libraries."),
    ("Scaling", B, "What is horizontal scaling?", "Adding more servers", "Using a bigger server", "Deleting old logs", "Writing less code", "Vertical scaling makes one server bigger. Horizontal scaling adds servers."),
    ("Secrets", B, "Where should an API key for a deployed app be kept?", "In a secret store or environment variable", "In the public repository", "In the page source", "In a commit message", "Secrets must stay out of code and history."),
    ("Kubernetes", I, "What does a Kubernetes liveness probe do?", "Restarts a container that has stopped responding", "Backs up the database", "Encrypts traffic", "Builds the image", "When the probe fails, Kubernetes restarts the container."),
    ("Deployments", I, "What is a canary release?", "Sending a small share of traffic to the new version first", "Deploying only at night", "Deleting the old version first", "Testing only on a laptop", "Problems are found while few users are affected."),
    ("Monitoring", I, "Which signal best shows that users are being affected right now?", "A rising error rate", "The number of commits", "The size of the repository", "The server's name", "Error rate measures failed requests directly."),
    ("Infrastructure as code", A, "What is the main benefit of describing infrastructure in code?", "Environments can be reviewed and rebuilt the same way", "Servers never fail", "No testing is needed", "It removes all cost", "Versioned definitions make changes repeatable."),
]

SECURITY = [
    ("Principles", B, "What does least privilege mean?", "Giving only the access a task needs", "Giving everyone admin access", "Using the shortest password", "Blocking all users", "Smaller permissions limit the damage of a mistake or a break-in."),
    ("Authentication", B, "Which is an example of two-factor authentication?", "A password and a code from an app", "Two passwords", "A long password", "A username and an email", "It combines something you know with something you have."),
    ("Encryption", I, "In public key encryption, which key decrypts a message sent to you?", "Your private key", "Your public key", "The sender's public key", "The sender's private key", "People encrypt with your public key and only your private key opens it."),
    ("Web attacks", I, "What does a CSRF token prevent?", "Other sites sending requests as a signed-in user", "Slow pages", "Weak passwords", "Broken images", "A site that cannot read the token cannot forge a valid request."),
    ("Logging", B, "Which of these should never be written to logs?", "Passwords", "Request times", "Status codes", "Page names", "Logs are widely readable, so secrets in them are exposed."),
    ("Incident response", I, "A server is confirmed as compromised. What is usually the first containment step?", "Isolate it from the network and keep the evidence", "Delete everything at once", "Ignore it until Monday", "Post the details publicly", "Isolation stops the spread while evidence is kept for analysis."),
    ("Access control", A, "Changing /invoice/101 to /invoice/102 shows another customer's invoice. What is this flaw called?", "Broken object level authorization", "SQL injection", "Phishing", "Denial of service", "The server did not check who owns the requested record."),
]

SOFTWARE = [
    ("Data structures", B, "Which structure works on a last in, first out basis?", "Stack", "Queue", "Linked list", "Graph", "The last item pushed is the first one popped."),
    ("Algorithms", B, "What must be true before you use binary search?", "The data is sorted", "The data has no duplicates", "The data is numeric", "The list has an even length", "Halving the range only works on ordered data."),
    ("Complexity", I, "What is the time complexity of two nested loops that each run n times?", "O(n squared)", "O(n)", "O(log n)", "O(2n)", "The inner work runs n times for each of n outer steps."),
    ("Git", B, "What does 'git pull' do?", "Fetches remote changes and merges them", "Deletes the remote branch", "Creates a repository", "Uploads local commits", "Pull is a fetch followed by a merge or a rebase."),
    ("Design principles", I, "What does the single responsibility principle suggest?", "A class should have one reason to change", "A class should have one method", "A program should have one class", "Only one person should edit a file", "Focused classes are easier to change and test."),
    ("Requirements", B, "A requirement says the page should be 'fast'. What should you do first?", "Agree on a measurable target", "Start coding", "Buy a larger server", "Remove features", "A number such as 'loads within 2 seconds' can be tested."),
    ("Hash tables", I, "What is the average time to look up a key in a hash table?", "O(1)", "O(n)", "O(log n)", "O(n squared)", "The hash leads almost directly to the right bucket."),
]

TESTING = [
    ("Test levels", B, "What does a unit test check?", "One small part of the code on its own", "The whole system with real users", "The server's hardware", "The project budget", "Unit tests isolate a function or class."),
    ("Bug reports", B, "What makes a bug report most useful?", "Clear steps to reproduce it", "A guess about who caused it", "Many exclamation marks", "No screenshots", "A developer must be able to see the same failure."),
    ("Severity and priority", I, "The company name is misspelled on the home page. How is this usually classified?", "Low severity, high priority", "High severity, low priority", "Low severity, low priority", "It is not a bug", "Nothing is broken, but everyone sees it, so it is fixed quickly."),
    ("Equivalence partitioning", I, "A field accepts 1 to 100. Which set covers one value from each class?", "0, 50, 101", "1, 2, 3", "50, 51, 52", "98, 99, 100", "The classes are below, inside and above the valid range."),
    ("Smoke testing", B, "When is a smoke test run?", "Right after a new build, to check the basics", "Only once a year", "After the product is retired", "Only on fire alarms", "It decides whether the build is stable enough to test further."),
    ("Automation", I, "Which test is the best candidate for automation?", "A stable check that is repeated every release", "A one-time visual opinion", "A feature that changes daily", "An interview with a user", "Automation pays off when the same check runs often."),
    ("Flaky tests", A, "A test passes and fails without any code change. What is the best response?", "Find the cause, such as timing or shared data", "Run it until it passes", "Delete all tests", "Ignore every failure", "Flaky tests hide real failures, so the cause must be fixed."),
]

MOBILE = [
    ("Lists", B, "Why do mobile lists recycle row views?", "To save memory while scrolling", "To change colours", "To sort the data", "To hide old rows forever", "Only the visible rows need views."),
    ("Threads", I, "Why should a network call not run on the main thread?", "The screen would freeze while waiting", "It would use less battery", "The network needs a button", "It is always blocked by the store", "The main thread draws the screen and handles touch."),
    ("Secure storage", I, "Where should a login token be stored on a phone?", "In the Keychain or Keystore", "In a public folder", "In a screenshot", "In the app's name", "These are the secure stores the systems provide."),
    ("Layouts", B, "Why use flexible layouts instead of fixed pixel sizes?", "Phones have many screen sizes", "They use no memory", "They need no testing", "They remove the need for images", "Flexible layouts adapt to each screen."),
    ("Releases", B, "Why keep supporting an older app version for some time?", "Users do not all update at once", "Old versions are faster", "Stores forbid updates", "New versions delete servers", "The server must still work with versions that people use."),
    ("Battery", I, "Which background design is kindest to the battery?", "Batching work when the phone is charging or on Wi-Fi", "Checking the server every second", "Keeping the screen on", "Using GPS all the time", "Fewer wake-ups use less power."),
    ("Offline sync", A, "A note is edited offline on two phones. What must the app decide when both reconnect?", "How to resolve the conflict", "Which phone is newer", "Which colour to use", "Whether to delete both notes", "Without a rule, one edit silently overwrites the other."),
]

_BLOCKS = [
    ("quant", "Aptitude", QUANTITATIVE, "Quantitative aptitude"),
    ("logic", "Aptitude", LOGICAL, "Logical reasoning"),
    ("verbal", "Aptitude", VERBAL, "Verbal ability"),
    ("di", "Aptitude", DATA_INTERPRETATION, "Data interpretation"),
    ("python", "Python Development", PYTHON, None), ("java", "Java Development", JAVA, None),
    ("web", "Web Development", WEB, None), ("front", "Frontend Development", FRONTEND, None),
    ("back", "Backend Development", BACKEND, None), ("analysis", "Data Analysis", DATA_ANALYSIS, None),
    ("dsai", "Data Science & AI", DATA_SCIENCE, None), ("cloud", "Cloud & DevOps", CLOUD, None),
    ("sec", "Cybersecurity", SECURITY, None), ("soft", "Software Engineering", SOFTWARE, None),
    ("test", "Software Testing", TESTING, None), ("mobile", "Mobile Development", MOBILE, None),
]

# The first five aptitude questions predate the sections.
_SECTION_BY_CONCEPT = {"Percentages": "Quantitative aptitude", "Ratios": "Quantitative aptitude",
                       **{name: name for name in APTITUDE_SECTIONS}}
_SECTION_BY_CONCEPT.update({row[0]: section for _, _, rows, section in _BLOCKS if section
                            for row in rows if row[0] != "Ratios"})


def section_of(domain: str, concept: str) -> str:
    """The practice topic a student picks: an aptitude section, or the concept for technical questions."""
    if domain != "Aptitude":
        return concept
    return _SECTION_BY_CONCEPT.get(concept, "Quantitative aptitude")


def practice_items() -> list[dict]:
    items = []
    for prefix, domain, rows, _section in _BLOCKS:
        for number, (concept, difficulty, question, correct, *wrong, explanation) in enumerate(rows, 1):
            texts = list(wrong)
            place = number % 4
            texts.insert(place, correct)
            items.append({
                "id": f"{prefix}-{number:03d}", "domain": domain, "difficulty": difficulty, "concept": concept,
                "question": question, "options": [{"id": key, "text": text} for key, text in zip("ABCD", texts)],
                "correct_option": "ABCD"[place], "explanation": explanation,
            })
    return items
