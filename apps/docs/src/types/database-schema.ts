export type SchemaCategory = 'domain' | 'system';

export type RelationshipType = 'FK' | 'O2O' | 'M2M';

export interface SchemaSummary {
  totalTables: number;
  domainTables: number;
  systemTables: number;
  m2mTables: number;
  totalApps: number;
  domainApps: number;
  systemApps: number;
  totalColumns: number;
  totalRelationships: number;
  fkCount: number;
  o2oCount: number;
  m2mRelCount: number;
  crossAppRelationships: number;
  totalUniqueConstraints: number;
  totalIndexes: number;
  totalCheckConstraints: number;
  postgresVersion: string;
  generatedAt: string;
}

export interface SchemaApp {
  name: string;
  category: SchemaCategory;
  titleFa: string;
  descriptionFa: string;
  tableCount: number;
  columnCount: number;
  outgoingCount: number;
  incomingCount: number;
  intraRelCount: number;
}

export interface ColumnChoice {
  value: string;
  label: string;
}

export interface SchemaColumn {
  name: string;
  sqlType: string;
  nullable: boolean;
  djangoType?: string;
  pk?: boolean;
  unique?: boolean;
  indexed?: boolean;
  default?: string;
  fk?: string;
  relType?: RelationshipType;
  choices?: ColumnChoice[];
  description?: string;
}

export interface UniqueConstraint {
  name: string;
  columns: string[];
}

export interface TableIndex {
  name: string;
  columns: string[];
  unique: boolean;
  method: string;
  partial?: string;
}

export interface CheckConstraint {
  name: string;
  definition: string;
}

export interface SchemaTable {
  name: string;
  app: string;
  category: SchemaCategory;
  model: string;
  pk: string[];
  columns: SchemaColumn[];
  outgoingCount: number;
  incomingCount: number;
  uniqueConstraints: UniqueConstraint[];
  indexes: TableIndex[];
  checkConstraints: CheckConstraint[];
  isM2MThrough?: boolean;
  description?: string;
}

export interface SchemaRelationship {
  id: string;
  name: string;
  type: RelationshipType;
  sourceTable: string;
  sourceApp: string;
  sourceColumn: string;
  targetTable: string;
  targetApp: string;
  targetColumn: string;
  onDelete: string;
  relatedName?: string;
  sourceColumns?: string[];
  targetColumns?: string[];
}

export interface AppEdge {
  sourceApp: string;
  targetApp: string;
  count: number;
}

export interface DatabaseSchema {
  summary: SchemaSummary;
  apps: SchemaApp[];
  tables: SchemaTable[];
  relationships: SchemaRelationship[];
  appEdges: AppEdge[];
}
