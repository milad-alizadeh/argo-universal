CREATE TABLE `mcp_server` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL UNIQUE,
	`kind` text NOT NULL,
	`url` text,
	`command` text,
	`args` text DEFAULT '[]' NOT NULL,
	`env` text DEFAULT '[]' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `mcp_sign_in` (
	`id` text PRIMARY KEY,
	`server_id` text NOT NULL,
	`label` text NOT NULL,
	`kind` text NOT NULL,
	`identity` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_mcp_sign_in_server_id_mcp_server_id_fk` FOREIGN KEY (`server_id`) REFERENCES `mcp_server`(`id`) ON DELETE CASCADE,
	CONSTRAINT `mcp_sign_in_server_id_id_unique` UNIQUE(`server_id`,`id`)
);
--> statement-breakpoint
CREATE TABLE `project_mcp_server` (
	`project_id` text NOT NULL,
	`server_id` text NOT NULL,
	`sign_in_id` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	CONSTRAINT `project_mcp_server_pk` PRIMARY KEY(`project_id`, `server_id`),
	CONSTRAINT `fk_project_mcp_server_project_id_project_id_fk` FOREIGN KEY (`project_id`) REFERENCES `project`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_project_mcp_server_server_id_mcp_server_id_fk` FOREIGN KEY (`server_id`) REFERENCES `mcp_server`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_project_mcp_server_server_id_sign_in_id_mcp_sign_in_server_id_id_fk` FOREIGN KEY (`server_id`,`sign_in_id`) REFERENCES `mcp_sign_in`(`server_id`,`id`) ON DELETE SET NULL
);
