CREATE TABLE `device_push_registration` (
	`device_id` text PRIMARY KEY,
	`token` text NOT NULL,
	CONSTRAINT `fk_device_push_registration_device_id_device_id_fk` FOREIGN KEY (`device_id`) REFERENCES `device`(`id`) ON DELETE CASCADE
);
