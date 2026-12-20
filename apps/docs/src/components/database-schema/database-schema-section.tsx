import rawSchema from '@/data/database-schema.json';
import type { DatabaseSchema } from '@/types/database-schema';
import { DatabaseSchemaExplorer } from './database-schema-explorer';

const schema = rawSchema as unknown as DatabaseSchema;

export function DatabaseSchemaSection() {
  return <DatabaseSchemaExplorer data={schema} />;
}
