import { defineConfig } from 'drizzle-kit';
import { config } from 'dotenv';
config({ path: '.env.local' });
export default defineConfig({ dialect:'postgresql', schema:'./server/db/schema.ts', out:'./server/db/migrations', dbCredentials:{ url: process.env.DATABASE_URL || 'postgresql://moge:moge@127.0.0.1:54329/moge' }, schemaFilter:['moge'] });
