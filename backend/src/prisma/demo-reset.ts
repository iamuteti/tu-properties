/**
 * The daily demo reset on a live database: rebuilds the demo organizations and
 * leaves every other organization, user and file as it was.
 */
import * as dotenv from 'dotenv';
import { DEMO_SITE_MARKETS, seedDemoData } from './demo-data';

dotenv.config();

seedDemoData({ country: 'KE', countries: DEMO_SITE_MARKETS }).catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
