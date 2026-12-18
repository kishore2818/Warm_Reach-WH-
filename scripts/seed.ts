import { seedDatabase } from '../backend/src/config/seedData';

async function main() {
  const force = process.argv.includes('--force');
  const res = await seedDatabase(force);
  console.log('Seed result:', res);
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
