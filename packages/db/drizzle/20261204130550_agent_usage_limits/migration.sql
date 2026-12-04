CREATE TABLE `agent_usage_limits` (
	`agent` text PRIMARY KEY,
	`acp_limits` text NOT NULL,
	`account_limits` text NOT NULL,
	CONSTRAINT `fk_agent_usage_limits_agent_agent_servers_id_fk` FOREIGN KEY (`agent`) REFERENCES `agent_servers`(`id`) ON DELETE CASCADE
);
