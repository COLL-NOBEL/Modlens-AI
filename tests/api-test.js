// Simple API test script - run with: node tests/api-test.js
// Note: This requires your dev server to be running

const BASE_URL = 'http://localhost:3000'; // Adjust port as needed

async function testAPI() {
  console.log('🧪 ModLensAI API Testing Suite\n');

  let passed = 0;
  let failed = 0;

  async function test(name, fn) {
    try {
      await fn();
      console.log(`✅ ${name}`);
      passed++;
    } catch (error) {
      console.log(`❌ ${name}: ${error.message}`);
      failed++;
    }
  }

  // Test 1: Summary endpoint
  await test('GET /api/summary returns 400 without params', async () => {
    const response = await fetch(`${BASE_URL}/api/summary`);
    if (response.status !== 400)
      throw new Error(`Expected 400, got ${response.status}`);
  });

  // Test 2: Analytics endpoint
  await test('GET /api/analytics returns valid data', async () => {
    const response = await fetch(`${BASE_URL}/api/analytics`);
    const data = await response.json();
    if (data.status !== 'ok') throw new Error('Status not ok');
    if (!data.data.usage) throw new Error('Missing usage data');
    if (!data.data.cache) throw new Error('Missing cache data');
  });

  // Test 3: Cache stats
  await test('GET /api/cache/stats returns valid data', async () => {
    const response = await fetch(`${BASE_URL}/api/cache/stats`);
    const data = await response.json();
    if (data.status !== 'ok') throw new Error('Status not ok');
    if (typeof data.data.hits !== 'number') throw new Error('Missing hits');
    if (typeof data.data.misses !== 'number') throw new Error('Missing misses');
  });

  // Test 4: Cache clear
  await test('POST /api/cache/clear works', async () => {
    const response = await fetch(`${BASE_URL}/api/cache/clear`, {
      method: 'POST',
    });
    const data = await response.json();
    if (data.status !== 'ok') throw new Error('Status not ok');
  });

  // Test 5: Warning generation (without session)
  await test('POST /api/generate-warning returns error without session', async () => {
    const response = await fetch(`${BASE_URL}/api/generate-warning`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const data = await response.json();
    if (data.status !== 'error') throw new Error('Expected error status');
  });

  // Test 6: Moderation (without session)
  await test('POST /api/moderate returns error without session', async () => {
    const response = await fetch(`${BASE_URL}/api/moderate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'approve' }),
    });
    const data = await response.json();
    if (data.status !== 'error') throw new Error('Expected error status');
  });

  console.log(
    `\n📊 Results: ${passed} passed, ${failed} failed, ${passed + failed} total`
  );

  if (failed > 0) {
    process.exit(1);
  }
}

testAPI().catch(console.error);
