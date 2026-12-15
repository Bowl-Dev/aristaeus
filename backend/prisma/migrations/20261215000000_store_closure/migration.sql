-- ENG-175: temporary closure with an editable message and an optional inclusive date range.
ALTER TABLE "store_config" ADD COLUMN "closure_message" TEXT;
ALTER TABLE "store_config" ADD COLUMN "closed_from" DATE;
ALTER TABLE "store_config" ADD COLUMN "closed_until" DATE;
