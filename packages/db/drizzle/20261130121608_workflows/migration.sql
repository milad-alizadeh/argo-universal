CREATE TABLE `workflow` (
	`session_id` text NOT NULL,
	`id` text NOT NULL,
	`tool_call_id` text,
	`name` text NOT NULL,
	`description` text,
	`state` text NOT NULL,
	`tokens` integer NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`progress` text NOT NULL,
	CONSTRAINT `workflow_pk` PRIMARY KEY(`session_id`, `id`),
	CONSTRAINT `fk_workflow_session_id_session_id_fk` FOREIGN KEY (`session_id`) REFERENCES `session`(`id`) ON DELETE CASCADE
);
