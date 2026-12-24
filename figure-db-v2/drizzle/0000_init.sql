CREATE TABLE `boxes` (
	`id` text PRIMARY KEY NOT NULL,
	`scene_id` text NOT NULL,
	`x` real NOT NULL,
	`y` real NOT NULL,
	`w` real NOT NULL,
	`h` real NOT NULL,
	`label` text DEFAULT '' NOT NULL,
	`source` text DEFAULT 'manual' NOT NULL,
	`confidence` real,
	`figure_id` text,
	`crop` text,
	FOREIGN KEY (`scene_id`) REFERENCES `scenes`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`figure_id`) REFERENCES `figures`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `boxes_scene_idx` ON `boxes` (`scene_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `boxes_figure_uq` ON `boxes` (`figure_id`);--> statement-breakpoint
CREATE TABLE `cabinets` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`width` real NOT NULL,
	`depth` real NOT NULL,
	`finish` text DEFAULT 'glass' NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL,
	`is_sample` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE `figures` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`character` text DEFAULT '' NOT NULL,
	`series` text DEFAULT '' NOT NULL,
	`manufacturer` text DEFAULT '' NOT NULL,
	`category` text DEFAULT 'scale' NOT NULL,
	`subtype` text DEFAULT '' NOT NULL,
	`scale` text DEFAULT '' NOT NULL,
	`genre` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'owned' NOT NULL,
	`height` real,
	`width` real,
	`depth` real,
	`shop` text DEFAULT '' NOT NULL,
	`purchase_date` text,
	`release_date` text,
	`price` integer,
	`estimate` integer,
	`sold_price` integer,
	`sold_date` text,
	`has_box` integer,
	`rating` integer,
	`note` text DEFAULT '' NOT NULL,
	`ref_url` text DEFAULT '' NOT NULL,
	`location` text DEFAULT '' NOT NULL,
	`selection` text DEFAULT '' NOT NULL,
	`art` text,
	`image` text,
	`image_w` integer,
	`image_h` integer,
	`is_sample` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `figures_status_idx` ON `figures` (`status`);--> statement-breakpoint
CREATE INDEX `figures_series_idx` ON `figures` (`series`);--> statement-breakpoint
CREATE TABLE `meta` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `payments` (
	`id` text PRIMARY KEY NOT NULL,
	`figure_id` text NOT NULL,
	`kind` text NOT NULL,
	`amount` integer NOT NULL,
	`due_date` text,
	`paid_date` text,
	FOREIGN KEY (`figure_id`) REFERENCES `figures`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `payments_figure_idx` ON `payments` (`figure_id`);--> statement-breakpoint
CREATE TABLE `placements` (
	`figure_id` text PRIMARY KEY NOT NULL,
	`tier_id` text NOT NULL,
	`x` real NOT NULL,
	`z` real NOT NULL,
	FOREIGN KEY (`figure_id`) REFERENCES `figures`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tier_id`) REFERENCES `tiers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `scenes` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`image` text NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`is_sample` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `shares` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`config` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tiers` (
	`id` text PRIMARY KEY NOT NULL,
	`cabinet_id` text NOT NULL,
	`sort` integer NOT NULL,
	`height` real NOT NULL,
	`cells` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`cabinet_id`) REFERENCES `cabinets`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `tiers_cabinet_idx` ON `tiers` (`cabinet_id`);