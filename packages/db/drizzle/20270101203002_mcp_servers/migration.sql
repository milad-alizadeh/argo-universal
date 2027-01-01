CREATE TABLE `mcp_server` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL UNIQUE,
	`kind` text NOT NULL,
	`url` text,
	`command` text,
	`args` text DEFAULT '[]' NOT NULL,
	`env` text DEFAULT '[]' NOT NULL,
	`oauth_client` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mcp_sign_in` (
	`id` text PRIMARY KEY,
	`server_id` text NOT NULL,
	`label` text,
	`kind` text NOT NULL,
	`identity` text,
	`account_name` text,
	`disconnected_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_mcp_sign_in_server_id_mcp_server_id_fk` FOREIGN KEY (`server_id`) REFERENCES `mcp_server`(`id`) ON DELETE CASCADE
);
