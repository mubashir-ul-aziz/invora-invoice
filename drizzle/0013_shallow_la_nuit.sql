CREATE TABLE `app_pin` (
	`id` text PRIMARY KEY NOT NULL,
	`pin_hash` text NOT NULL,
	`pin_salt` text NOT NULL,
	`failed_attempts` integer DEFAULT 0 NOT NULL,
	`locked_until` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `business` ADD `pdf_page_size` text;--> statement-breakpoint
ALTER TABLE `item` ADD `tax_exempt` integer DEFAULT false NOT NULL;