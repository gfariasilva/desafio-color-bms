-- #34 (spec §9.6, release 0.7.0): every month worked before this update gets its monthly
-- spreadsheet rewritten once with the 0.7 layout (investment reserve and new saldo, FR-36 /
-- RN-16; expense subcategories, FR-38; supplier categories, FR-39). One pending export per
-- month that has a closed day or is closed, oldest first, like 0015. A closed month is
-- rewritten as the final version with its own closing date (A-25). Daily files are not queued.
-- A month that already has an open item (pending or failed) reuses it: the unique index
-- `export_queue_open_item_unique` allows one open item per kind and reference (FR-30).
-- Must stay the LAST migration of 0.7.0, so the files are written with every layout change.
-- Runs once; system state, so no audit rows.
INSERT INTO `export_queue` (`kind`, `reference`, `status`, `attempts`, `created_at`)
SELECT 'monthly_spreadsheet', `year_month`, 'pending', 0, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM (
  SELECT substr(`date`, 1, 7) AS `year_month` FROM `days` WHERE `status` = 'closed'
  UNION
  SELECT `year_month` FROM `months` WHERE `status` = 'closed'
) AS `worked`
WHERE NOT EXISTS (
  SELECT 1 FROM `export_queue` AS `open_item`
  WHERE `open_item`.`kind` = 'monthly_spreadsheet'
    AND `open_item`.`reference` = `worked`.`year_month`
    AND `open_item`.`status` <> 'done'
)
ORDER BY `year_month`;
