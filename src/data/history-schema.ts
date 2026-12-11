import type { Database } from './migrations.ts';
// Only additive tables; no observations are backfilled from mutable legacy rows.
export async function addHistorySchema(db: Database) {
    await db.execAsync(`
CREATE TABLE price_series(id TEXT PRIMARY KEY NOT NULL,product_id TEXT NOT NULL REFERENCES products(id),offer_id TEXT REFERENCES product_offers(id),scope TEXT NOT NULL CHECK(scope IN ('reference','offer')),context_key TEXT NOT NULL CHECK(length(context_key)=64),context TEXT NOT NULL,CHECK((scope='reference' AND offer_id IS NULL) OR (scope='offer' AND offer_id IS NOT NULL)));
CREATE UNIQUE INDEX price_series_context ON price_series(product_id,scope,COALESCE(offer_id,''),context_key);
CREATE TABLE price_events(id TEXT PRIMARY KEY NOT NULL,series_id TEXT NOT NULL REFERENCES price_series(id),sequence INTEGER NOT NULL CHECK(sequence>0),record_order INTEGER NOT NULL UNIQUE CHECK(record_order>0),kind TEXT NOT NULL CHECK(kind IN ('price','clear','offer_removed','product_removed','void')),price_cents INTEGER,captured_at TEXT NOT NULL,origin TEXT NOT NULL CHECK(origin IN ('manual','link','unknown')),operation_id TEXT NOT NULL,event_index INTEGER NOT NULL CHECK(event_index>=0),operation_hash TEXT NOT NULL CHECK(length(operation_hash)=64),target_id TEXT REFERENCES price_events(id),clock_anomaly INTEGER NOT NULL CHECK(clock_anomaly IN (0,1)),UNIQUE(series_id,sequence),UNIQUE(operation_id,event_index),CHECK((kind='price' AND typeof(price_cents)='integer' AND price_cents>=0 AND price_cents<=99999999999 AND target_id IS NULL) OR (kind='void' AND price_cents IS NULL AND target_id IS NOT NULL) OR (kind IN ('clear','offer_removed','product_removed') AND price_cents IS NULL AND target_id IS NULL)));
CREATE INDEX price_events_series_order ON price_events(series_id,sequence);
CREATE INDEX price_series_product ON price_series(product_id);
PRAGMA user_version = 6;
`);
}
