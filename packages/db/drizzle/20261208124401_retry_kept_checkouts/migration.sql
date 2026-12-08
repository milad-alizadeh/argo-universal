-- The notice id matches noticeId in packages/engine/src/sessions/archive/checkout-retention.ts.
-- A Checkout kept by a failed cleanup check is retried; only the Project's own setting keeps it for good.
UPDATE `session` SET `keep_checkout` = 0
WHERE `keep_checkout` = 1
  AND EXISTS (
    SELECT 1 FROM `feed_row`
    WHERE `feed_row`.`session_id` = `session`.`id`
      AND `feed_row`.`id` = `session`.`id` || ':archive-checkout-kept'
  );
