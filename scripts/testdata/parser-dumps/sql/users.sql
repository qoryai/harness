-- Active users.
SELECT id, 'a -- b' AS label /* block */
FROM users
WHERE active = true;
/*+ an optimizer hint */
SELECT 1;
