# AI Resume-to-Job Recommendation System

## SQL Database, Relationships, Backend Workflow and Viva Preparation

**Project goal:** Build a system that accepts a candidate's resume,
extracts useful information and skills, evaluates resume readiness,
compares the candidate with stored job requirements, and displays ranked
job recommendations.

**Database platform:** Supabase PostgreSQL

**Important data note:** This document describes the schema and sample
data discussed in the project conversation. Demo users, jobs and
companies are synthetic test data, not real accounts or verified
vacancies. Run the verification queries against your own Supabase
project to confirm the exact current row counts and contents.

------------------------------------------------------------------------

# 1. What problem does this database solve?

A resume-to-job recommendation system needs to answer questions such as:

-   Which candidate owns this resume?
-   Which skills does the resume contain?
-   Which jobs are currently active?
-   Which skills does each job require?
-   How many of the required skills does a candidate possess?
-   Which skills are missing?
-   Which jobs are the best fit for a candidate?
-   What recommendation was generated, and when?

Storing everything in one large table would create repeated data,
inconsistent spellings, difficult updates and complicated queries.
Instead, the database separates information into related tables. Each
table has one main responsibility, and foreign keys connect records that
belong together.

The design follows a relational database approach: - Store each user
once in `users`. - Store each skill once in `skills`. - Store each job
once in `jobs`. - Use mapping tables to represent many-to-many
relationships. - Store calculated recommendation results separately in
`job_recommendations`.

------------------------------------------------------------------------

# 2. Overall database relationship diagram

The following diagram shows the logical connections between all seven
tables.

``` mermaid
erDiagram
    USERS ||--o{ RESUMES : owns
    RESUMES ||--o{ RESUME_SKILLS : contains
    SKILLS ||--o{ RESUME_SKILLS : identified_as
    JOBS ||--o{ JOB_SKILLS : requires
    SKILLS ||--o{ JOB_SKILLS : required_by
    RESUMES ||--o{ JOB_RECOMMENDATIONS : receives
    JOBS ||--o{ JOB_RECOMMENDATIONS : recommended_in

    USERS {
        bigint user_id PK
        varchar name
        varchar email UK
        timestamp created_at
    }

    RESUMES {
        bigint resume_id PK
        bigint user_id FK
        varchar file_name
        text file_path
        text extracted_text
        numeric ats_readiness_score
        timestamp uploaded_at
    }

    SKILLS {
        bigint skill_id PK
        varchar skill_name UK
        varchar category
    }

    RESUME_SKILLS {
        bigint resume_id PK, FK
        bigint skill_id PK, FK
        varchar proficiency
    }

    JOBS {
        bigint job_id PK
        varchar title
        varchar company
        text description
        varchar location
        varchar experience_required
        varchar employment_type
        text application_url
        boolean is_active
        timestamp posted_at
    }

    JOB_SKILLS {
        bigint job_id PK, FK
        bigint skill_id PK, FK
        boolean is_required
        numeric weight
    }

    JOB_RECOMMENDATIONS {
        bigint recommendation_id PK
        bigint resume_id FK
        bigint job_id FK
        numeric match_score
        numeric ats_score
        text matched_skills
        text missing_skills
        timestamp created_at
    }
```

## 2.1 Relationship summary

  -----------------------------------------------------------------------------
  Parent table      Child table             Relationship      Meaning
  ----------------- ----------------------- ----------------- -----------------
  `users`           `resumes`               One-to-many       One user can
                                                              upload multiple
                                                              resumes; each
                                                              resume belongs to
                                                              one user.

  `resumes`         `resume_skills`         One-to-many       One resume can
                                                              have many skill
                                                              mappings.

  `skills`          `resume_skills`         One-to-many       One skill can
                                                              appear in many
                                                              resumes.

  `jobs`            `job_skills`            One-to-many       One job can
                                                              require many
                                                              skills.

  `skills`          `job_skills`            One-to-many       One skill can be
                                                              required by many
                                                              jobs.

  `resumes`         `job_recommendations`   One-to-many       One resume can
                                                              receive
                                                              recommendations
                                                              for many jobs.

  `jobs`            `job_recommendations`   One-to-many       One job can be
                                                              recommended to
                                                              many resumes.
  -----------------------------------------------------------------------------

### Important database concept: many-to-many

A resume can contain many skills, and one skill can appear in many
resumes. That is a many-to-many relationship.

Relational databases normally implement it using a junction/mapping
table. Here, `resume_skills` is the junction table between `resumes` and
`skills`.

The same principle applies to `jobs` and `skills`, connected through
`job_skills`.

------------------------------------------------------------------------

# 3. Table-by-table explanation: why each table exists

## 3.1 `users` --- candidate identity

### Why are we creating this table?

It stores the candidate's basic identity separately from resume
information. A candidate may upload more than one resume over time, so
the name and email should not have to be repeated in every resume row.

### SQL structure

