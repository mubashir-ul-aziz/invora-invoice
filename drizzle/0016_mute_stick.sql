CREATE TABLE `payment_method` (
	`id` text PRIMARY KEY NOT NULL,
	`business_id` text NOT NULL,
	`type` text NOT NULL,
	`provider_name` text NOT NULL,
	`account_holder` text,
	`account_id` text,
	`extra_details` text,
	`payment_link` text,
	`instructions` text,
	`show_on_invoice` integer DEFAULT 1 NOT NULL,
	`is_default` integer DEFAULT 0 NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`business_id`) REFERENCES `business`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `payment_method_business_idx` ON `payment_method` (`business_id`);--> statement-breakpoint
ALTER TABLE `invoice` ADD `payment_methods_snapshot` text;