-- Verification SQL queries (matching Project Guide & SQL Viva Guide)

SELECT 'Users' AS table_name, COUNT(*) AS total FROM users
UNION ALL SELECT 'Resumes', COUNT(*) FROM resumes
UNION ALL SELECT 'Skills', COUNT(*) FROM skills
UNION ALL SELECT 'Resume Skills', COUNT(*) FROM resume_skills
UNION ALL SELECT 'Jobs', COUNT(*) FROM jobs
UNION ALL SELECT 'Job Skills', COUNT(*) FROM job_skills
UNION ALL SELECT 'Recommendations', COUNT(*) FROM job_recommendations;

-- Check jobs with no mapped skills
SELECT j.job_id, j.title, j.company
FROM jobs j
LEFT JOIN job_skills js ON js.job_id = j.job_id
WHERE js.job_id IS NULL;

-- Check skill catalogue distribution
SELECT category, COUNT(*) AS skill_count
FROM skills
GROUP BY category
ORDER BY skill_count DESC, category;

-- Weighted skill matching query (replace 1 with target resume_id)
WITH candidate_skills AS (
    SELECT rs.skill_id, s.skill_name
    FROM resume_skills rs
    JOIN skills s ON s.skill_id = rs.skill_id
    WHERE rs.resume_id = 1
),
job_comparison AS (
    SELECT
        j.job_id,
        j.title,
        j.company,
        SUM(js.weight) AS total_weight,
        SUM(CASE WHEN cs.skill_id IS NOT NULL THEN js.weight ELSE 0 END) AS matched_weight
    FROM jobs j
    JOIN job_skills js ON js.job_id = j.job_id
    JOIN skills s ON s.skill_id = js.skill_id
    LEFT JOIN candidate_skills cs ON cs.skill_id = js.skill_id
    WHERE j.is_active = 1
    GROUP BY j.job_id, j.title, j.company
)
SELECT
    job_id,
    title,
    company,
    ROUND(matched_weight * 100.0 / NULLIF(total_weight, 0), 2) AS match_percentage
FROM job_comparison
ORDER BY match_percentage DESC, title;
