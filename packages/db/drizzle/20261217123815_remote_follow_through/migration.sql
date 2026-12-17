CREATE TABLE `forwarded_follow_through` (
	`id` text PRIMARY KEY,
	`starter_turn_id` text NOT NULL,
	`server` text NOT NULL,
	CONSTRAINT `fk_forwarded_follow_through_starter_turn_id_turn_id_fk` FOREIGN KEY (`starter_turn_id`) REFERENCES `turn`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `remote_delegated_result` (
	`id` text PRIMARY KEY,
	`starter_id` text NOT NULL,
	`server` text NOT NULL,
	`source_session_id` text NOT NULL,
	`title` text NOT NULL,
	`outcome` text NOT NULL,
	`delivered` integer DEFAULT false NOT NULL,
	`revoked` integer DEFAULT false NOT NULL,
	`received_at` integer NOT NULL,
	CONSTRAINT `fk_remote_delegated_result_starter_id_session_id_fk` FOREIGN KEY (`starter_id`) REFERENCES `session`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `remote_starter_turn` (
	`id` text PRIMARY KEY,
	`device_id` text NOT NULL,
	`starter_session_id` text NOT NULL,
	`starter_turn_id` text NOT NULL,
	`source_id` text NOT NULL,
	`turn_id` text NOT NULL,
	`acknowledged` integer DEFAULT false NOT NULL,
	CONSTRAINT `fk_remote_starter_turn_device_id_device_id_fk` FOREIGN KEY (`device_id`) REFERENCES `device`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_remote_starter_turn_source_id_session_id_fk` FOREIGN KEY (`source_id`) REFERENCES `session`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `forwarded_follow_through_turn_index` ON `forwarded_follow_through` (`starter_turn_id`,`server`);--> statement-breakpoint
CREATE INDEX `remote_delegated_result_pending_index` ON `remote_delegated_result` (`delivered`,`revoked`);--> statement-breakpoint
CREATE INDEX `remote_delegated_result_starter_index` ON `remote_delegated_result` (`starter_id`);--> statement-breakpoint
CREATE INDEX `remote_starter_turn_device_index` ON `remote_starter_turn` (`device_id`,`acknowledged`);