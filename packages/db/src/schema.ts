/*
 * Table definitions only: no Node APIs, so contracts and the Apps can import this file.
 * Each file under `schema/` holds one module's tables (ADR-0016 §9); a foreign key may import the table it points at.
 * JSON columns are text; the Server validates them on write and read.
 */

export * from '#schema-blob';

export * from '#schema-feed';

export * from '#schema-projects';

export * from '#schema-sessions';

export * from '#schema-agent-servers';

export * from '#schema-agent-options';

export * from '#schema-registry-cache';

export * from '#schema-shells';

export * from '#schema-workflows';

export * from '#schema-runs';

export * from '#schema-server-identity';

export * from '#schema-plugins';

export * from '#schema-agent-access';

export * from '#schema-devices';

export * from '#schema-server-settings';

export * from '#schema-local-network-access';

export * from '#schema-operation-grants';

export * from '#schema-agent-usage-limits';

export * from '#schema-mcp';
