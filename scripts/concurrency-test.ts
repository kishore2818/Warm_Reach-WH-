/**
 * Standalone 20-request concurrency stress test against a running WarmReach backend.
 * Usage: API_URL=http://localhost:4000 npx tsx scripts/concurrency-test.ts
 */
const API_URL = process.env.API_URL || 'http://localhost:4000';

async function login(email: string) {
  const res = await fetch(`${API_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'WarmReach@2026' }),
  });
  const data = await res.json();
  return data.token as string;
}

async function main() {
  const tokens = await Promise.all([
    login('volunteer@warmreach.org'),
    login('volunteer2@warmreach.org'),
    login('volunteer3@warmreach.org'),
    login('volunteer4@warmreach.org'),
    login('volunteer5@warmreach.org'),
  ]);

  const tasksRes = await fetch(`${API_URL}/api/v1/tasks?status=OPEN`, {
    headers: { Authorization: `Bearer ${tokens[0]}` },
  });
  const tasksData = await tasksRes.json();
  const targetTask = tasksData.items?.[0];
  if (!targetTask) {
    console.error('No OPEN tasks found to test.');
    process.exit(1);
  }

  console.log(`Testing 20 simultaneous claims on ${targetTask.taskId}...`);
  const results = await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      fetch(`${API_URL}/api/v1/tasks/${targetTask.taskId}/claim`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokens[i % tokens.length]}`,
        },
        body: JSON.stringify({}),
      })
    )
  );

  const successes = results.filter((r) => r.status === 201).length;
  const conflicts = results.filter((r) => r.status === 409).length;
  console.log(`Successful claims: ${successes}`);
  console.log(`Conflict responses (409): ${conflicts}`);
  console.log(`Consistency check: ${successes === 1 && conflicts === 19 ? 'PASS' : 'FAIL'}`);
}

main().catch(console.error);
