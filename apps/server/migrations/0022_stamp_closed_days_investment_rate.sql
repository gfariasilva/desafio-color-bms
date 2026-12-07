-- FR-36 / RN-16 (#33, A-21): the days already closed before version 0.7.0 get the rate of 3%
-- (30000 = percent × 10,000), so every past month shows its investment reserve and keeps it
-- if the default changes later. Open days stay null: they follow the default (FR-33). Runs
-- once; system state, so no audit rows.
UPDATE `days` SET `investment_rate_ppm` = 30000 WHERE `status` = 'closed';
