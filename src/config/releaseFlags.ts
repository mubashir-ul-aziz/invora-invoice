/**
 * Release flags for features that aren't ready for users yet (M-20). While a flag is `false` its UI is hidden
 * everywhere it can be reached from; the screens and services behind it stay in the code (and in tests) so the
 * feature can be switched back on by flipping the flag.
 */

/**
 * Optional paid cloud backup and cloud-storage upgrades: the Settings "Cloud backup" row, the Account
 * "Metriqo Plus" promo card and the Cloud Backup screen's "Upgrade storage" buttons. There is no backend or
 * purchase flow behind them yet, so they stay hidden until there is.
 */
export const SHOW_CLOUD_BACKUP_AND_STORAGE_UPGRADES = false;
