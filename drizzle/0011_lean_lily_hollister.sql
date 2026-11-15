CREATE TABLE `backup_state` (
	`id` text PRIMARY KEY NOT NULL,
	`data_revision` integer DEFAULT 0 NOT NULL,
	`last_changed_at` integer,
	`backed_up_revision` integer DEFAULT 0 NOT NULL,
	`last_uploaded_hash` text,
	`last_uploaded_account` text,
	`consecutive_failures` integer DEFAULT 0 NOT NULL,
	`next_attempt_at` integer,
	`blocked_reason` text,
	`install_id` text
);
--> statement-breakpoint
CREATE TABLE `user_identity` (
	`id` text PRIMARY KEY NOT NULL,
	`local_user_id` text NOT NULL,
	`google_user_id` text,
	`email` text,
	`display_name` text,
	`auth_provider` text DEFAULT 'local' NOT NULL,
	`account_type` text DEFAULT 'guest' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `app_settings` ADD `onboarding_completed_at` integer;--> statement-breakpoint
ALTER TABLE `app_settings` ADD `review_share_count` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `app_settings` ADD `review_prompted_at` integer;--> statement-breakpoint
ALTER TABLE `app_settings` ADD `theme_preference` text;--> statement-breakpoint
ALTER TABLE `backup_log` ADD `file_name` text;--> statement-breakpoint
ALTER TABLE `backup_log` ADD `file_uri` text;--> statement-breakpoint
ALTER TABLE `backup_log` ADD `remote_file_id` text;--> statement-breakpoint
ALTER TABLE `backup_log` ADD `account_id` text;--> statement-breakpoint
ALTER TABLE `invoice` ADD `currency` text;--> statement-breakpoint
ALTER TABLE `invoice` ADD `business_snapshot` text;--> statement-breakpoint
ALTER TABLE `invoice` ADD `customer_snapshot` text;--> statement-breakpoint
ALTER TABLE `invoice` ADD `custom_field_keys` text;--> statement-breakpoint
ALTER TABLE `invoice` ADD `cancelled_at` integer;--> statement-breakpoint
ALTER TABLE `invoice_item` ADD `measurement_mode` text DEFAULT 'calculate' NOT NULL;--> statement-breakpoint
ALTER TABLE `invoice_item` ADD `total_measurement` real;--> statement-breakpoint
ALTER TABLE `subscription_state` ADD `revenue_cat_user_id` text;--> statement-breakpoint
ALTER TABLE `subscription_state` ADD `last_verified_at` integer;--> statement-breakpoint
ALTER TABLE `subscription_state` ADD `first_launch_at` integer;