``` sql
CREATE TABLE IF NOT EXISTS users (
    user_id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    name VARCHAR(100),
    email VARCHAR(255) UNIQUE NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### What happens in the backend?

-   PostgreSQL generates a new `user_id` automatically.
-   `name` stores the candidate's name.
-   `email` is required and must be unique.
-   `created_at` receives the current timestamp if no value is supplied.

`PRIMARY KEY` uniquely identifies each user. `UNIQUE` prevents two user
rows from using the same email. `NOT NULL` prevents an empty/null email.

### Example data

``` sql
INSERT INTO users (name, email)
VALUES
('Dayanand Gupta', 'dayanand@example.com'),
('Rahul Sharma', 'rahul@example.com'),
('Aman Singh', 'aman@example.com')
ON CONFLICT (email) DO NOTHING;
```

`ON CONFLICT (email) DO NOTHING` means that if the email already exists,
PostgreSQL skips that duplicate instead of returning a unique-constraint
error.

### Viva questions

**Q: Why do we need a separate users table?**\
A: To store candidate identity once and connect one candidate to one or
more resumes using `user_id`.

**Q: Why is `user_id` the primary key instead of email?**\
A: A numeric generated ID is a compact, stable internal identifier.
Email can change, whereas foreign-key relationships can continue using
the same user ID.

**Q: What does `UNIQUE NOT NULL` mean?**\
A: Every user must have an email, and no two user records can share the
same email.

------------------------------------------------------------------------

## 3.2 `resumes` --- uploaded resume and extracted content

### Why are we creating this table?

A user can upload multiple versions of a resume---for example, a fresher
resume, an updated internship resume or a role-specific resume. Each
upload needs its own record.

This table stores the file information and the text extracted by the
resume parser. It also stores the system's calculated ATS-readiness
estimate.

### SQL structure

``` sql
CREATE TABLE IF NOT EXISTS resumes (
    resume_id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    user_id BIGINT REFERENCES users(user_id) ON DELETE CASCADE,
    file_name VARCHAR(255),
    file_path TEXT,
    extracted_text TEXT,
    ats_readiness_score NUMERIC(5,2),
    uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### What happens in the backend?

1.  The candidate uploads a PDF or DOCX file through the frontend.
2.  The backend stores the file in a file-storage location.
3.  The parser extracts text from the document.
4.  The backend inserts the resume metadata and extracted text into
    `resumes`.
5.  The `user_id` connects the resume to its owner.

`REFERENCES users(user_id)` is a foreign key. It prevents a resume from
referring to a user ID that does not exist.

`ON DELETE CASCADE` means that if a user is deleted, their related
resume rows are automatically deleted. Since the resume has dependent
mappings and recommendations with cascading foreign keys, those
dependent records can also be removed.

**Storage distinction:** The `file_path` column stores a path or storage
key. It does not itself store the PDF/DOCX binary file. The actual file
must be stored in Supabase Storage or another file store.

### Viva questions

**Q: Why is `user_id` present in resumes?**\
A: It identifies which candidate owns each resume and creates the
one-to-many relationship from users to resumes.

**Q: What is a foreign key?**\
A: A column that references a key in another table and enforces
referential integrity.

**Q: Why use `ON DELETE CASCADE`?**\
A: To avoid orphaned resume records when their parent user is deleted.
This behavior should be chosen carefully because it permanently removes
dependent data too.

**Q: Does `file_path` contain the actual PDF?**\
A: No. It stores the location/key of the file. The file itself belongs
in file storage.

**Q: What does `NUMERIC(5,2)` mean?**\
A: It allows up to five digits in total, with two digits after the
decimal point, such as `87.50`.

------------------------------------------------------------------------

## 3.3 `skills` --- central skill catalogue

### Why are we creating this table?

Skills such as Python, SQL and React may occur in thousands of resumes
and jobs. If the complete skill name were typed repeatedly into every
record, spelling differences could produce incorrect matches.

A central catalogue stores each canonical skill once. Other tables refer
to it using `skill_id`.

### SQL structure

``` sql
CREATE TABLE IF NOT EXISTS skills (
    skill_id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    skill_name VARCHAR(100) UNIQUE NOT NULL,
    category VARCHAR(100)
);
```

### What happens in the backend?

-   Every skill receives a generated `skill_id`.
-   `skill_name` stores its canonical name.
-   `category` groups it into an area such as Programming Languages,
    Databases, AI/ML, Cloud or Marketing.
-   The unique constraint prevents duplicate names.

### Skill categories entered

The seed data discussed in the project covered:

  -----------------------------------------------------------------------
  Category                            Example skills
  ----------------------------------- -----------------------------------
  Programming                         Python, Java, JavaScript, C++,
                                      TypeScript

  Web development                     HTML, CSS, React, Node.js, Flask,
                                      Django

  Databases                           SQL, PostgreSQL, MySQL, MongoDB,
                                      Supabase

  AI / ML                             Machine Learning, Deep Learning,
                                      NLP, Computer Vision, Generative AI

  Data analytics                      Pandas, NumPy, Power BI, Tableau,
                                      Excel

  Data engineering                    Spark, Kafka, Airflow, ETL,
                                      Snowflake

  Cloud                               AWS, Azure, Google Cloud Platform

  DevOps                              Git, Docker, Kubernetes, Jenkins,
                                      CI/CD

  Cybersecurity                       Network Security, Penetration
                                      Testing, OWASP

  Finance                             Financial Analysis, Accounting,
                                      Auditing, Taxation

  Marketing                           SEO, Google Ads, Content Marketing,
                                      Email Marketing

  HR                                  Recruitment, Talent Acquisition,
                                      Payroll Management

  Business / Sales                    CRM, Salesforce, Business
                                      Development, Negotiation

  Design                              Figma, UI Design, UX Design,
                                      Prototyping

  Healthcare                          Clinical Research, Medical Coding,
                                      EHR

  Mechanical                          AutoCAD, SolidWorks, ANSYS,
                                      Robotics

  Civil                               Revit, BIM, Structural Engineering,
                                      Quantity Surveying

  Electrical                          Embedded Systems, IoT, VLSI, PCB
                                      Design

  Education                           Teaching, Technical Writing, Online
                                      Tutoring

  Logistics                           Inventory Management, Procurement,
                                      SAP

  Soft skills                         Communication, Leadership,
                                      Teamwork, Problem Solving
  -----------------------------------------------------------------------

### Seed insert pattern

``` sql
INSERT INTO skills (skill_name, category)
VALUES
('Python', 'Programming Languages'),
('Java', 'Programming Languages'),
('SQL', 'Databases'),
('PostgreSQL', 'Databases'),
('React', 'Web Development'),
('Machine Learning', 'AI / Machine Learning')
ON CONFLICT (skill_name) DO NOTHING;
```

This is a representative example of the insertion pattern, not the
entire previously entered skill catalogue.

### Viva questions

**Q: Why not store skills directly as comma-separated text in
resumes?**\
A: It makes searching, joining, counting and validating skills
difficult. A normalized skill table gives each skill a stable ID and
avoids repeated text.

**Q: Why is `skill_name` unique?**\
A: To avoid multiple catalogue rows for the same exact skill name.

**Q: What is normalization?**\
A: Organizing data into related tables to reduce unnecessary duplication
and update anomalies.

**Q: Is `Python` the same as `python` in this schema?**\
A: A normal unique constraint is case-sensitive under the usual
PostgreSQL text comparison, so these can be distinct values. The
application should normalize names consistently or use a
case-insensitive uniqueness strategy.

------------------------------------------------------------------------

## 3.4 `resume_skills` --- skills associated with a resume

### Why are we creating this table?

One resume can contain multiple skills, and the same skill can appear in
many different resumes. This is a many-to-many relationship.

Instead of adding columns such as `skill_1`, `skill_2`, `skill_3` to the
resumes table, the system stores one mapping row per resume-skill pair.

### SQL structure

``` sql
CREATE TABLE IF NOT EXISTS resume_skills (
    resume_id BIGINT REFERENCES resumes(resume_id) ON DELETE CASCADE,
    skill_id BIGINT REFERENCES skills(skill_id) ON DELETE CASCADE,
    proficiency VARCHAR(50),
    PRIMARY KEY (resume_id, skill_id)
);
```

### What happens in the backend?

Suppose resume 10 contains Python, SQL and Flask. The database stores
three rows:

    resume_id   skill_id proficiency
  ----------- ---------- --------------
           10          1 Intermediate
           10          5 Intermediate
           10         12 Beginner

The example skill IDs are illustrative only. Actual IDs must be looked
up from the database.

The composite primary key `(resume_id, skill_id)` prevents the same
skill from being mapped twice to the same resume.

### Example insertion using names, not hardcoded IDs

``` sql
INSERT INTO resume_skills (resume_id, skill_id, proficiency)
SELECT
    10,
    s.skill_id,
    v.proficiency
FROM (
    VALUES
        ('Python', 'Intermediate'),
        ('SQL', 'Intermediate'),
        ('Flask', 'Beginner')
) AS v(skill_name, proficiency)
JOIN skills s
    ON s.skill_name = v.skill_name
ON CONFLICT (resume_id, skill_id)
DO UPDATE SET proficiency = EXCLUDED.proficiency;
```

Replace `10` with an existing resume ID. This query inserts only skills
that exist in the `skills` catalogue. If a name does not match exactly,
that skill will not be inserted.

### Viva questions

**Q: Why is resume_skills called a junction table?**\
A: It connects the resumes and skills tables to implement their
many-to-many relationship.

**Q: Why does it have a composite primary key?**\
A: The pair of `resume_id` and `skill_id` uniquely identifies one skill
mapping for one resume.

**Q: Why is proficiency stored here rather than in skills?**\
A: Proficiency belongs to a candidate's particular resume/skill
association. The same candidate may be advanced in Python but beginner
in another skill; another candidate may have a different proficiency for
Python.

**Q: What if a skill is not found in the skills table?**\
A: The inner join returns no matching row, so that mapping is skipped.
The application should detect and report missing skill names rather than
silently assuming they were inserted.

------------------------------------------------------------------------

## 3.5 `jobs` --- job listings

### Why are we creating this table?

The recommendation engine needs a collection of jobs to compare against
a candidate's skills. This table stores each job's title, company,
description, location, experience requirement, employment type,
application URL and active status.

### SQL structure

``` sql
CREATE TABLE IF NOT EXISTS jobs (
    job_id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    company VARCHAR(255),
    description TEXT,
    location VARCHAR(255),
    experience_required VARCHAR(100),
    employment_type VARCHAR(100),
    application_url TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    posted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
```

### What happens in the backend?

-   Each job receives a generated `job_id`.
-   The job description stores the text used for job understanding and
    display.
-   `experience_required` and `employment_type` can support eligibility
    filtering.
-   `is_active` lets the recommendation query exclude inactive jobs.
-   `posted_at` records when the job row was created.

The sample job records in this project were demo listings with fictional
company names ending in `Demo`.

### Job families represented in the sample data

-   Software and web development
-   AI and machine learning
-   Data analytics and data engineering
-   Cloud, DevOps and database administration
-   Cybersecurity
-   Finance and accounting
-   Marketing and HR
-   Sales, business and product management
-   UI/UX and media design
-   Healthcare
-   Mechanical, civil and electrical engineering
-   Education, research and logistics
-   Legal, compliance and operations

### Viva questions

**Q: Why do we store `is_active`?**\
A: So that closed or disabled jobs can remain in historical records but
are excluded from current recommendations.

**Q: Why use `TEXT` for description?**\
A: Job descriptions can be long and their length may vary.

**Q: Why is job data separate from skills?**\
A: A job has descriptive and eligibility details, while the skills it
requires are represented through the job_skills mapping table.

**Q: Does a demo job represent a real vacancy?**\
A: No. The current sample data is synthetic and is used to test SQL
relationships and matching logic.

------------------------------------------------------------------------

## 3.6 `job_skills` --- skills required by each job

### Why are we creating this table?

One job may require Python, SQL and Flask. The same skill may be
required by many jobs. This is another many-to-many relationship,
between `jobs` and `skills`.

The table also stores whether a skill is required and how important it
is for the matching calculation.

### SQL structure

``` sql
CREATE TABLE IF NOT EXISTS job_skills (
    job_id BIGINT REFERENCES jobs(job_id) ON DELETE CASCADE,
    skill_id BIGINT REFERENCES skills(skill_id) ON DELETE CASCADE,
    is_required BOOLEAN DEFAULT TRUE,
    weight NUMERIC(5,2) DEFAULT 1,
    PRIMARY KEY (job_id, skill_id)
);
```

### What happens in the backend?

For each job-skill pair: - `job_id` identifies the job. - `skill_id`
identifies the skill. - `is_required` indicates whether the skill is
mandatory. - `weight` represents the skill's importance in the weighted
score.

Example:

  Job                     Skill      Required?   Weight
  ----------------------- -------- ----------- --------
  Python Backend Intern   Python           Yes        2
  Python Backend Intern   SQL              Yes        2
  Python Backend Intern   Flask            Yes        2
  Python Backend Intern   Git               No        1

A higher weight contributes more to the weighted match score.

### Mapping query pattern

The earlier mapping approach looked up job IDs and skill IDs by their
names, rather than assuming that identity IDs would always be the same.

``` sql
INSERT INTO job_skills (job_id, skill_id, is_required, weight)
SELECT
    j.job_id,
    s.skill_id,
    m.is_required,
    m.weight
FROM (
    VALUES
        ('Python Backend Intern', 'Python', TRUE, 2),
        ('Python Backend Intern', 'SQL', TRUE, 2),
        ('Python Backend Intern', 'Flask', TRUE, 2),
        ('Python Backend Intern', 'REST APIs', TRUE, 1)
) AS m(job_title, skill_name, is_required, weight)
JOIN jobs j
    ON j.title = m.job_title
JOIN skills s
    ON s.skill_name = m.skill_name
ON CONFLICT (job_id, skill_id)
DO UPDATE SET
    is_required = EXCLUDED.is_required,
    weight = EXCLUDED.weight;
```

### Viva questions

**Q: Why do we need job_skills?**\
A: It connects each job to multiple skills and each skill to multiple
jobs, and stores job-specific importance/requirement details.

**Q: What does weight mean?**\
A: It is a numeric importance value used by the matching formula. A
skill with weight 2 contributes twice as much as a skill with weight 1,
all else being equal.

**Q: What is the difference between `is_required` and `weight`?**\
A: `is_required` is a boolean label indicating mandatory status.
`weight` is a numeric value used in scoring. The current basic query
uses weights but does not yet treat required and preferred skills
differently.

**Q: Why join jobs and skills by names in the seed query?**\
A: Names let the script find the generated IDs reliably. Hardcoding IDs
is unsafe because identity values can differ across environments.

------------------------------------------------------------------------

## 3.7 `job_recommendations` --- saved recommendation results

### Why are we creating this table?

Matching can be calculated whenever a user requests recommendations, but
storing the result is useful for: - Showing a candidate their previous
recommendations. - Avoiding repeated calculations for unchanged data. -
Tracking when a recommendation was generated. - Showing matched and
missing skills. - Comparing recommendation results over time.

### SQL structure

``` sql
CREATE TABLE IF NOT EXISTS job_recommendations (
    recommendation_id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
    resume_id BIGINT REFERENCES resumes(resume_id) ON DELETE CASCADE,
    job_id BIGINT REFERENCES jobs(job_id) ON DELETE CASCADE,
    match_score NUMERIC(5,2),
    ats_score NUMERIC(5,2),
    matched_skills TEXT[],
    missing_skills TEXT[],
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (resume_id, job_id)
);
```

### What happens in the backend?

After the matching engine compares a resume with active jobs, it can
insert a result for each recommended resume-job pair.

-   `match_score`: calculated job-fit percentage.
-   `ats_score`: resume-readiness estimate associated with the result.
-   `matched_skills`: skills present in both the resume and job
    requirements.
-   `missing_skills`: job skills not found in the resume.
-   `created_at`: time at which the result was saved.

`TEXT[]` is a PostgreSQL array of text values.

`UNIQUE (resume_id, job_id)` permits only one stored recommendation row
for a given resume-job pair. A later calculation can update the existing
row using `ON CONFLICT`.

### Viva questions

**Q: Why store recommendations instead of calculating them every
time?**\
A: To preserve a result, support recommendation history and reduce
repeated work when the underlying resume and job data have not changed.

**Q: Why is there a unique constraint on resume_id and job_id?**\
A: It prevents duplicate recommendation rows for the same resume-job
pair.

**Q: What is `TEXT[]`?**\
A: A PostgreSQL array column that stores multiple text values in one
field, such as a list of matched skill names.

**Q: Is match_score the same as ats_score?**\
A: No. Match score measures fit between a resume and a particular job.
ATS readiness is a separate estimate of resume
quality/readability/coverage according to the application's chosen
criteria.

------------------------------------------------------------------------

# 4. Primary keys, foreign keys and constraints

## Primary key (PK)

A primary key uniquely identifies a row in a table. Examples: -
`users.user_id` - `resumes.resume_id` - `skills.skill_id` -
`jobs.job_id` - `job_recommendations.recommendation_id`

In mapping tables, the primary key is composite: -
`resume_skills(resume_id, skill_id)` - `job_skills(job_id, skill_id)`

## Foreign key (FK)

A foreign key connects a child row to an existing parent row: -
`resumes.user_id` → `users.user_id` - `resume_skills.resume_id` →
`resumes.resume_id` - `resume_skills.skill_id` → `skills.skill_id` -
`job_skills.job_id` → `jobs.job_id` - `job_skills.skill_id` →
`skills.skill_id` - `job_recommendations.resume_id` →
`resumes.resume_id` - `job_recommendations.job_id` → `jobs.job_id`

## Other constraints

  ---------------------------------------------------------------------------------------------
  Constraint              Purpose                 Example in this project
  ----------------------- ----------------------- ---------------------------------------------
  `NOT NULL`              Value must be provided  `users.email`

  `UNIQUE`                Value or combination    `users.email`, `skills.skill_name`
                          must not repeat         

  `DEFAULT`               Supplies a value if     `is_active DEFAULT TRUE`
                          omitted                 

  `REFERENCES`            Enforces a relationship `resumes.user_id REFERENCES users(user_id)`

  `ON DELETE CASCADE`     Deletes dependent rows  Resume and mapping relationships
                          when parent is deleted  

  Composite `PRIMARY KEY` Makes a combination     `(resume_id, skill_id)`
                          unique                  

  `ON CONFLICT`           Defines what an insert  Skip or update duplicate seed/mapping rows
                          does on a uniqueness    
                          conflict                
  ---------------------------------------------------------------------------------------------

------------------------------------------------------------------------

# 5. Indexes: why did we create them?

Indexes help PostgreSQL locate rows faster for frequently used filters
and joins. They can improve reads but use storage and add some overhead
to inserts/updates.

The project created:

``` sql
CREATE INDEX IF NOT EXISTS idx_resume_user
ON resumes(user_id);

CREATE INDEX IF NOT EXISTS idx_resume_skills_skill
ON resume_skills(skill_id);

CREATE INDEX IF NOT EXISTS idx_job_skills_skill
ON job_skills(skill_id);

CREATE INDEX IF NOT EXISTS idx_jobs_active
ON jobs(is_active);
```

  -----------------------------------------------------------------------
  Index                               Why it helps
  ----------------------------------- -----------------------------------
  `idx_resume_user`                   Finds resumes belonging to a user.

  `idx_resume_skills_skill`           Finds resumes associated with a
                                      particular skill.

  `idx_job_skills_skill`              Finds jobs requiring a particular
                                      skill.

  `idx_jobs_active`                   Helps queries filter active jobs.
  -----------------------------------------------------------------------

The primary keys and unique constraints also create supporting indexes
automatically in PostgreSQL. The additional indexes target other lookup
paths.

### Viva questions

**Q: What is an index?**\
A: A database structure that helps retrieve rows without scanning the
entire table in many query patterns.

**Q: Does an index always make a query faster?**\
A: No. It depends on table size, selectivity, query plan and write
overhead. PostgreSQL may choose a sequential scan when it is cheaper.

**Q: What does `IF NOT EXISTS` do?**\
A: It avoids an error if an index with that name already exists in the
schema.

------------------------------------------------------------------------

# 6. How the data moves through the application backend

This is the complete intended workflow, from file upload to
recommendation display.

``` mermaid
flowchart TD
    A[Candidate uploads PDF or DOCX] --> B[Backend receives file]
    B --> C[Store file in file storage]
    C --> D[Extract text from document]
    D --> E[Parse name, education, experience, projects and skills]
    E --> F[Find or create candidate in users]
    F --> G[Insert resume metadata and extracted text in resumes]
    G --> H[Match extracted skill names to skills.skill_name]
    H --> I[Insert mappings in resume_skills]
    I --> J[Read active jobs from jobs]
    J --> K[Read job requirements from job_skills]
    K --> L[Compare candidate skill IDs with job skill IDs]
    L --> M[Calculate weighted match score]
    M --> N[Build matched and missing skill lists]
    N --> O[Save results in job_recommendations]
    O --> P[Frontend displays ranked jobs and improvement suggestions]
```

## Backend explanation in plain language

### Step A: Candidate uploads a resume

The frontend sends the selected file to the backend. The backend
validates its type and size, then stores the file in file storage.

### Step B: Resume parser extracts content

A PDF/DOCX extraction library reads the document and returns text. A
parsing component attempts to identify: - Candidate name - Education -
Work experience - Projects - Technical skills - Keywords

Text extraction and information extraction are separate tasks. Extracted
text is not automatically a perfectly structured resume profile.

### Step C: Save candidate and resume

The backend identifies or creates the user row. It then inserts the
resume row using the actual `user_id`.

The generated `resume_id` is needed for the next step.

### Step D: Map skills

The skill extractor may return names such as `Python`, `SQL` and
`Flask`.

The backend looks up those names in `skills` to get their `skill_id`
values, then inserts the pairs into `resume_skills`.

This is why the central skill catalogue is important: comparisons use
stable IDs instead of comparing arbitrary resume text with
job-description text every time.

### Step E: Read job requirements

The backend selects active jobs from `jobs` and their mapped skills from
`job_skills`.

The `job_skills` rows tell the engine which skill belongs to which job
and what weight it has.

### Step F: Compare skills

The engine compares the candidate's skill IDs with each job's required
skill IDs: - If the ID exists in both sets, it is a matched skill. - If
the ID is required by the job but absent from the resume, it is a
missing skill.

### Step G: Calculate and save recommendations

The engine calculates the score, orders jobs from highest to lowest
match and can save the results in `job_recommendations`.

### Step H: Display results

The frontend displays: - Job title and company - Match percentage -
Matched skills - Missing skills - Eligibility information - Suggested
learning/improvement areas

------------------------------------------------------------------------

# 7. Understanding the matching SQL query

The initial query is designed to calculate a weighted skill match for
one resume.

``` sql
WITH candidate_skills AS (
    SELECT
        rs.skill_id,
        s.skill_name
    FROM resume_skills rs
    JOIN skills s
        ON s.skill_id = rs.skill_id
    WHERE rs.resume_id = 1
),
job_comparison AS (
    SELECT
        j.job_id,
        j.title,
        j.company,
        SUM(js.weight) AS total_weight,
        SUM(
            CASE
                WHEN cs.skill_id IS NOT NULL THEN js.weight
                ELSE 0
            END
        ) AS matched_weight,
        ARRAY_AGG(s.skill_name)
            FILTER (WHERE cs.skill_id IS NOT NULL) AS matched_skills,
        ARRAY_AGG(s.skill_name)
            FILTER (WHERE cs.skill_id IS NULL) AS missing_skills
    FROM jobs j
    JOIN job_skills js
        ON js.job_id = j.job_id
    JOIN skills s
        ON s.skill_id = js.skill_id
    LEFT JOIN candidate_skills cs
        ON cs.skill_id = js.skill_id
    WHERE j.is_active = TRUE
    GROUP BY j.job_id, j.title, j.company
)
SELECT
    job_id,
    title,
    company,
    ROUND(
        matched_weight / NULLIF(total_weight, 0) * 100,
        2
    ) AS match_percentage,
    COALESCE(matched_skills, ARRAY[]::TEXT[]) AS matched_skills,
    COALESCE(missing_skills, ARRAY[]::TEXT[]) AS missing_skills
FROM job_comparison
ORDER BY match_percentage DESC, title;
```

Replace `1` with an actual `resume_id`.

## Query explained line by line

### 7.1 `WITH candidate_skills AS (...)`

`WITH` creates a Common Table Expression (CTE). A CTE is a named
temporary result that exists only for the duration of this SQL
statement.

This first CTE retrieves the skills mapped to the selected resume.

``` sql
FROM resume_skills rs
JOIN skills s ON s.skill_id = rs.skill_id
WHERE rs.resume_id = 1
```

-   `rs` and `s` are table aliases.
-   `JOIN` combines mapping rows with the skill names.
-   `WHERE` limits the result to one resume.

### 7.2 `job_comparison AS (...)`

This second CTE compares each active job's skill requirements with the
candidate's skills.

``` sql
FROM jobs j
JOIN job_skills js ON js.job_id = j.job_id
JOIN skills s ON s.skill_id = js.skill_id
LEFT JOIN candidate_skills cs ON cs.skill_id = js.skill_id
```

-   `jobs` provides the job details.
-   `job_skills` provides each job's skill requirements and weights.
-   `skills` provides readable skill names.
-   `LEFT JOIN candidate_skills` keeps every job requirement, even if
    the candidate does not have that skill.

This last join is important. An inner join would remove missing skills
from the result, making it impossible to calculate the complete
missing-skill list.

### 7.3 `CASE WHEN`

``` sql
SUM(
    CASE
        WHEN cs.skill_id IS NOT NULL THEN js.weight
        ELSE 0
    END
)
```

`CASE` works like an if/else expression: - If the candidate has the
skill, add its weight. - Otherwise, add zero.

### 7.4 `SUM(js.weight)`

This calculates the total weight of all mapped skills for the job.

### 7.5 `ARRAY_AGG`

`ARRAY_AGG` combines multiple rows into a PostgreSQL array.

The `FILTER` clause makes two lists: - Skills that matched. - Skills
that were missing.

### 7.6 `GROUP BY`

The query calculates totals for each job, so it groups the rows by job
identifier, title and company.

### 7.7 `NULLIF`

``` sql
NULLIF(total_weight, 0)
```

If the total weight is zero, `NULLIF` returns `NULL` rather than zero.
This avoids division by zero.

### 7.8 `ROUND`

Rounds the calculated percentage to two decimal places.

### 7.9 `COALESCE`

If an aggregate returns `NULL`, `COALESCE` returns an empty text array
instead.

### 7.10 `ORDER BY`

Sorts the best-scoring jobs first.

## Matching formula

\[ `\text{Weighted Skill Match \%}`{=tex} =
`\frac{\text{Weight of matched job skills}}`{=tex}
{`\text{Weight of all mapped job skills}`{=tex}} `\times 100`{=tex} \]

Example:

A job has five mapped skills, each with weight 1. The candidate has
three of them.

\[ `\frac{3}{5}`{=tex}`\times100`{=tex}=60% \]

If the weights are 2, 2, 2, 1 and 1, and the candidate has the first
three skills:

\[ `\frac{2+2+2}{2+2+2+1+1}`{=tex}`\times100`{=tex}=75% \]

This is a weighted skill-match score, not an official ATS score.

**Current limitation:** The sample query uses all mapped job skills in
the denominator, regardless of `is_required`. A future version can treat
mandatory and preferred skills differently. It also does not yet
calculate experience, education or location eligibility.

------------------------------------------------------------------------

# 8. SQL concepts used in this project

  -----------------------------------------------------------------------
  SQL concept             Meaning                 Where used
  ----------------------- ----------------------- -----------------------
  `CREATE TABLE`          Creates a table         All seven tables

  `PRIMARY KEY`           Uniquely identifies a   Main tables and mapping
                          row                     tables

  `FOREIGN KEY` /         Connects related tables Resume, skill and job
  `REFERENCES`                                    mappings

  `INSERT INTO`           Adds rows               Users, skills and jobs

  `SELECT`                Reads rows              Verification and
                                                  matching

  `JOIN`                  Combines related tables Matching and reports

  `LEFT JOIN`             Keeps left-side rows    Finding missing skills
                          even without a match    

  `WHERE`                 Filters rows            Resume ID and active
                                                  jobs

  `GROUP BY`              Groups rows for         Per-job matching totals
                          aggregation             

  `COUNT`                 Counts rows             Database verification

  `SUM`                   Adds numeric values     Weighted match
                                                  calculation

  `CASE`                  Conditional logic       Matched weight

  `ARRAY_AGG`             Aggregates values into  Matched/missing skill
                          an array                lists

  `FILTER`                Filters rows passed to  Skill lists
                          an aggregate            

  `ROUND`                 Rounds a number         Match percentage

  `COALESCE`              Replaces NULL with a    Empty skill arrays
                          fallback value          

  `NULLIF`                Returns NULL when       Avoiding division by
                          values are equal        zero

  `ORDER BY`              Sorts query output      Ranking jobs

  `ON CONFLICT`           Handles uniqueness      Seed and mapping
                          conflicts during insert scripts

  `CREATE INDEX`          Creates an index for    Query performance
                          lookups                 

  `WITH` / CTE            Names a temporary query Candidate skills and
                          result                  comparison
  -----------------------------------------------------------------------

------------------------------------------------------------------------

# 9. Verification SQL: inspect the actual database

Run these queries in Supabase → SQL Editor → New Query.

## 9.1 Count records in every table

``` sql
SELECT 'Users' AS table_name, COUNT(*) AS total FROM users
UNION ALL
SELECT 'Resumes', COUNT(*) FROM resumes
UNION ALL
SELECT 'Skills', COUNT(*) FROM skills
UNION ALL
SELECT 'Resume Skills', COUNT(*) FROM resume_skills
UNION ALL
SELECT 'Jobs', COUNT(*) FROM jobs
UNION ALL
SELECT 'Job Skills', COUNT(*) FROM job_skills
UNION ALL
SELECT 'Recommendations', COUNT(*) FROM job_recommendations;
```

## 9.2 View users

``` sql
SELECT user_id, name, email, created_at
FROM users
ORDER BY user_id;
```

## 9.3 View resumes with their owners

``` sql
SELECT
    r.resume_id,
    u.name,
    u.email,
    r.file_name,
    r.ats_readiness_score,
    r.uploaded_at
FROM resumes r
JOIN users u
    ON u.user_id = r.user_id
ORDER BY r.resume_id;
```

## 9.4 View skill catalogue by category

``` sql
SELECT category, COUNT(*) AS skill_count
FROM skills
GROUP BY category
ORDER BY category;
```

## 9.5 View jobs and the number of mapped skills

``` sql
SELECT
    j.job_id,
    j.title,
    j.company,
    COUNT(js.skill_id) AS mapped_skill_count
FROM jobs j
LEFT JOIN job_skills js
    ON js.job_id = j.job_id
GROUP BY j.job_id, j.title, j.company
ORDER BY j.job_id;
```

## 9.6 View skills belonging to each resume

``` sql
SELECT
    r.resume_id,
    u.name,
    s.skill_name,
    rs.proficiency
FROM resumes r
JOIN users u
    ON u.user_id = r.user_id
JOIN resume_skills rs
    ON rs.resume_id = r.resume_id
JOIN skills s
    ON s.skill_id = rs.skill_id
ORDER BY r.resume_id, s.skill_name;
```

## 9.7 View required skills for each job

``` sql
SELECT
    j.job_id,
    j.title,
    s.skill_name,
    js.is_required,
    js.weight
FROM jobs j
JOIN job_skills js
    ON js.job_id = j.job_id
JOIN skills s
    ON s.skill_id = js.skill_id
ORDER BY j.job_id, s.skill_name;
```

## 9.8 View stored recommendations

``` sql
SELECT
    jr.recommendation_id,
    r.resume_id,
    j.title,
    jr.match_score,
    jr.ats_score,
    jr.matched_skills,
    jr.missing_skills,
    jr.created_at
FROM job_recommendations jr
JOIN resumes r
    ON r.resume_id = jr.resume_id
JOIN jobs j
    ON j.job_id = jr.job_id
ORDER BY jr.match_score DESC;
```

## 9.9 Check for jobs without mapped skills

``` sql
SELECT
    j.job_id,
    j.title
FROM jobs j
LEFT JOIN job_skills js
    ON js.job_id = j.job_id
WHERE js.job_id IS NULL;
```

## 9.10 Check for skill names that may be missing from the catalogue

A mapping seed that uses an inner join can silently skip a name that
does not exist. To check a proposed mapping list before inserting, use a
query such as:

``` sql
WITH proposed_skills(skill_name) AS (
    VALUES
        ('Python'),
        ('SQL'),
        ('Flask'),
        ('REST APIs'),
        ('Keyword Research')
)
SELECT p.skill_name AS missing_from_catalogue
FROM proposed_skills p
LEFT JOIN skills s
    ON s.skill_name = p.skill_name
WHERE s.skill_id IS NULL;
```

This query reports proposed names that are not present in `skills`.

------------------------------------------------------------------------

# 10. Important data-quality notes from the previous work

1.  The first user examples were Dayanand Gupta, Rahul Sharma and Aman
    Singh, using `@example.com` addresses. A larger synthetic set of
    approximately 100 users was then prepared.
2.  The skills catalogue was broad and covered software, AI/ML,
    analytics, business, engineering and other domains.
3.  The jobs were synthetic demo listings across multiple domains, with
    demo company names. They are not verified real jobs.
4.  Job-skill mapping scripts looked up IDs by matching job titles and
    skill names. This avoids relying on fixed identity IDs.
5.  A mapping row is skipped if the job title or skill name cannot be
    found by the join.
6.  Some proposed mapping names mentioned in the earlier work were not
    in the original seed catalogue, including `Keyword Research`,
    `Secure Coding`, `Mechanical Engineering`, `User Research`,
    `Legal Research` and `Regulatory Compliance`. Verify before
    inserting them.
7.  The `jobs` table has no unique constraint on `(title, company)` in
    the documented schema. Therefore, `ON CONFLICT DO NOTHING` alone
    does not stop repeated inserts of identical job titles and companies
    unless a matching unique/exclusion constraint exists.
8.  The previous discussion documents the schema and sample
    users/jobs/skills. It does not establish that `resumes` and
    `resume_skills` are fully populated. Check the row counts in your
    live database.
9.  A sample file path is not proof that a resume file exists in
    storage.
10. The ATS readiness score must be calculated by application logic with
    clearly documented criteria. It is not an official score issued by
    an external ATS provider.

------------------------------------------------------------------------

# 11. Viva questions: quick revision

**Q1. What is the purpose of this project?**\
To extract information and skills from a candidate's resume, compare
them with job requirements and recommend jobs ranked by suitability.

**Q2. Why did you use PostgreSQL/Supabase?**\
PostgreSQL is a relational database with constraints, joins, indexes,
arrays and strong SQL support. Supabase provides a managed PostgreSQL
environment and related backend services.

**Q3. How many tables are in the documented database?**\
Seven main tables: users, resumes, skills, resume_skills, jobs,
job_skills and job_recommendations.

**Q4. What is a primary key?**\
A column or set of columns that uniquely identifies each row.

**Q5. What is a foreign key?**\
A constraint that ensures a value refers to an existing key in another
table.

**Q6. What is a one-to-many relationship in this project?**\
One user can own multiple resumes. Each resume points back to one user.

**Q7. Where are many-to-many relationships used?**\
Between resumes and skills through `resume_skills`, and between jobs and
skills through `job_skills`.

**Q8. Why not put all skills in one column?**\
A comma-separated list is harder to validate, search, join, aggregate
and maintain. Mapping tables provide normalized relationships.

**Q9. What is normalization?**\
Structuring tables to reduce unnecessary duplication and avoid
insertion, update and deletion anomalies.

**Q10. What is a JOIN?**\
It combines rows from related tables using a matching condition,
commonly a primary-key/foreign-key relationship.

**Q11. Difference between INNER JOIN and LEFT JOIN?**\
An INNER JOIN returns only rows with a match on both sides. A LEFT JOIN
keeps all rows from the left table and returns NULL for missing
right-side matches.

**Q12. Why is LEFT JOIN used in the matching query?**\
To keep every job requirement, including skills the candidate does not
possess, so missing skills can be identified.

**Q13. What is a CTE?**\
A Common Table Expression is a named query result declared using `WITH`
and available within one SQL statement.

**Q14. What does GROUP BY do?**\
It groups rows so aggregate functions such as `COUNT` and `SUM` can
calculate values per group.

**Q15. What does SUM(weight) calculate?**\
The total importance weight of the job's mapped skills.

**Q16. What is the purpose of CASE?**\
It applies conditional logic. In the matching query, it adds a skill's
weight only when the candidate has that skill.

**Q17. Why use NULLIF?**\
To avoid division by zero when total skill weight is zero.

**Q18. Why use COALESCE?**\
To return a fallback value, such as an empty array, when a result is
NULL.

**Q19. What is an index?**\
A data structure that can speed up selected reads and lookups, at the
cost of storage and some write overhead.

**Q20. What is a composite primary key?**\
A primary key made from multiple columns. Here, `(resume_id, skill_id)`
uniquely identifies a resume-skill mapping.

**Q21. What does ON DELETE CASCADE do?**\
It automatically deletes dependent child rows when the referenced parent
row is deleted.

**Q22. What does ON CONFLICT DO NOTHING do?**\
It skips an insert that would violate the specified unique or exclusion
constraint.

**Q23. What is the difference between match score and ATS readiness
score?**\
Match score measures the fit between one resume and one job. ATS
readiness is a separate application-defined estimate of resume quality
and parsing/keyword coverage.

**Q24. How are missing skills calculated?**\
They are job-skill mappings for which no matching skill ID is found in
the selected resume's skill mappings.

**Q25. Why should we not hardcode skill IDs?**\
Generated identity IDs may differ between databases or after data
changes. Looking up IDs using canonical skill names is safer.

**Q26. What happens if a job has no rows in job_skills?**\
The system has no mapped requirements to compare, so it cannot calculate
a meaningful skill-match percentage for that job.

**Q27. Does a higher skill-match score guarantee selection for a job?**\
No. It is only a matching signal. Hiring decisions can also depend on
experience, education, interviews, location, eligibility and employer
criteria.

**Q28. Where is the uploaded PDF stored?**\
In file storage, such as Supabase Storage. The `resumes.file_path` field
stores its path or storage key.

**Q29. Why do we store recommendations?**\
To retain the results, display recommendation history and avoid
recalculating unchanged results unnecessarily.

**Q30. What is the limitation of the current matching query?**\
It calculates weighted skill overlap only. It does not yet score
experience, education, semantic similarity, location or mandatory-skill
eligibility separately.

------------------------------------------------------------------------

# 12. Recommended implementation order

Use this sequence to finish the project without rebuilding the existing
database:

1.  Run the table-count verification query.
2.  Confirm that all jobs have skill mappings.
3.  Add resume rows linked to actual users.
4.  Extract or prepare resume skill names and map them into
    `resume_skills`.
5.  Run the matching query using a real `resume_id`.
6.  Validate the matched and missing skill lists manually.
7.  Implement PDF/DOCX extraction in Python.
8.  Implement structured skill extraction and normalization.
9.  Implement an explainable ATS-readiness calculation.
10. Connect the backend to Supabase.
11. Save recommendation results in `job_recommendations`.
12. Build the frontend to show ranked jobs and improvement suggestions.

## Suggested backend stack

  Function                   Technology
  -------------------------- -------------------------------
  Backend API                Python + Flask
  PDF extraction             PyMuPDF
  DOCX extraction            python-docx
  Initial skill extraction   Python skill dictionary / NLP
  Database                   Supabase PostgreSQL
  Frontend                   React
  Database access            Supabase Python client

------------------------------------------------------------------------

# 13. How to run SQL in Supabase

1.  Open your Supabase project.
2.  Go to **SQL Editor**.
3.  Click **New Query**.
4.  Paste the complete SQL statement.
5.  Click **Run**.
6.  Check the result panel for returned rows or errors.
7.  If a query returns no rows, determine whether that is expected (for
    example, no missing skills) or whether the relevant seed data has
    not been inserted.

Do not run destructive commands such as `DROP TABLE`, `TRUNCATE` or
broad `DELETE` statements on your working database unless you have a
backup and intend to remove that data.

------------------------------------------------------------------------

**Final understanding:** `users` identifies the candidate; `resumes`
stores each uploaded resume; `skills` is the common skill dictionary;
`resume_skills` records the skills found in each resume; `jobs` stores
job listings; `job_skills` records the skills each job needs; and
`job_recommendations` stores the calculated resume-to-job results. The
mapping tables and foreign keys are what connect the data and make
relational matching possible.
